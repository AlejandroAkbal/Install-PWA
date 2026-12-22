import { json } from '@sveltejs/kit'
import { normalizeDomain } from '../../../lib/domain.js'
import { createRateLimiter, inspectWithRateLimit, sharedInspectRateLimiter } from '../../../lib/server/inspect-limit.js'
import { getCachedInspection, inspectDomain } from '../../../lib/server/manifest.js'

const NO_STORE_HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }
const OK_HEADERS = { 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex' }

export { createRateLimiter as _createRateLimiter }

/**
 * Build a GET handler for /api/inspect with injectable inspector, cache reader, and rate limiter.
 * @param {{
 *   inspect?: (domain: string) => Promise<any>,
 *   getCached?: ((domain: string) => any) | null,
 *   rateLimiter?: ReturnType<typeof createRateLimiter>
 * }} [deps]
 */
export function _createInspectGetHandler(deps = {}) {
	const inspect = deps.inspect || inspectDomain
	const getCached = deps.getCached !== undefined ? deps.getCached : deps.inspect ? null : getCachedInspection
	const rateLimiter = deps.rateLimiter || sharedInspectRateLimiter

	/** @type {import('./$types').RequestHandler} */
	return async function GET({ url, getClientAddress }) {
		const domain = normalizeDomain(url.searchParams.get('domain'))
		if (!domain) return json({ error: 'Invalid domain' }, { status: 400, headers: NO_STORE_HEADERS })

		const outcome = await inspectWithRateLimit({ domain, getClientAddress, inspect, getCached, rateLimiter })
		if (outcome.kind === 'rate_limited') {
			return json(
				{ error: 'Too many requests' },
				{ status: 429, headers: { ...NO_STORE_HEADERS, 'retry-after': String(outcome.retryAfterSeconds) } }
			)
		}

		return json(outcome.result, {
			status: 200,
			headers: outcome.result.status === 'ok' ? OK_HEADERS : NO_STORE_HEADERS
		})
	}
}

export const GET = _createInspectGetHandler()
