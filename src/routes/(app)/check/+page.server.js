import { buildCheckReport } from '../../../lib/check-report.js'
import { normalizeInspectTarget, SITE_ORIGIN } from '../../../lib/domain.js'
import { inspectWithRateLimit, sharedInspectRateLimiter } from '../../../lib/server/inspect-limit.js'
import { getCachedInspection, inspectDomain } from '../../../lib/server/manifest.js'

const CANONICAL_URL = `${SITE_ORIGIN}/check`
const DEFAULT_TITLE = 'PWA Install Prompt Checker'
const DEFAULT_DESCRIPTION =
	'Check if a website meets Chrome and Edge criteria for an automatic install prompt. Inspect its web app manifest, icons, and exact fixes.'

/** @param {Record<string, any>} overrides */
function pageData(overrides) {
	return {
		title: DEFAULT_TITLE,
		description: DEFAULT_DESCRIPTION,
		canonicalUrl: CANONICAL_URL,
		imageUrl: /** @type {string | undefined} */ (undefined),
		noindex: true,
		state: /** @type {'empty' | 'error' | 'rate_limited' | 'result'} */ ('empty'),
		inputValue: '',
		domain: /** @type {string | null} */ (null),
		target: /** @type {string | null} */ (null),
		errorMessage: /** @type {string | null} */ (null),
		retryAfterSeconds: 0,
		report: /** @type {ReturnType<typeof buildCheckReport> | null} */ (null),
		...overrides
	}
}

/**
 * Create the /check server load function with injectable dependencies for unit tests.
 * @param {{
 *   inspect?: (target: string, options?: { bypassCache?: boolean }) => Promise<any>,
 *   getCached?: ((target: string) => any) | null,
 *   rateLimiter?: typeof sharedInspectRateLimiter
 * }} [deps]
 */
export function _createCheckLoad(deps = {}) {
	const inspect = deps.inspect || inspectDomain
	const getCached = deps.getCached !== undefined ? deps.getCached : deps.inspect ? null : getCachedInspection
	const rateLimiter = deps.rateLimiter || sharedInspectRateLimiter

	/** @type {import('./$types').PageServerLoad} */
	return async function load({ url, setHeaders, getClientAddress, locals }) {
		const hasOwnParam = url.searchParams.has('url') || url.searchParams.has('domain')
		if (!hasOwnParam) {
			setHeaders({ 'cache-control': 'public, max-age=3600, stale-while-revalidate=86400' })
			return pageData({
				noindex: false,
				state: 'empty',
				imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`
			})
		}

		setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex' })

		const trimmed = (url.searchParams.get('url') ?? url.searchParams.get('domain') ?? '').trim()
		if (!trimmed) {
			return pageData({
				state: 'error',
				errorMessage: 'Enter a website domain or URL to check, such as youtube.com or https://www.google.com/maps.'
			})
		}

		const parsed = normalizeInspectTarget(trimmed)
		if (!parsed) {
			return pageData({
				state: 'error',
				inputValue: trimmed.slice(0, 256),
				errorMessage:
					'Enter a valid public website domain or URL, such as youtube.com or https://www.google.com/maps. Local, private, custom-port, and IP addresses cannot be checked.'
			})
		}

		const outcome = await inspectWithRateLimit({
			target: parsed.target,
			bypassCache: url.searchParams.get('refresh') === '1',
			getClientAddress,
			inspect,
			getCached,
			rateLimiter
		})

		const isInspectorRateLimited =
			outcome.kind === 'ok' && outcome.result?.status === 'fallback' && outcome.result?.reason === 'rate_limited'

		if (outcome.kind === 'rate_limited' || isInspectorRateLimited) {
			const rawRetry = outcome.kind === 'rate_limited' ? outcome.retryAfterSeconds : outcome.result?.retryAfterSeconds
			const retryAfterSeconds = Math.max(1, Math.ceil(Number(rawRetry) || 1))
			if (locals) locals.responseStatus = 429
			setHeaders({ 'retry-after': String(retryAfterSeconds) })
			return pageData({
				title: `Rate limit reached – ${DEFAULT_TITLE}`,
				state: 'rate_limited',
				inputValue: parsed.target,
				domain: parsed.domain,
				target: parsed.target,
				retryAfterSeconds
			})
		}

		const report = buildCheckReport(outcome.result, {
			target: parsed.target,
			hasPath: parsed.hasPath,
			droppedQuery: parsed.droppedQuery
		})
		return pageData({
			title: `PWA install prompt check for ${parsed.target}`,
			description: report.summary,
			state: 'result',
			inputValue: parsed.target,
			domain: parsed.domain,
			target: parsed.target,
			report
		})
	}
}

export const load = _createCheckLoad()
