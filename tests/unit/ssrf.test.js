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

class LocalRoutingAgent extends http.Agent {
	/**
	 * @param {{
	 *   publicPort: number,
	 *   trapPort: number,
	 *   closedPort?: number,
	 *   errorByIp?: Record<string, string>,
	 *   hangIps?: Set<string>,
	 *   connectDelayMs?: number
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

	/** @param {any} options @param {(err: Error | null, socket?: any) => void} [cb] */
	createConnection(options, cb) {
		if (typeof options.lookup !== 'function') {
			if (cb) cb(new Error('Expected lookup function on request options'))
			return undefined
		}

		options.lookup(options.host, { all: true }, (/** @type {Error | null} */ err, /** @type {any} */ addresses) => {
			if (err) return cb?.(err)
			const dialedIp = (Array.isArray(addresses) ? addresses[0] : { address: addresses }).address
			this.dialedIps.push(dialedIp)

			const simulatedCode = this.ports.errorByIp?.[dialedIp]
			if (simulatedCode) {
				const simErr = /** @type {NodeJS.ErrnoException} */ (new Error(`Simulated ${simulatedCode}`))
				simErr.code = simulatedCode
				return cb?.(simErr)
			}

			if (this.ports.hangIps?.has(dialedIp)) {
				const socket = new net.Socket()
				Object.defineProperty(socket, 'connecting', { value: true, configurable: true })
				this.hangingSockets.add(socket)
				socket.once('close', () => this.hangingSockets.delete(socket))
				return cb?.(null, socket)
			}

			const targetPort =
				dialedIp === PUBLIC_IP || dialedIp.startsWith('93.184.217.')
					? this.ports.publicPort
					: dialedIp === UNREACHABLE_IP && this.ports.closedPort
						? this.ports.closedPort
						: this.ports.trapPort

			const dial = () => cb?.(null, net.connect({ host: '127.0.0.1', port: targetPort }))
			if (this.ports.connectDelayMs) setTimeout(dial, this.ports.connectDelayMs).unref()
			else dial()
		})
		return undefined
	}

	destroyAll() {
		for (const socket of this.hangingSockets) socket.destroy()
		this.hangingSockets.clear()
		this.destroy()
	}
}

