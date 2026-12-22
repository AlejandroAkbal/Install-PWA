import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { after, before, describe, test } from 'node:test'
import zlib from 'node:zlib'
import { isBlockedIp, safeFetch, SsrfError, validateHopUrl } from '../../src/lib/server/ssrf.js'

const PUBLIC_IP = '93.184.216.34'
const UNREACHABLE_IP = '93.184.216.35'
const BLACKHOLE_IP = '93.184.216.36'
const PUBLIC_PORT = 4210
const TRAP_PORT = 4211

/**
 * Custom http.Agent that invokes the request's lookup function (honoring DNS pinning),
 * records the exact IP dialed, and routes PUBLIC_IP -> PUBLIC_PORT, optional failure IPs,
 * and 127.0.0.1 -> TRAP_PORT.
 */
class LocalRoutingAgent extends http.Agent {
	/**
	 * @param {{
	 *   publicPort: number,
	 *   trapPort: number,
	 *   closedPort?: number,
	 *   errorByIp?: Record<string, string>,
	 *   hangIps?: Set<string>
	 * }} ports
	 */
	constructor(ports) {
		super({ keepAlive: false })
		this.ports = ports
		/** @type {string[]} */
		this.dialedIps = []
		/** @type {Set<net.Socket>} */
		this.hangingSockets = new Set()
	}

	/**
	 * @param {any} options
	 * @param {(err: Error | null, socket?: any) => void} [cb]
	 * @returns {any}
	 */
	createConnection(options, cb) {
		const lookup = options.lookup
		if (typeof lookup !== 'function') {
			if (cb) cb(new Error('Expected lookup function on request options'))
			return undefined
		}

		lookup(options.host, { all: true }, (/** @type {Error | null} */ err, /** @type {any} */ addresses) => {
			if (err) {
				if (cb) cb(err)
				return
			}
			const first = Array.isArray(addresses) ? addresses[0] : { address: addresses }
			const dialedIp = first.address
			this.dialedIps.push(dialedIp)

			const simulatedCode = this.ports.errorByIp?.[dialedIp]
			if (simulatedCode) {
				const simErr = /** @type {NodeJS.ErrnoException} */ (new Error(`Simulated ${simulatedCode}`))
				simErr.code = simulatedCode
				if (cb) cb(simErr)
				return
			}

			if (this.ports.hangIps?.has(dialedIp)) {
				const socket = new net.Socket()
				Object.defineProperty(socket, 'connecting', { value: true, configurable: true })
				this.hangingSockets.add(socket)
				socket.once('close', () => this.hangingSockets.delete(socket))
				if (cb) cb(null, socket)
				return
			}

			const targetPort =
				dialedIp === PUBLIC_IP
					? this.ports.publicPort
					: dialedIp === UNREACHABLE_IP && this.ports.closedPort
						? this.ports.closedPort
						: this.ports.trapPort
			const socket = net.connect({ host: '127.0.0.1', port: targetPort })
			if (cb) cb(null, socket)
		})
		return undefined
	}

	destroyAll() {
		for (const socket of this.hangingSockets) {
			socket.destroy()
		}
		this.hangingSockets.clear()
		this.destroy()
	}
}

