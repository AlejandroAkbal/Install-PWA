import assert from 'node:assert/strict'
import test from 'node:test'
import { handle, handleError } from '../../src/hooks.server.js'

/** @param {number} status @param {Record<string, string>} [headers] */
function fakeResolve(status, headers = {}) {
	return async () => new Response('body', { status, headers })
}

test('hooks handle enforces no-store and noindex on 400, 404, 429, and 500 responses', async () => {
	for (const status of [400, 404, 429, 500]) {
		const res = await handle({
			event: /** @type {any} */ ({ locals: {}, isDataRequest: false }),
			resolve: fakeResolve(status, { 'cache-control': 'public, max-age=3600' })
		})
		assert.equal(res.status, status)
		assert.equal(res.headers.get('cache-control'), 'no-store')
		assert.equal(res.headers.get('x-robots-tag'), 'noindex')
	}
})

test('hooks handle leaves 200 response headers untouched', async () => {
	const res = await handle({
		event: /** @type {any} */ ({ locals: {}, isDataRequest: false }),
		resolve: fakeResolve(200, { 'cache-control': 'public, max-age=3600' })
	})
	assert.equal(res.status, 200)
	assert.equal(res.headers.get('cache-control'), 'public, max-age=3600')
	assert.equal(res.headers.get('x-robots-tag'), null)
})

test('hooks handle applies locals.responseStatus 429 with no-store and noindex', async () => {
	const res = await handle({
		event: /** @type {any} */ ({ locals: { responseStatus: 429 }, isDataRequest: false }),
		resolve: fakeResolve(200, { 'retry-after': '5' })
	})
	assert.equal(res.status, 429)
	assert.equal(res.headers.get('cache-control'), 'no-store')
	assert.equal(res.headers.get('x-robots-tag'), 'noindex')
	assert.equal(res.headers.get('retry-after'), '5')
})

test('hooks handleError hides internal details on 500 and preserves safe 404 message', () => {
	const originalConsoleError = console.error
	console.error = () => {}
	try {
		const out500 = handleError(
			/** @type {any} */ ({
				error: new Error('SECRET_INTERNAL_CONNECTION_STRING=postgres://user:pass@db/prod'),
				status: 500,
				message: 'Internal Error'
			})
		)
		assert.deepEqual(out500, { message: 'Internal Error' })
		assert.ok(!JSON.stringify(out500).includes('SECRET_INTERNAL'))

		const out404 = handleError(
			/** @type {any} */ ({
				error: new Error('Not found: /missing'),
				status: 404,
				message: 'Not Found'
			})
		)
		assert.deepEqual(out404, { message: 'Not Found' })
	} finally {
		console.error = originalConsoleError
	}
})
