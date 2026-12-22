import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { describe, test } from 'node:test'
import zlib from 'node:zlib'
import { createManifestInspector, HTML_MAX_BYTES } from '../../src/lib/server/manifest.js'
import { _createInspectGetHandler, _createRateLimiter } from '../../src/routes/api/inspect/+server.js'

const HOSTILE_PORT = 4216
const PUBLIC_IP = '93.184.216.34'

/**
 * @param {string} query
 * @param {{ ip?: string, cfIp?: string }} [opts]
 */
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

	test('returns 200 with public, max-age=300 for valid manifest results', async () => {
		const handler = _createInspectGetHandler({
			inspect: async (domain) => ({
				status: 'ok',
				domain,
				manifest: { name: 'Demo' }
			})
		})

		const res = await handler(makeEvent('?domain=HTTPS://Example.COM/'))
		assert.equal(res.status, 200)
		assert.equal(res.headers.get('cache-control'), 'public, max-age=300')
		assert.equal(res.headers.get('x-robots-tag'), 'noindex')
		const body = await res.json()
		assert.equal(body.status, 'ok')
		assert.equal(body.domain, 'example.com')
	})

	test('returns 200 with Cache-Control: no-store for fallback error records (never caches errors publicly)', async () => {
		const handler = _createInspectGetHandler({
			inspect: async (domain) => ({
				status: 'fallback',
				domain,
				reason: 'timeout'
			})
		})

		const res = await handler(makeEvent('?domain=slow.example'))
		assert.equal(res.status, 200)
		assert.equal(res.headers.get('cache-control'), 'no-store')
		assert.equal(res.headers.get('x-robots-tag'), 'noindex')
		const body = await res.json()
		assert.equal(body.status, 'fallback')
		assert.equal(body.reason, 'timeout')
	})

	test('isolates clients via getClientAddress() and ignores spoofed cf-connecting-ip headers', async () => {
		let fakeNow = 50000
		const rateLimiter = _createRateLimiter({
			maxRequests: 2,
			windowMs: 60000,
			maxClients: 3,
			now: () => fakeNow
		})

		const handler = _createInspectGetHandler({
			inspect: async (domain) => ({ status: 'ok', domain }),
			rateLimiter
		})

		const r1 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.1' }))
		const r2 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.2' }))
		const r3 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.3' }))

		assert.equal(r1.status, 200)
		assert.equal(r2.status, 200)
		assert.equal(r3.status, 429)
		assert.equal(r3.headers.get('cache-control'), 'no-store')
		assert.equal(r3.headers.get('x-robots-tag'), 'noindex')
		assert.ok(Number(r3.headers.get('retry-after')) >= 1)

		const c2 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.2' }))
		const c3 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.3' }))
		const c4 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.4' }))
		assert.equal(c2.status, 200)
		assert.equal(c3.status, 200)
		assert.equal(c4.status, 200)
		assert.equal(rateLimiter.getClientCount(), 3)

		fakeNow += 60000
		const r4 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1' }))
		assert.equal(r4.status, 200)
	})

	test('handles compressed hostile HTML pages through the real handler with load-independent linear CPU cost', async () => {
		const SMALL = 192 * 1024
		const LARGE = HTML_MAX_BYTES // 8x SMALL

		/**
		 * @param {string} token
		 * @param {number} bytes
		 */
		const makeGzip = (token, bytes) =>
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
			const host = String(req.headers.host || '').split(':')[0]
			const body = payloads[host]
			if (!body) {
				res.writeHead(404)
				res.end()
				return
			}
			res.writeHead(200, {
				'content-type': 'text/html; charset=utf-8',
				'content-encoding': 'gzip'
			})
			res.end(body)
		})

		await new Promise((resolve) => server.listen(HOSTILE_PORT, '127.0.0.1', () => resolve(undefined)))

		class LocalAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/**
			 * @param {any} _opts
			 * @param {(err: Error | null, socket?: any) => void} [cb]
			 */
			createConnection(_opts, cb) {
				if (cb) cb(null, net.connect({ host: '127.0.0.1', port: HOSTILE_PORT }))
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
			rateLimiter: _createRateLimiter({ maxRequests: 60, windowMs: 60000 })
		})

		/** @param {string} host */
		const runOne = async (host) => {
			let best = Infinity
			for (let i = 0; i < 2; i++) {
				const startCpu = process.cpuUsage()
				const res = await handler(makeEvent(`?domain=${host}`, { ip: '198.51.100.99' }))
				const delta = process.cpuUsage(startCpu)
				assert.equal(res.status, 200)
				const body = await res.json()
				assert.equal(body.status, 'fallback')
				assert.equal(body.reason, 'no_manifest', `Expected no_manifest (not timeout) for ${host}`)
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
					`Handler CPU for "${id}" grew super-linearly: 192KB=${smallCpuMs.toFixed(2)}ms, 1.5MB=${largeCpuMs.toFixed(2)}ms (limit ${allowedMs.toFixed(2)}ms)`
				)
			}
		} finally {
			await new Promise((resolve) => server.close(() => resolve(undefined)))
		}
	})
})
