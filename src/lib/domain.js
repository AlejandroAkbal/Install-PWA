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
