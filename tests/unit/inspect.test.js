import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { _createInspectGetHandler, _createRateLimiter } from '../../src/routes/api/inspect/+server.js'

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

	test('uses getClientAddress() by default and ignores spoofed cf-connecting-ip headers', async () => {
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

		// Varying cf-connecting-ip from the same socket address must not bypass rate limiting.
		const r1 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.1' }))
		const r2 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.2' }))
		const r3 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1', cfIp: '203.0.113.3' }))

		assert.equal(r1.status, 200)
		assert.equal(r2.status, 200)
		assert.equal(r3.status, 429)
		assert.equal(r3.headers.get('cache-control'), 'no-store')
		assert.equal(r3.headers.get('x-robots-tag'), 'noindex')
		assert.ok(Number(r3.headers.get('retry-after')) >= 1)

		// Distinct getClientAddress() clients should not exceed maxClients bound.
		await handler(makeEvent('?domain=example.com', { ip: '198.51.100.2' }))
		await handler(makeEvent('?domain=example.com', { ip: '198.51.100.3' }))
		await handler(makeEvent('?domain=example.com', { ip: '198.51.100.4' }))
		assert.equal(rateLimiter.getClientCount(), 3)

		// Advancing time refills tokens.
		fakeNow += 60000
		const r4 = await handler(makeEvent('?domain=example.com', { ip: '198.51.100.1' }))
		assert.equal(r4.status, 200)
	})

	test('trusts cf-connecting-ip only when explicitly enabled via option or TRUST_CF_CONNECTING_IP env', async () => {
		const rateLimiter = _createRateLimiter({
			maxRequests: 1,
			windowMs: 60000,
			maxClients: 10
		})

		const trustedHandler = _createInspectGetHandler({
			inspect: async (domain) => ({ status: 'ok', domain }),
			rateLimiter,
			trustCfConnectingIp: true
		})

		// Same proxy IP, distinct cf-connecting-ip clients get independent buckets.
		const a1 = await trustedHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.50' }))
		const b1 = await trustedHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.51' }))
		const a2 = await trustedHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.50' }))
		// Missing cf-connecting-ip falls back to getClientAddress().
		const fallback1 = await trustedHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1' }))
		const fallback2 = await trustedHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1' }))

		assert.equal(a1.status, 200)
		assert.equal(b1.status, 200)
		assert.equal(a2.status, 429)
		assert.equal(fallback1.status, 200)
		assert.equal(fallback2.status, 429)

		// Env var mode: TRUST_CF_CONNECTING_IP=true enables cf-connecting-ip dynamically.
		const prevEnv = process.env.TRUST_CF_CONNECTING_IP
		process.env.TRUST_CF_CONNECTING_IP = 'true'
		try {
			const envLimiter = _createRateLimiter({ maxRequests: 1, windowMs: 60000 })
			const envHandler = _createInspectGetHandler({
				inspect: async (domain) => ({ status: 'ok', domain }),
				rateLimiter: envLimiter
			})
			const e1 = await envHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.60' }))
			const e2 = await envHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.61' }))
			const e3 = await envHandler(makeEvent('?domain=example.com', { ip: '172.67.200.1', cfIp: '198.51.100.60' }))
			assert.equal(e1.status, 200)
			assert.equal(e2.status, 200)
			assert.equal(e3.status, 429)
		} finally {
			if (prevEnv === undefined) {
				delete process.env.TRUST_CF_CONNECTING_IP
			} else {
				process.env.TRUST_CF_CONNECTING_IP = prevEnv
			}
		}
	})
})