describe('isBlockedIp', () => {
	const blockedAddresses = [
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
		'',
		'not-an-ip',
		'999.999.999.999'
	]

	for (const ip of blockedAddresses) {
		test(`blocks ${ip || '<empty>'}`, () => assert.equal(isBlockedIp(ip), true))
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
		test(`allows public IP ${ip}`, () => assert.equal(isBlockedIp(ip), false))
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
		/** @type {Record<string, string>} */
		const redirects = {
			'/redirect-private-ip': 'http://127.0.0.1/secret',
			'/redirect-metadata': 'http://169.254.169.254/latest/meta-data/',
			'/redirect-private-host': 'http://private.example/secret',
			'/redirect-file': 'file:///etc/passwd',
			'/redirect-rebind': 'http://rebind-hop.example/step2',
			'/hop/0': '/hop/1',
			'/hop/1': '/hop/2',
			'/hop/2': '/hop/3',
			'/hop/3': '/ok',
			'/loop-a': '/loop-b',
			'/loop-b': '/loop-a'
		}

		publicServer = http.createServer((req, res) => {
			const pathname = req.url || '/'
			if (redirects[pathname]) {
				res.writeHead(302, { location: redirects[pathname] })
				return res.end()
			}
			if (pathname === '/ok') {
				res.writeHead(200, { 'content-type': 'text/plain' })
				return res.end('public-ok')
			}
			if (pathname === '/echo-ua') {
				res.writeHead(200, { 'content-type': 'text/plain' })
				return res.end(String(req.headers['user-agent'] || ''))
			}
			if (pathname === '/gzip') {
				res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' })
				return res.end(zlib.gzipSync(Buffer.from('compressed-ok')))
			}
			if (pathname === '/gzip-bomb') {
				res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' })
				return res.end(zlib.gzipSync(Buffer.alloc(32 * 1024, 'A')))
			}
			if (pathname === '/oversized-cl') {
				const big = Buffer.alloc(10 * 1024, 'x')
				res.writeHead(200, { 'content-type': 'text/plain', 'content-length': String(big.length) })
				return res.end(big)
			}
			if (pathname === '/oversized-stream') {
				res.writeHead(200, { 'content-type': 'text/plain' })
				const chunk = Buffer.alloc(2048, 'y')
				for (let i = 0; i < 20; i++) res.write(chunk)
				return res.end()
			}
			if (pathname === '/slow-headers' || pathname === '/slow-body') {
				openSlowResponses.add(res)
				if (pathname === '/slow-body') {
					res.writeHead(200, { 'content-type': 'text/plain' })
					res.write('start')
				}
				const timer = setTimeout(() => {
					openSlowResponses.delete(res)
					if (!res.destroyed) {
						if (pathname === '/slow-headers') res.writeHead(200)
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
		for (const res of openSlowResponses) res.destroy()
		openSlowResponses.clear()
		await new Promise((resolve) => publicServer.close(() => resolve(undefined)))
		await new Promise((resolve) => trapServer.close(() => resolve(undefined)))
	})

	test('sends a Googlebot-Smartphone-style mobile Chrome User-Agent identifying InstallPWA-Inspect', async () => {
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const res = await safeFetch('http://ua.example/echo-ua', {
			lookup: async () => [{ address: PUBLIC_IP, family: 4 }],
			agent
		})
		const sentUa = res.body.toString('utf8')
		assert.match(sentUa, /Mobile Safari\/537\.36/)
		assert.match(sentUa, /compatible; InstallPWA-Inspect\/1\.0; \+https:\/\/www\.installpwa\.com\//)
	})

	test('pins validated IP so DNS rebinding between check and connect cannot reach private server', async () => {
		trapHits = 0
		let lookupCalls = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const res = await safeFetch('http://rebind.example/ok', {
			lookup: async () =>
				++lookupCalls === 1 ? [{ address: PUBLIC_IP, family: 4 }] : [{ address: '127.0.0.1', family: 4 }],
			agent
		})
		assert.equal(res.status, 200)
		assert.equal(res.body.toString('utf8'), 'public-ok')
		assert.equal(lookupCalls, 1)
		assert.deepEqual(agent.dialedIps, [PUBLIC_IP])
		assert.equal(trapHits, 0)
	})

	test('re-validates DNS on redirect hop and blocks mixed or rebound private IPs', async () => {
		trapHits = 0
		let lookupCalls = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		await assert.rejects(
			() =>
				safeFetch('http://rebind-hop.example/redirect-rebind', {
					lookup: async () =>
						++lookupCalls === 1 ? [{ address: PUBLIC_IP, family: 4 }] : [{ address: '127.0.0.1', family: 4 }],
					agent
				}),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		assert.equal(lookupCalls, 2)

		const mixedAgent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		await assert.rejects(
			() =>
				safeFetch('http://mixed.example/ok', {
					lookup: async () => [
						{ address: PUBLIC_IP, family: 4 },
						{ address: '10.0.0.1', family: 4 }
					],
					agent: mixedAgent
				}),
			(err) => err instanceof SsrfError && err.code === 'BLOCKED_IP'
		)
		assert.equal(mixedAgent.dialedIps.length, 0)
		assert.equal(trapHits, 0)
	})

	test('falls back across validated IPs while preserving pinning and avoiding per-IP timeout collapse with many DNS records', async () => {
		trapHits = 0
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
		assert.equal(lookupCalls, 1)
		assert.deepEqual(agent.dialedIps, [UNREACHABLE_IP, PUBLIC_IP])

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

		// 16 DNS records (like youtube.com) with 260ms connect delay must not abort at 3500/16=218ms.
		const manyIpsAgent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT, connectDelayMs: 260 })
		const sixteenIps = Array.from({ length: 16 }, (_, i) => ({ address: `93.184.217.${i + 1}`, family: 4 }))
		const manyRes = await safeFetch('http://many-ips.example/ok', {
			lookup: async () => sixteenIps,
			agent: manyIpsAgent,
			timeoutMs: 3500
		})
		assert.equal(manyRes.status, 200)
		assert.equal(manyIpsAgent.dialedIps.length, 1)

		// Mixed list with any private IP still blocks before dialing.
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

	test('blocks redirects to private targets, limits redirect depth to 3, and stops loops', async () => {
		trapHits = 0
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async (/** @type {string} */ host) =>
			host === 'private.example' ? [{ address: '10.0.0.5', family: 4 }] : [{ address: PUBLIC_IP, family: 4 }]

		for (const [path, code] of [
			['/redirect-private-ip', 'BLOCKED_IP'],
			['/redirect-metadata', 'BLOCKED_IP'],
			['/redirect-private-host', 'BLOCKED_IP'],
			['/redirect-file', 'DISALLOWED_PROTOCOL'],
			['/hop/0', 'TOO_MANY_REDIRECTS'],
			['/loop-a', 'REDIRECT_LOOP']
		]) {
			await assert.rejects(
				() => safeFetch(`http://public.example${path}`, { lookup, agent }),
				(err) => err instanceof SsrfError && err.code === code
			)
		}
		assert.equal(trapHits, 0)

		const ok = await safeFetch('http://public.example/hop/1', { lookup, agent })
		assert.equal(ok.status, 200)
		assert.equal(ok.finalUrl, 'http://public.example/ok')
	})

	test('stops oversized Content-Length, chunked streams, gzip bombs, and slow responses/DNS', async () => {
		const agent = new LocalRoutingAgent({ publicPort: PUBLIC_PORT, trapPort: TRAP_PORT })
		const lookup = async () => [{ address: PUBLIC_IP, family: 4 }]

		const gzipOk = await safeFetch('http://public.example/gzip', { lookup, agent, maxBytes: 1024 })
		assert.equal(gzipOk.body.toString('utf8'), 'compressed-ok')

		for (const path of ['/oversized-cl', '/oversized-stream', '/gzip-bomb']) {
			await assert.rejects(
				() => safeFetch(`http://public.example${path}`, { lookup, agent, maxBytes: 4096 }),
				(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
			)
		}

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
			() => safeFetch('http://public.example/gzip-bomb', { lookup, agent, maxBytes: 4096, onChunk: () => true }),
			(err) => err instanceof SsrfError && err.code === 'RESPONSE_TOO_LARGE'
		)

		for (const path of ['/slow-headers', '/slow-body']) {
			await assert.rejects(
				() => safeFetch(`http://public.example${path}`, { lookup, agent, timeoutMs: 150 }),
				(err) => err instanceof SsrfError && err.code === 'TIMEOUT'
			)
		}

		const slowLookup = () =>
			new Promise((resolve) => setTimeout(() => resolve([{ address: PUBLIC_IP, family: 4 }]), 1500).unref())
		await assert.rejects(
			() => safeFetch('http://public.example/ok', { lookup: slowLookup, agent, timeoutMs: 100 }),
			(err) => err instanceof SsrfError && err.code === 'TIMEOUT'
		)

		// Bounded pending DNS lookups: stalled lookups hold slots until settled, then release.
		/** @type {Array<() => void>} */
		const releases = []
		const stalledLookup = () =>
			new Promise((resolve) => {
				releases.push(() => resolve([{ address: PUBLIC_IP, family: 4 }]))
			})
		// Wait for the prior slowLookup or stay within the remaining slots by filling until TOO_MANY_PENDING_LOOKUPS.
		let overflowed = false
		for (let i = 0; i < 20; i++) {
			try {
				await safeFetch('http://public.example/ok', { lookup: stalledLookup, agent, timeoutMs: 15 })
			} catch (err) {
				if (err instanceof SsrfError && err.code === 'TOO_MANY_PENDING_LOOKUPS') {
					overflowed = true
					break
				}
				assert.equal(err instanceof SsrfError && err.code === 'TIMEOUT', true)
			}
		}
		assert.equal(overflowed, true)
		for (const release of releases) release()
		await new Promise((resolve) => setTimeout(resolve, 10))
		const recovered = await safeFetch('http://public.example/ok', { lookup, agent })
		assert.equal(recovered.status, 200)
	})
})
