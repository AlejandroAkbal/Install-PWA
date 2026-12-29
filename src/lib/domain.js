export const SITE_ORIGIN = 'https://www.installpwa.com'

const HOSTNAME_LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/
const TOP_LEVEL_DOMAIN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/
const RESERVED_TLDS = new Set(['local', 'internal', 'arpa', 'localhost'])

/**
 * Normalize a bare hostname or URL that points at a hostname only.
 * Returns a lowercase, validated hostname, or null when invalid.
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function normalizeDomain(value) {
	if (typeof value !== 'string') return null

	const trimmed = value.trim()
	if (!trimmed || trimmed.length > 2048) return null
	if (/\s|[\\]/.test(trimmed)) return null

	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`

	/** @type {URL} */
	let parsed
	try {
		parsed = new URL(withScheme)
	} catch {
		return null
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
	if (parsed.username || parsed.password || parsed.port) return null
	if (parsed.pathname !== '/' || parsed.search || parsed.hash) return null

	const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '')
	if (!hostname || hostname.length > 253) return null

	const labels = hostname.split('.')
	if (labels.length < 2) return null
	if (!labels.every((label) => HOSTNAME_LABEL.test(label))) return null
	const tld = labels[labels.length - 1]
	if (!TOP_LEVEL_DOMAIN.test(tld) || RESERVED_TLDS.has(tld)) return null

	return hostname
}

/**
 * Extract a normalized hostname from free-form URL input.
 * Bare hostnames such as "youtube.com" are accepted and get a default scheme.
 * @param {string | null | undefined} value
 * @returns {string | null}
 */
export function domainFromUrlInput(value) {
	if (typeof value !== 'string') return null

	const trimmed = value.trim()
	if (!trimmed || trimmed.length > 2048) return null

	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`

	/** @type {URL} */
	let parsed
	try {
		parsed = new URL(withScheme)
	} catch {
		return null
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
	if (parsed.username || parsed.password) return null

	return normalizeDomain(parsed.hostname)
}

/**
 * Normalize a bare domain or http(s) URL for server-side page inspection.
 * Preserves the normalized pathname, drops query strings and fragments, and rejects
 * credentials, non-default ports, oversized paths, and private/local/IP hosts.
 * @param {string | null | undefined} value
 * @returns {{
 *   domain: string,
 *   pathname: string,
 *   hasPath: boolean,
 *   target: string,
 *   droppedQuery: boolean
 * } | null}
 */
export function normalizeInspectTarget(value) {
	if (typeof value !== 'string') return null

	const trimmed = value.trim()
	if (!trimmed || trimmed.length > 2048 || /\s|[\\]/.test(trimmed)) return null

	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`

	/** @type {URL} */
	let parsed
	try {
		parsed = new URL(withScheme)
	} catch {
		return null
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
	if (parsed.username || parsed.password || parsed.port) return null

	const domain = normalizeDomain(parsed.hostname)
	if (!domain) return null

	const pathname = parsed.pathname || '/'
	if (pathname.length > 512) return null

	const hasPath = pathname !== '/'
	return {
		domain,
		pathname,
		hasPath,
		target: hasPath ? `${domain}${pathname}` : domain,
		droppedQuery: parsed.search.length > 0
	}
}

/**
 * Build WebApplication + BreadcrumbList JSON-LD for tool pages, safely escaped for inline <script>.
 * @param {{ name: string, path: string, crumb: string, description: string }} opts
 */
export function buildToolStructuredData(opts) {
	return JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: opts.name,
			url: `${SITE_ORIGIN}${opts.path}`,
			applicationCategory: 'DeveloperApplication',
			operatingSystem: 'Any',
			description: opts.description,
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
				{ '@type': 'ListItem', position: 2, name: opts.crumb, item: `${SITE_ORIGIN}${opts.path}` }
			]
		}
	]).replace(/</g, '\\u003c')
}

/**
 * Build WebSite + WebApplication JSON-LD for the homepage, safely escaped for inline <script>.
 * @returns {string}
 */
export function buildHomeStructuredData() {
	return JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'WebSite',
			name: 'Install PWA',
			alternateName: ['InstallPWA', 'installpwa.com'],
			url: `${SITE_ORIGIN}/`
		},
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: 'Install PWA',
			url: `${SITE_ORIGIN}/`,
			applicationCategory: 'UtilitiesApplication',
			operatingSystem: 'Android, iOS, Windows, macOS',
			description: 'Learn how to install any website as an app on Android, iPhone, iPad, Windows, and Mac.',
			offers: {
				'@type': 'Offer',
				price: '0',
				priceCurrency: 'USD'
			}
		}
	]).replace(/</g, '\\u003c')
}
