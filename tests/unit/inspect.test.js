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

	test('enforces per-client rate limit with 429, no-store, and Retry-After and bounds client map', async () => {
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

		const r1 = await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.1' }))
		const r2 = await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.1' }))
		const r3 = await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.1' }))

		assert.equal(r1.status, 200)
		assert.equal(r2.status, 200)
		assert.equal(r3.status, 429)
		assert.equal(r3.headers.get('cache-control'), 'no-store')
		assert.equal(r3.headers.get('x-robots-tag'), 'noindex')
		assert.ok(Number(r3.headers.get('retry-after')) >= 1)

		// Distinct clients should not exceed maxClients bound.
		await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.2' }))
		await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.3' }))
		await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.4' }))
		assert.equal(rateLimiter.getClientCount(), 3)

		// Advancing time refills tokens.
		fakeNow += 60000
		const r4 = await handler(makeEvent('?domain=example.com', { cfIp: '198.51.100.1' }))
		assert.equal(r4.status, 200)
	})
})
