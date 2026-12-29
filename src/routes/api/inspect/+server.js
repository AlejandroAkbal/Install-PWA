import { json } from '@sveltejs/kit'
import { normalizeDomain } from '../../../lib/domain.js'
import { getCachedInspection, inspectDomain } from '../../../lib/server/manifest.js'

const RATE_LIMIT_MAX_REQUESTS = 30
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX_CLIENTS = 2000

const NO_STORE_HEADERS = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }
const OK_HEADERS = { 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex' }

/**
 * Create a bounded per-client token bucket rate limiter.
 * @param {{ maxRequests?: number, windowMs?: number, maxClients?: number, now?: () => number }} [options]
 */
export function _createRateLimiter(options = {}) {
	const maxRequests = options.maxRequests ?? RATE_LIMIT_MAX_REQUESTS
	const windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS
	const maxClients = options.maxClients ?? RATE_LIMIT_MAX_CLIENTS
	const now = options.now || Date.now

	/** @type {Map<string, { tokens: number, updatedAt: number }>} */
	const buckets = new Map()
	const refillPerMs = maxRequests / windowMs

	/** @param {string} clientKey */
	function consume(clientKey) {
		const currentTime = now()
		const existing = buckets.get(clientKey)

		let tokens = maxRequests
		if (existing) {
			tokens = Math.min(maxRequests, existing.tokens + Math.max(0, currentTime - existing.updatedAt) * refillPerMs)
			buckets.delete(clientKey)
		}

		if (tokens < 1) {
			buckets.set(clientKey, { tokens, updatedAt: currentTime })
			return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((1 - tokens) / refillPerMs / 1000)) }
		}

		buckets.set(clientKey, { tokens: tokens - 1, updatedAt: currentTime })
		while (buckets.size > maxClients) buckets.delete(/** @type {string} */ (buckets.keys().next().value))
		return { allowed: true, retryAfterSeconds: 0 }
	}

	return { consume, getClientCount: () => buckets.size }
}

/** @param {(() => string) | undefined} getClientAddress */
function resolveClientKey(getClientAddress) {
	if (typeof getClientAddress === 'function') {
		try {
			const addr = getClientAddress()
			if (addr && addr.trim()) return addr.trim().slice(0, 64)
		} catch {
			// Fallback when client address is unavailable.
		}
	}
	return 'unknown'
}

/**
 * Build a GET handler for /api/inspect with injectable inspector, cache reader, and rate limiter.
 * @param {{
 *   inspect?: (domain: string) => Promise<any>,
 *   getCached?: ((domain: string) => any) | null,
 *   rateLimiter?: ReturnType<typeof _createRateLimiter>
 * }} [deps]
 */
export function _createInspectGetHandler(deps = {}) {
	const inspect = deps.inspect || inspectDomain
	const getCached = deps.getCached !== undefined ? deps.getCached : deps.inspect ? null : getCachedInspection
	const rateLimiter = deps.rateLimiter || _createRateLimiter()

	/** @type {import('./$types').RequestHandler} */
	return async function GET({ url, getClientAddress }) {
		const domain = normalizeDomain(url.searchParams.get('domain'))
		if (!domain) return json({ error: 'Invalid domain' }, { status: 400, headers: NO_STORE_HEADERS })

		const cached = getCached ? getCached(domain) : null
		if (cached) return json(cached, { status: 200, headers: cached.status === 'ok' ? OK_HEADERS : NO_STORE_HEADERS })

		const rate = rateLimiter.consume(resolveClientKey(getClientAddress))
		if (!rate.allowed) {
			return json(
				{ error: 'Too many requests' },
				{ status: 429, headers: { ...NO_STORE_HEADERS, 'retry-after': String(rate.retryAfterSeconds) } }
			)
		}

		const result = await inspect(domain)
		return json(result, { status: 200, headers: result.status === 'ok' ? OK_HEADERS : NO_STORE_HEADERS })
	}
}

export const GET = _createInspectGetHandler()