describe('isBlockedIp', () => {
	const blockedAddresses = [
		// IPv4 unspecified, private, CGNAT, loopback, link-local, benchmark, TEST-NET, multicast, reserved, broadcast
		'0.0.0.0',
		'0.10.20.30',
		'10.0.0.1',
		'10.255.255.254',
		'100.64.0.1',
		'100.127.255.254',
		'127.0.0.1',
		'127.0.0.2',
		'127.255.255.254',
		'169.254.0.1',
		'169.254.169.254',
		'172.16.0.1',
		'172.31.255.254',
		'192.0.0.1',
		'192.0.2.1',
		'192.88.99.1',
		'192.168.0.1',
		'192.168.255.254',
		'198.18.0.1',
		'198.19.255.254',
		'198.51.100.1',
		'203.0.113.1',
		'224.0.0.1',
		'240.0.0.1',
		'255.255.255.255',
		// IPv6 unspecified, loopback, IPv4-compatible, IPv4-mapped, RFC6145, NAT64, 6to4, Teredo, benchmark, ULA, link-local, multicast
		'::',
		'::1',
		'::127.0.0.1',
		'::8.8.8.8',
		'::ffff:127.0.0.1',
		'::ffff:10.0.0.1',
		'::ffff:169.254.169.254',
		'::ffff:93.184.216.34',
		'::ffff:7f00:1',
		'::ffff:0:127.0.0.1',
		'64:ff9b::127.0.0.1',
		'64:ff9b::93.184.216.34',
		'64:ff9b:1::1',
		'100::1',
		'2001::1',
		'2001:2::1',
		'2001:db8::1',
		'2002:7f00:1::1',
		'2002:c0a8:101::1',
		'2002:5db8:d822::1',
		'fc00::1',
		'fd12:3456:789a::1',
		'fe80::1',
		'fe80::1%eth0',
		'fec0::1',
		'ff02::1',
		// Malformed inputs fail closed
		'',
		'not-an-ip',
		'999.999.999.999'
	]

	for (const ip of blockedAddresses) {
		test(`blocks ${ip || '<empty>'}`, () => {
			assert.equal(isBlockedIp(ip), true)
		})
	}

	const allowedAddresses = [
		'1.1.1.1',
		'8.8.8.8',
		'93.184.216.34',
		'172.15.255.255',
		'172.32.0.1',
		'198.17.255.255',
		'198.20.0.1',
		'2606:2800:220:1:248:1893:25c8:1946',
		'2606:4700:4700::1111'
	]

	for (const ip of allowedAddresses) {
		test(`allows public IP ${ip}`, () => {
			assert.equal(isBlockedIp(ip), false)
		})
	}
})

describe('validateHopUrl', () => {
	test('rejects disallowed schemes, credentials, ports, IP literals, and reserved hosts', () => {
		const cases = [
			['file:///etc/passwd', 'DISALLOWED_PROTOCOL'],
			['ftp://example.com/file', 'DISALLOWED_PROTOCOL'],
			['http://user:pass@example.com/', 'INVALID_URL'],
			['http://example.com:8080/', 'DISALLOWED_PORT'],
			['https://example.com:8443/', 'DISALLOWED_PORT'],
			['http://127.0.0.1/', 'BLOCKED_IP'],
			['http://[::1]/', 'BLOCKED_IP'],
			['http://169.254.169.254/latest/meta-data/', 'BLOCKED_IP'],
			['http://2130706433/', 'BLOCKED_IP'],
			['http://93.184.216.34/', 'DISALLOWED_HOST'],
			['http://localhost/', 'DISALLOWED_HOST'],
			['http://app.local/', 'DISALLOWED_HOST'],
			['http://service.internal/', 'DISALLOWED_HOST'],
			['http://1.168.192.in-addr.arpa/', 'DISALLOWED_HOST']
		]

		for (const [rawUrl, expectedCode] of cases) {
			assert.throws(
				() => validateHopUrl(rawUrl),
				(err) => err instanceof SsrfError && err.code === expectedCode,
				`Expected ${rawUrl} to fail with ${expectedCode}`
			)
		}
	})
})

