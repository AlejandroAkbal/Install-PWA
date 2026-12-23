const RATE_LIMIT_MAX_REQUESTS = 30
const RATE_LIMIT_WINDOW_MS = 60 * 1000
const RATE_LIMIT_MAX_CLIENTS = 2000

/**
 * Create a bounded per-client token bucket rate limiter.
 * @param {{ maxRequests?: number, windowMs?: number, maxClients?: number, now?: () => number }} [options]
 */
export function createRateLimiter(options = {}) {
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
export function resolveClientKey(getClientAddress) {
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
 * Shared rate limiter enforced across /api/inspect and /check so neither route
 * can be used to bypass the other's upstream fetch limits.
 */
export const sharedInspectRateLimiter = createRateLimiter()

/**
 * Run a target inspection behind the shared cache-first rate limiter.
 * Normal cache hits bypass token consumption; misses and explicit refreshes consume a token.
 * @param {{
 *   domain?: string,
 *   target?: string,
 *   bypassCache?: boolean,
 *   getClientAddress?: () => string,
 *   inspect: (target: string, options?: { bypassCache?: boolean }) => Promise<any>,
 *   getCached?: ((target: string) => any) | null,
 *   rateLimiter?: ReturnType<typeof createRateLimiter>
 * }} opts
 */
export async function inspectWithRateLimit(opts) {
	const target = /** @type {string} */ (opts.target || opts.domain)
	const bypassCache = Boolean(opts.bypassCache)
	const rateLimiter = opts.rateLimiter || sharedInspectRateLimiter

	if (!bypassCache) {
		const cached = opts.getCached ? opts.getCached(target) : null
		if (cached) return { kind: /** @type {const} */ ('ok'), result: cached, cached: true }
	}

	const rate = rateLimiter.consume(resolveClientKey(opts.getClientAddress))
	if (!rate.allowed) {
		return { kind: /** @type {const} */ ('rate_limited'), retryAfterSeconds: rate.retryAfterSeconds }
	}

	const result = await (bypassCache ? opts.inspect(target, { bypassCache: true }) : opts.inspect(target))
	return { kind: /** @type {const} */ ('ok'), result, cached: false }
}
