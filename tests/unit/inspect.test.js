import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { describe, test } from 'node:test'
import zlib from 'node:zlib'
import { createManifestInspector, HTML_MAX_BYTES } from '../../src/lib/server/manifest.js'
import { _createInspectGetHandler, _createRateLimiter } from '../../src/routes/api/inspect/+server.js'

const HOSTILE_PORT = 4216
const PUBLIC_IP = '93.184.216.34'

/** @param {string} query @param {{ ip?: string, cfIp?: string }} [opts] */
function makeEvent(query, opts = {}) {
	const headers = new Headers()
	if (opts.cfIp) headers.set('cf-connecting-ip', opts.cfIp)
	const url = new URL(`http://localhost/api/inspect${query}`)
	return /** @type {any} */ ({
		url,
		request: new Request(url, { headers }),
		getClientAddress: () => opts.ip || '198.51.100.10'
	})
}

describe('/api/inspect GET handler', () => {
	test('returns 400 with Cache-Control: no-store for malformed inputs', async () => {
		const handler = _createInspectGetHandler({
			inspect: async () => {
				throw new Error('inspect must not be called for invalid domains')
			}
		})

		const malformedQueries = [
			'',
			'?domain=',
			'?domain=invalid:domain:test',
			'?domain=127.0.0.1',
			'?domain=localhost',
			'?domain=app.local',
			'?domain=service.internal',
			'?domain=1.168.192.in-addr.arpa',
			'?domain=example.com:8080',
			'?domain=https://example.com/path',
			'?domain=user:pass@example.com'
		]

		for (const query of malformedQueries) {
			const res = await handler(makeEvent(query))
			assert.equal(res.status, 400, `Expected 400 for ${query}`)
			assert.equal(res.headers.get('cache-control'), 'no-store')
			assert.equal(res.headers.get('x-robots-tag'), 'noindex')
			const body = await res.json()
			assert.equal(typeof body.error, 'string')
		}
	})

	test('returns public, max-age=300 for ok records and no-store for fallback records', async () => {
		const okHandler = _createInspectGetHandler({
			inspect: async (domain) => ({ status: 'ok', domain, manifest: { name: 'Demo' } })
		})
		const okRes = await okHandler(makeEvent('?domain=HTTPS://Example.COM/'))
		assert.equal(okRes.status, 200)
		assert.equal(okRes.headers.get('cache-control'), 'public, max-age=300')
		assert.equal(okRes.headers.get('x-robots-tag'), 'noindex')
		assert.equal((await okRes.json()).domain, 'example.com')

		const fbHandler = _createInspectGetHandler({
			inspect: async (domain) => ({ status: 'fallback', domain, reason: 'timeout' })
		})
		const fbRes = await fbHandler(makeEvent('?domain=slow.example'))
		assert.equal(fbRes.status, 200)
		assert.equal(fbRes.headers.get('cache-control'), 'no-store')
		assert.equal(fbRes.headers.get('x-robots-tag'), 'noindex')
		assert.equal((await fbRes.json()).reason, 'timeout')
	})

	test('returns installable: null (never false) on no_manifest, script-inserted manifest, and 200 bot challenge pages', async () => {
		const server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
			if (host === 'challenge200.example') {
				return res.end(
					'<!doctype html><html><head><title>Reddit</title></head><body><form hidden method="GET" action="/"><input type="hidden" name="solution" /><input type="hidden" name="js_challenge" value="1"/></form></body></html>'
				)
			}
			if (host === 'script-manifest.example') {
				return res.end(
					'<!doctype html><html><head><title>SPA</title><script>document.head.appendChild(Object.assign(document.createElement("link"),{rel:"manifest",href:"/manifest.json"}))</script></head><body></body></html>'
				)
			}
			res.end('<!doctype html><html><head><title>Plain</title></head><body>Hi</body></html>')
		})
		await new Promise((resolve) => server.listen(HOSTILE_PORT, '127.0.0.1', () => resolve(undefined)))

		class LocalAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/** @param {any} _opts @param {(err: Error | null, socket?: any) => void} [cb] */
			createConnection(_opts, cb) {
				cb?.(null, net.connect({ host: '127.0.0.1', port: HOSTILE_PORT }))
				return undefined
			}
		}

		const inspector = createManifestInspector({
			protocol: 'http:',
			lookup: async () => [{ address: PUBLIC_IP, family: 4 }],
			agent: new LocalAgent(),
			maxEntries: 0,
			domainCooldownMs: 0
		})
		const handler = _createInspectGetHandler({
			inspect: (domain) => inspector.inspect(domain),
			getCached: (domain) => inspector.getCached(domain),
			rateLimiter: _createRateLimiter({ maxRequests: 10, windowMs: 60000 })
		})

		try {
			for (const [host, expectedReason] of [
				['plain-nomanifest.example', 'no_manifest'],
				['script-manifest.example', 'no_manifest'],
				['challenge200.example', 'bot_challenge']
			]) {
				const res = await handler(makeEvent(`?domain=${host}`, { ip: '198.51.100.77' }))
				assert.equal(res.status, 200)
				const body = await res.json()
				assert.equal(body.status, 'fallback')
				assert.equal(body.reason, expectedReason)
				assert.equal(body.checks.installable, null)
				assert.notEqual(body.checks.installable, false)
			}
		} finally {
			await new Promise((resolve) => server.close(() => resolve(undefined)))
		}
	})

	test('serves cache hits before the rate limiter without consuming tokens', async () => {
		/** @type {Map<string, any>} */
		const cache = new Map()
		let upstreamCalls = 0
		const rateLimiter = _createRateLimiter({ maxRequests: 1, windowMs: 60000 })
		const handler = _createInspectGetHandler({
			getCached: (domain) => cache.get(domain) || null,
			inspect: async (domain) => {
				upstreamCalls += 1
				const record = { status: 'ok', domain, manifest: { name: domain } }
				cache.set(domain, record)
				return record
			},
			rateLimiter
		})

		// First miss uses the single token and populates the cache.
		const first = await handler(makeEvent('?domain=cached.example', { ip: '198.51.100.5' }))
		assert.equal(first.status, 200)
		assert.equal(upstreamCalls, 1)

		// Repeated hits for the cached domain bypass the rate limiter and never 429.
		for (let i = 0; i < 5; i++) {
			const hit = await handler(makeEvent('?domain=cached.example', { ip: '198.51.100.5' }))
			assert.equal(hit.status, 200)
			assert.equal(hit.headers.get('cache-control'), 'public, max-age=300')
		}
		assert.equal(upstreamCalls, 1)

		// Uncached domain from the same exhausted client still gets 429.
		const miss = await handler(makeEvent('?domain=uncached.example', { ip: '198.51.100.5' }))
		assert.equal(miss.status, 429)
	})

	test('isolates clients via getClientAddress() and ignores spoofed cf-connecting-ip headers', async () => {
		let fakeNow = 50000
		const rateLimiter = _createRateLimiter({ maxRequests: 2, windowMs: 60000, maxClients: 3, now: () => fakeNow })
		const handler = _createInspectGetHandler({
			inspect: async (domain) => ({ status: 'ok', domain }),
			rateLimiter
		})

		assert.equal(
			(await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.1' }))).status,
			200
		)
		assert.equal(
			(await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.2' }))).status,
			200
		)
		const r3 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.3' }))
		assert.equal(r3.status, 429)
		assert.equal(r3.headers.get('cache-control'), 'no-store')
		assert.ok(Number(r3.headers.get('retry-after')) >= 1)

		for (const ip of ['198.51.100.2', '198.51.100.3', '198.51.100.4']) {
			assert.equal((await handler(makeEvent('?domain=example.com', { ip }))).status, 200)
		}
		assert.equal(rateLimiter.getClientCount(), 3)

		fakeNow += 60000
		assert.equal((await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1' }))).status, 200)
	})

	test('handles compressed hostile HTML pages through the real handler with load-independent linear CPU cost', async () => {
		const SMALL = 192 * 1024
		const LARGE = HTML_MAX_BYTES
		const makeGzip = (/** @type {string} */ token, /** @type {number} */ bytes) =>
			zlib.gzipSync(Buffer.from(token.repeat(Math.ceil(bytes / token.length)).slice(0, bytes)))

		/** @type {Array<[string, string]>} */
		const cases = [
			['comment', '<!--'],
			['template', '<template>'],
			['diva', '<div a>'],
			['link', '<link '],
			['title', '<title ']
		]

		/** @type {Record<string, Buffer>} */
		const payloads = {}
		for (const [id, token] of cases) {
			payloads[`${id}-small.example`] = makeGzip(token, SMALL)
			payloads[`${id}-large.example`] = makeGzip(token, LARGE)
		}

		const server = http.createServer((req, res) => {
			const body = payloads[String(req.headers.host || '').split(':')[0]]
			if (!body) {
				res.writeHead(404)
				return res.end()
			}
			res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' })
			res.end(body)
		})
		await new Promise((resolve) => server.listen(HOSTILE_PORT, '127.0.0.1', () => resolve(undefined)))

		class LocalAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/** @param {any} _opts @param {(err: Error | null, socket?: any) => void} [cb] */
			createConnection(_opts, cb) {
				cb?.(null, net.connect({ host: '127.0.0.1', port: HOSTILE_PORT }))
				return undefined
			}
		}

		const inspector = createManifestInspector({
			protocol: 'http:',
			lookup: async () => [{ address: PUBLIC_IP, family: 4 }],
			agent: new LocalAgent(),
			maxEntries: 0,
			domainCooldownMs: 0
		})
		const handler = _createInspectGetHandler({
			inspect: (domain) => inspector.inspect(domain),
			getCached: (domain) => inspector.getCached(domain),
			rateLimiter: _createRateLimiter({ maxRequests: 60, windowMs: 60000 })
		})

		const runOne = async (/** @type {string} */ host) => {
			let best = Infinity
			for (let i = 0; i < 2; i++) {
				const startCpu = process.cpuUsage()
				const res = await handler(makeEvent(`?domain=${host}`, { ip: '198.51.100.99' }))
				const delta = process.cpuUsage(startCpu)
				assert.equal(res.status, 200)
				const body = await res.json()
				assert.equal(body.status, 'fallback')
				assert.equal(body.reason, 'no_manifest')
				const ms = (delta.user + delta.system) / 1000
				if (ms < best) best = ms
			}
			return best
		}

		try {
			for (const [id] of cases) {
				const smallCpuMs = await runOne(`${id}-small.example`)
				const largeCpuMs = await runOne(`${id}-large.example`)
				const allowedMs = Math.max(smallCpuMs * 20, 80)
				assert.ok(
					largeCpuMs <= allowedMs,
					`Handler CPU for "${id}" grew super-linearly: 192KB=${smallCpuMs.toFixed(2)}ms, 1.5MB=${largeCpuMs.toFixed(2)}ms`
				)
			}
		} finally {
			await new Promise((resolve) => server.close(() => resolve(undefined)))
		}
	})
})
