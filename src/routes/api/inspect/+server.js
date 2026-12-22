import { json } from '@sveltejs/kit'
import { normalizeDomain } from '../../../lib/domain.js'
import { inspectDomain } from '../../../lib/server/manifest.js'

const RATE_LIMIT_MAX_REQUESTS = 30
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX_CLIENTS = 2000

const NO_STORE_HEADERS = {
	'cache-control': 'no-store',
	'x-robots-tag': 'noindex'
}

const OK_HEADERS = {
	'cache-control': 'public, max-age=300',
	'x-robots-tag': 'noindex'
}

/**
 * Create a bounded per-client token bucket rate limiter.
 * @param {{ maxRequests?: number, windowMs?: number, maxClients?: number, now?: () => number }} [options]
 */
export function _createRateLimiter(options = {}) {
	const maxRequests = options.maxRequests !== undefined ? options.maxRequests : RATE_LIMIT_MAX_REQUESTS
	const windowMs = options.windowMs !== undefined ? options.windowMs : RATE_LIMIT_WINDOW_MS
	const maxClients = options.maxClients !== undefined ? options.maxClients : RATE_LIMIT_MAX_CLIENTS
	const now = options.now || Date.now

	/** @type {Map<string, { tokens: number, updatedAt: number }>} */
	const buckets = new Map()
	const refillPerMs = maxRequests / windowMs

	/**
	 * Consume one token for clientKey.
	 * @param {string} clientKey
	 * @returns {{ allowed: boolean, retryAfterSeconds: number }}
	 */
	function consume(clientKey) {
		const currentTime = now()
		const existing = buckets.get(clientKey)

		let tokens = maxRequests
		if (existing) {
			const elapsed = Math.max(0, currentTime - existing.updatedAt)
			tokens = Math.min(maxRequests, existing.tokens + elapsed * refillPerMs)
			buckets.delete(clientKey)
		}

		if (tokens < 1) {
			buckets.set(clientKey, { tokens, updatedAt: currentTime })
			const missing = 1 - tokens
			const retryAfterSeconds = Math.max(1, Math.ceil(missing / refillPerMs / 1000))
			return { allowed: false, retryAfterSeconds }
		}

		buckets.set(clientKey, { tokens: tokens - 1, updatedAt: currentTime })

		while (buckets.size > maxClients) {
			const oldest = buckets.keys().next().value
			if (oldest === undefined) break
			buckets.delete(oldest)
		}

		return { allowed: true, retryAfterSeconds: 0 }
	}

	return {
		consume,
		getClientCount: () => buckets.size
	}
}

/**
 * Check whether cf-connecting-ip should be trusted via explicit proxy configuration.
 * @returns {boolean}
 */
function shouldTrustCfConnectingIp() {
	const value = (process.env.TRUST_CF_CONNECTING_IP || '').trim().toLowerCase()
	return value === 'true' || value === '1'
}

/**
 * Extract a client identifier for per-client rate limiting.
 * Uses adapter-node's native getClientAddress() by default (which also honors
 * adapter-node's ADDRESS_HEADER / XFF_DEPTH when configured). Only reads
 * cf-connecting-ip directly when explicitly enabled.
 * @param {Request} request
 * @param {() => string} [getClientAddress]
 * @param {boolean} [trustCfConnectingIp]
 * @returns {string}
 */
function resolveClientKey(request, getClientAddress, trustCfConnectingIp = false) {
	if (trustCfConnectingIp) {
		const cfIp = request.headers.get('cf-connecting-ip')
		if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64)
	}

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
 * Build a GET handler for /api/inspect with injectable inspector and rate limiter.
 * @param {{
 *   inspect?: (domain: string) => Promise<any>,
 *   rateLimiter?: ReturnType<typeof _createRateLimiter>,
 *   trustCfConnectingIp?: boolean
 * }} [deps]
 */
export function _createInspectGetHandler(deps = {}) {
	const inspect = deps.inspect || inspectDomain
	const rateLimiter = deps.rateLimiter || _createRateLimiter()

	/** @type {import('./$types').RequestHandler} */
	return async function GET({ url, request, getClientAddress }) {
		const domain = normalizeDomain(url.searchParams.get('domain'))
		if (!domain) {
			return json({ error: 'Invalid domain' }, { status: 400, headers: NO_STORE_HEADERS })
		}

		const trustCf = deps.trustCfConnectingIp !== undefined ? deps.trustCfConnectingIp : shouldTrustCfConnectingIp()
		const clientKey = resolveClientKey(request, getClientAddress, trustCf)
		const rate = rateLimiter.consume(clientKey)
		if (!rate.allowed) {
			return json(
				{ error: 'Too many requests' },
				{
					status: 429,
					headers: {
						...NO_STORE_HEADERS,
						'retry-after': String(rate.retryAfterSeconds)
					}
				}
			)
		}

		const result = await inspect(domain)
		const headers = result.status === 'ok' ? OK_HEADERS : NO_STORE_HEADERS
		return json(result, { status: 200, headers })
	}
}

export const GET = _createInspectGetHandler()
