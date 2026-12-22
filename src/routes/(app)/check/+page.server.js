import { buildCheckReport } from '../../../lib/check-report.js'
import { domainFromUrlInput, SITE_ORIGIN } from '../../../lib/domain.js'
import { inspectWithRateLimit, sharedInspectRateLimiter } from '../../../lib/server/inspect-limit.js'
import { getCachedInspection, inspectDomain } from '../../../lib/server/manifest.js'

const CANONICAL_URL = `${SITE_ORIGIN}/check`
const DEFAULT_TITLE = 'PWA Installability Checker'
const DEFAULT_DESCRIPTION =
	'Check if any website can be installed as an app in Chrome, Edge, and Safari. Inspect web app manifest requirements, icons, and exact fixes.'

/**
 * Create the /check server load function with injectable dependencies for unit tests.
 * @param {{
 *   inspect?: (domain: string) => Promise<any>,
 *   getCached?: ((domain: string) => any) | null,
 *   rateLimiter?: typeof sharedInspectRateLimiter
 * }} [deps]
 */
export function _createCheckLoad(deps = {}) {
	const inspect = deps.inspect || inspectDomain
	const getCached = deps.getCached !== undefined ? deps.getCached : deps.inspect ? null : getCachedInspection
	const rateLimiter = deps.rateLimiter || sharedInspectRateLimiter

	/** @type {import('./$types').PageServerLoad} */
	return async function load({ url, setHeaders, getClientAddress }) {
		const hasQuery = url.search.length > 0
		const rawInput = url.searchParams.get('url') ?? url.searchParams.get('domain')

		if (!hasQuery) {
			setHeaders({
				'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
			})
			return {
				title: DEFAULT_TITLE,
				description: DEFAULT_DESCRIPTION,
				canonicalUrl: CANONICAL_URL,
				imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`,
				noindex: false,
				state: /** @type {const} */ ('empty'),
				inputValue: '',
				domain: null,
				errorMessage: null,
				retryAfterSeconds: 0,
				report: null
			}
		}

		setHeaders({
			'cache-control': 'no-store',
			'x-robots-tag': 'noindex'
		})

		const trimmed = (rawInput || '').trim()
		const inputValue = trimmed.slice(0, 256)

		if (!trimmed) {
			return {
				title: DEFAULT_TITLE,
				description: DEFAULT_DESCRIPTION,
				canonicalUrl: CANONICAL_URL,
				imageUrl: undefined,
				noindex: true,
				state: /** @type {const} */ ('error'),
				inputValue: '',
				domain: null,
				errorMessage: 'Enter a website domain or URL to check, such as youtube.com or https://youtube.com.',
				retryAfterSeconds: 0,
				report: null
			}
		}

		const domain = domainFromUrlInput(trimmed)
		if (!domain) {
			return {
				title: DEFAULT_TITLE,
				description: DEFAULT_DESCRIPTION,
				canonicalUrl: CANONICAL_URL,
				imageUrl: undefined,
				noindex: true,
				state: /** @type {const} */ ('error'),
				inputValue,
				domain: null,
				errorMessage:
					'Enter a valid public website domain, such as youtube.com or https://youtube.com/path. Local, private, and IP addresses cannot be checked.',
				retryAfterSeconds: 0,
				report: null
			}
		}

		const outcome = await inspectWithRateLimit({ domain, getClientAddress, inspect, getCached, rateLimiter })

		if (outcome.kind === 'rate_limited') {
			setHeaders({
				'retry-after': String(outcome.retryAfterSeconds)
			})
			return {
				title: `Rate limit reached – ${DEFAULT_TITLE}`,
				description: DEFAULT_DESCRIPTION,
				canonicalUrl: CANONICAL_URL,
				imageUrl: undefined,
				noindex: true,
				state: /** @type {const} */ ('rate_limited'),
				inputValue: domain,
				domain,
				errorMessage: null,
				retryAfterSeconds: outcome.retryAfterSeconds,
				report: null
			}
		}

		const report = buildCheckReport(outcome.result)
		return {
			title: `PWA check for ${domain}`,
			description: report.summary,
			canonicalUrl: CANONICAL_URL,
			imageUrl: undefined,
			noindex: true,
			state: /** @type {const} */ ('result'),
			inputValue: domain,
			domain,
			errorMessage: null,
			retryAfterSeconds: 0,
			report
		}
	}
}

export const load = _createCheckLoad()