describe('safeFetch against real local servers', () => {
	/** @type {http.Server} */
	let publicServer
	/** @type {http.Server} */
	let trapServer
	let trapHits = 0
	/** @type {Set<import('node:http').ServerResponse>} */
	const openSlowResponses = new Set()

	before(async () => {
		publicServer = http.createServer((req, res) => {
			const pathname = req.url || '/'

			if (pathname === '/ok') {
				res.writeHead(200, { 'content-type': 'text/plain' })
				res.end('public-ok')
				return
			}

			if (pathname === '/gzip') {
				const zipped = zlib.gzipSync(Buffer.from('compressed-ok'))
				res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' })
				res.end(zipped)
				return
			}

			if (pathname === '/gzip-bomb') {
				const zipped = zlib.gzipSync(Buffer.alloc(32 * 1024, 'A'))
				res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' })
				res.end(zipped)
				return
			}

			if (pathname === '/redirect-private-ip') {
				res.writeHead(302, { location: 'http://127.0.0.1/secret' })
				res.end()
				return
			}

			if (pathname === '/redirect-metadata') {
				res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' })
				res.end()
				return
			}

			if (pathname === '/redirect-private-host') {
				res.writeHead(302, { location: 'http://private.example/secret' })
				res.end()
				return
			}

			if (pathname === '/redirect-file') {
				res.writeHead(302, { location: 'file:///etc/passwd' })
				res.end()
				return
			}

			if (pathname === '/redirect-rebind') {
				res.writeHead(302, { location: 'http://rebind-hop.example/step2' })
				res.end()
				return
			}

			if (pathname === '/hop/1') {
				res.writeHead(302, { location: '/hop/2' })
				res.end()
				return
			}

			if (pathname === '/hop/2') {
				res.writeHead(302, { location: '/hop/3' })
				res.end()
				return
			}

			if (pathname === '/hop/3') {
				res.writeHead(302, { location: '/ok' })
				res.end()
				return
			}

			if (pathname === '/hop/0') {
				res.writeHead(302, { location: '/hop/1' })
				res.end()
				return
			}

			if (pathname === '/loop-a') {
				res.writeHead(302, { location: '/loop-b' })
				res.end()
				return
			}

			if (pathname === '/loop-b') {
				res.writeHead(302, { location: '/loop-a' })
				res.end()
				return
			}

			if (pathname === '/oversized-cl') {
				const big = Buffer.alloc(10 * 1024, 'x')
				res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(big.length) })
				res.end(big)
				return
			}

			if (pathname === '/oversized-stream') {
				res.writeHead(200, { 'content-type': 'text/plain' })
				const chunk = Buffer.alloc(2048, 'y')
				for (let i = 0; i < 20; i++) {
					res.write(chunk)
				}
				res.end()
				return
			}

			if (pathname === '/slow-headers') {
				openSlowResponses.add(res)
				const timer = setTimeout(() => {
					openSlowResponses.delete(res)
					if (!res.destroyed) {
						res.writeHead(200)
						res.end('too-late')
					}
				}, 1500)
				res.on('close', () => {
					clearTimeout(timer)
					openSlowResponses.delete(res)
				})
				return
			}

			if (pathname === '/slow-body') {
				openSlowResponses.add(res)
				res.writeHead(200, { 'content-type': 'text/plain' })
				res.write('start')
				const timer = setTimeout(() => {
					openSlowResponses.delete(res)
					if (!res.destroyed) {
						res.end('too-late')
					}
				}, 1500)
				res.on('close', () => {
					clearTimeout(timer)
					openSlowResponses.delete(res)
				})
				return
			}

			res.writeHead(404)
			res.end('not found')
		})

		trapServer = http.createServer((_req, res) => {
			trapHits += 1
			res.writeHead(200, { 'content-type': 'text/plain' })
			res.end('INTERNAL_SECRET')
		})

		await new Promise((resolve) => publicServer.listen(PUBLIC_PORT, '127.0.0.1', () => resolve(undefined)))
		await new Promise((resolve) => trapServer.listen(TRAP_PORT, '127.0.0.1', () => resolve(undefined)))
	})

	after(async () => {
		for (const res of openSlowResponses) {
			res.destroy()
		}
		openSlowResponses.clear()
		await new Promise((resolve) => publicServer.close(() => resolve(undefined)))
		await new Promise((resolve) => trapServer.close(() => resolve(undefined)))
	})

	test('pins validated IP so DNS rebinding between check and connect cannot reach private server', async () => {
		trapHits = 0
		let lookupCalls = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })

		// First lookup returns public IP; any second lookup would rebind to 127.0.0.1 (trap server).
		const rebindingLookup = async () => {
			lookupCalls += 1
			if (lookupCalls === 1) {
				return [{ address: PUBLIC_IP, family: 4 }]
			}
			return [{ address: '127.0.0.1', family: 4 }]
		}

		const res = await safeFetch('http://rebind.example/ok', {
			lookup: rebindingLookup,
			agent
		})

		assert.equal(res.status, 200)
		assert.equal(res.body.toString('utf8'), 'public-ok')
		assert.equal(lookupCalls, 1, 'DNS must be resolved once per hop and pinned for connect')
		assert.deepEqual(agent.dialedIps, [PUBLIC_IP], 'socket must connect to the exact validated IP')
		assert.equal(trapHits, 0, 'private trap server must never be reached')
	})

	test('re-validates DNS on redirect hop and blocks when DNS rebinds to private IP', async () => {
		trapHits = 0
		let lookupCalls = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })

		const rebindOnSecondHop = async () => {
			lookupCalls += 1
			if (lookupCalls === 1) {
				return [{ address: PUBLIC_IP, family: 4 }]
			}
			return [{ address: '127.0.0.1', family: 4 }]
		}

		await assert.rejects(
			() =>
				safeFetch('http://rebind-hop.example/redirect-rebind', {
					lookup: rebindOnSecondHop,
					agent
				}),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)

		assert.equal(lookupCalls, 2)
		assert.equal(trapHits, 0)
	})

	test('rejects DNS response containing mixed public and private IPs', async () => {
		trapHits = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const mixedLookup = async () => [
			{ address: PUBLIC_IP, family: 4 },
			{ address: '10.0.0.1', family: 4 }
		]

		await assert.rejects(
			() => safeFetch('http://mixed.example/ok', { lookup: mixedLookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		assert.equal(agent.dialedIps.length, 0)
		assert.equal(trapHits, 0)
	})

	test('falls back from unreachable first validated IP to healthy second validated IP while still pinning', async () => {
		trapHits = 0

		// Reserve and immediately close a local port to trigger a real ECONNREFUSED.
		const tempServer = net.createServer()
		await new Promise((resolve) => tempServer.listen(4214, '127.0.0.1', () => resolve(undefined)))
		await new Promise((resolve) => tempServer.close(() => resolve(undefined)))

		let lookupCalls = 0
		const multiLookup = async () => {
			lookupCalls += 1
			return [
				{ address: UNREACHABLE_IP, family: 4 },
				{ address: PUBLIC_IP, family: 4 }
			]
		}

		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT, closedPort: 4214 })
		const res = await safeFetch('http://multi-ip.example/ok', { lookup: multiLookup, agent })
		assert.equal(res.status, 200)
		assert.equal(res.body.toString('utf8'), 'public-ok')
		assert.equal(lookupCalls, 1, 'DNS must be resolved once per hop even with IP fallback')
		assert.deepEqual(agent.dialedIps, [UNREACHABLE_IP, PUBLIC_IP])
		assert.equal(trapHits, 0)

		// Also falls back on ENETUNREACH / EHOSTUNREACH / ETIMEDOUT and connect timeouts.
		for (const code of ['ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT']) {
			const errAgent = new LocalRoutingAgent({
				publicPort: PUBLIC_PORT,
				trapPort: TRAP_PORT,
				errorByIp: { [UNREACHABLE_IP]: code }
			})
			const ok = await safeFetch('http://fallback-code.example/ok', { lookup: multiLookup, agent: errAgent })
			assert.equal(ok.status, 200)
			assert.deepEqual(errAgent.dialedIps, [UNREACHABLE_IP, PUBLIC_IP])
		}

		// Connect-timeout fallback when first validated IP blackholes SYN packets.
		const hangAgent = new LocalRoutingAgent({
			publicPort: PUBLIC_PORT,
			trapPort: TRAP_PORT,
			hangIps: new Set([BLACKHOLE_IP])
		})
		try {
			const hangRes = await safeFetch('http://blackhole-first.example/ok', {
				lookup: async () => [
					{ address: BLACKHOLE_IP, family: 4 },
					{ address: PUBLIC_IP, family: 4 }
				],
				agent: hangAgent,
				timeoutMs: 1200
			})
			assert.equal(hangRes.status, 200)
			assert.deepEqual(hangAgent.dialedIps, [BLACKHOLE_IP, PUBLIC_IP])
		} finally {
			hangAgent.destroyAll()
		}

		// Still blocks the entire lookup if any record is private/blocked.
		const blockedAgent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT, closedPort: 4214 })
		await assert.rejects(
			() =>
				safeFetch('http://mixed-fallback.example/ok', {
					lookup: async () => [
						{ address: UNREACHABLE_IP, family: 4 },
						{ address: PUBLIC_IP, family: 4 },
						{ address: '127.0.0.1', family: 4 }
					],
					agent: blockedAgent
				}),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		assert.equal(blockedAgent.dialedIps.length, 0)
		assert.equal(trapHits, 0)
	})

	test('blocks redirects to private IPs, metadata endpoints, private hostnames, and non-HTTP schemes', async () => {
		trapHits = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async (/** @type {string} */ host) => {
			if (host === 'private.example') return [{ address: '10.0.0.5', family: 4 }]
			return [{ address: PUBLIC_IP, family: 4 }]
		}

		await assert.rejects(
			() => safeFetch('http://public.example/redirect-private-ip', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		await assert.rejects(
			() => safeFetch('http://public.example/redirect-metadata', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		await assert.rejects(
			() => safeFetch('http://public.example/redirect-private-host', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		await assert.rejects(
			() => safeFetch('http://public.example/redirect-file', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'DISALLOWED_PROTOCOL'
		)
		assert.equal(trapHits, 0)
	})

	test('allows up to 3 redirects and stops longer chains and loops', async () => {
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async () => [{ address: PUBLIC_IP, family: 4 }]

		// 3 redirects (/hop/1 -> /hop/2 -> /hop/3 -> /ok) succeeds.
		const ok = await safeFetch('http://public.example/hop/1', { lookup, agent })
		assert.equal(ok.status, 200)
		assert.equal(ok.body.toString('utf8'), 'public-ok')
		assert.equal(ok.finalUrl, 'http://public.example/ok')

		// 4 redirects (/hop/0 -> /hop/1 -> /hop/2 -> /hop/3 -> /ok) fails.
		await assert.rejects(
			() => safeFetch('http://public.example/hop/0', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'TOO_MANY_REDIRECTS'
		)

		// Redirect loop (/loop-a -> /loop-b -> /loop-a) fails.
		await assert.rejects(
			() => safeFetch('http://public.example/loop-a', { lookup, agent }),
			(err) => err instanceof SsrfError && err.code === 'REDIRECT_LOOP'
		)
	})

	test('stops oversized Content-Length, chunked stream, and gzip-bomb responses', async () => {
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async () => [{ address: PUBLIC_IP, family: 4 }]

		const gzipOk = await safeFetch('http://public.example/gzip', { lookup, agent, maxBytes: 1024 })
		assert.equal(gzipOk.body.toString('utf8'), 'compressed-ok')

		await assert.rejects(
			() => safeFetch('http://public.example/oversized-cl', { lookup, agent, maxBytes: 4096 }),
			(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
		)

		await assert.rejects(
			() => safeFetch('http://public.example/oversized-stream', { lookup, agent, maxBytes: 4096 }),
			(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
		)

		await assert.rejects(
			() => safeFetch('http://public.example/gzip-bomb', { lookup, agent, maxBytes: 4096 }),
			(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
		)

		// Streaming onChunk can stop early even when Content-Length exceeds maxBytes,
		// while still aborting a gzip bomb that exceeds maxBytes before stopping.
		let streamedChunks = 0
		const earlyStop = await safeFetch('http://public.example/oversized-cl', {
			lookup,
			agent,
			maxBytes: 4096,
			onChunk: () => {
				streamedChunks += 1
				return false
			}
		})
		assert.equal(earlyStop.status, 200)
		assert.equal(streamedChunks, 1)

		await assert.rejects(
			() =>
				safeFetch('http://public.example/gzip-bomb', {
					lookup,
					agent,
					maxBytes: 4096,
					onChunk: () => true
				}),
			(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
		)
	})

	test('stops slow headers, slow body drip, and slow DNS lookups', async () => {
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async () => [{ address: PUBLIC_IP, family: 4 }]

		await assert.rejects(
			() => safeFetch('http://public.example/slow-headers', { lookup, agent, timeoutMs: 150 }),
			(err) => err instanceof SsrfError && err.code === 'TIMEOUT'
		)

		await assert.rejects(
			() => safeFetch('http://public.example/slow-body', { lookup, agent, timeoutMs: 150 }),
			(err) => err instanceof SsrfError && err.code === 'TIMEOUT'
		)

		const slowLookup = () =>
			new Promise((resolve) => {
				const timer = setTimeout(() => resolve([{ address: PUBLIC_IP, family: 4 }]), 1500)
				timer.unref()
			})

		await assert.rejects(
			() => safeFetch('http://public.example/ok', { lookup: slowLookup, agent, timeoutMs: 100 }),
			(err) => err instanceof SsrfError && err.code === 'TIMEOUT'
		)
	})
})
