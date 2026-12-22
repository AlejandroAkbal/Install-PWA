import { normalizeDomain } from '../domain.js'
import { DEFAULT_TIMEOUT_MS, safeFetch, SsrfError } from './ssrf.js'

const HTML_MAX_BYTES = 256 * 1024
const MANIFEST_MAX_BYTES = 128 * 1024
const HEAD_SCAN_LIMIT = 64 * 1024

const DEFAULT_MAX_ENTRIES = 1000
const DEFAULT_HIT_TTL_MS = 6 * 60 * 60 * 1000
const MISS_TTL_MS = 5 * 60 * 1000
const DEFAULT_DOMAIN_COOLDOWN_MS = 5 * 1000
const DEFAULT_MAX_CONCURRENT_FETCHES = 20

const MAX_ICONS = 32
const MAX_SCREENSHOTS = 16
const MIN_SCREENSHOT_EDGE = 320
const MAX_SCREENSHOT_EDGE = 3840
const MAX_SCREENSHOT_ASPECT_RATIO = 2.3

const DISPLAY_MODES = new Set(['fullscreen', 'standalone', 'minimal-ui', 'browser'])
const INSTALLABLE_DISPLAY_MODES = new Set(['fullscreen', 'standalone', 'minimal-ui', 'window-controls-overlay'])

const NAMED_HTML_ENTITIES = /** @type {Record<string, string>} */ ({
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
	ensp: '\u2002',
	emsp: '\u2003',
	thinsp: '\u2009',
	ndash: '\u2013',
	mdash: '\u2014',
	lsquo: '\u2018',
	rsquo: '\u2019',
	sbquo: '\u201a',
	ldquo: '\u201c',
	rdquo: '\u201d',
	bdquo: '\u201e',
	laquo: '\u00ab',
	raquo: '\u00bb',
	hellip: '\u2026',
	bull: '\u2022',
	middot: '\u00b7',
	copy: '\u00a9',
	reg: '\u00ae',
	trade: '\u2122',
	times: '\u00d7',
	divide: '\u00f7',
	plusmn: '\u00b1',
	deg: '\u00b0',
	sect: '\u00a7',
	para: '\u00b6',
	cent: '\u00a2',
	pound: '\u00a3',
	yen: '\u00a5',
	euro: '\u20ac',
	larr: '\u2190',
	uarr: '\u2191',
	rarr: '\u2192',
	darr: '\u2193'
})

/**
 * Decode numeric (decimal/hex) and common named HTML entities in a single pass.
 * @param {string} value
 * @returns {string}
 */
function decodeHtmlEntities(value) {
	return value.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,15}));/gi, (match, dec, hex, named) => {
		if (dec !== undefined || hex !== undefined) {
			const codePoint = dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16)
			if (codePoint <= 0 || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
				return '\uFFFD'
			}
			return String.fromCodePoint(codePoint)
		}
		if (named !== undefined) {
			return NAMED_HTML_ENTITIES[named] || NAMED_HTML_ENTITIES[named.toLowerCase()] || match
		}
		return match
	})
}

/**
 * Parse HTML tag attributes linearly without nested-quantifier regexes.
 * @param {string} attrText
 * @returns {Record<string, string>}
 */
function parseAttributes(attrText) {
	/** @type {Record<string, string>} */
	const attrs = {}
	const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
	let match = pattern.exec(attrText)
	while (match !== null) {
		const key = match[1].toLowerCase()
		const rawVal = match[2] !== undefined ? match[2] : match[3] !== undefined ? match[3] : match[4] || ''
		attrs[key] = decodeHtmlEntities(rawVal.trim())
		match = pattern.exec(attrText)
	}
	return attrs
}

/**
 * Resolve a URL relative to baseUrl, allowing only http: and https:.
 * @param {string | undefined} raw
 * @param {string} baseUrl
 * @returns {string | null}
 */
function resolveHttpUrl(raw, baseUrl) {
	if (typeof raw !== 'string') return null
	const trimmed = raw.trim()
	if (!trimmed) return null
	try {
		const resolved = new URL(trimmed, baseUrl)
		if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null
		return resolved.href
	} catch {
		return null
	}
}

/**
 * Parse the maximum square edge dimension from a sizes attribute (e.g. "192x192 512x512" or "any").
 * @param {string | undefined} sizes
 * @returns {{ maxEdge: number, any: boolean, dimensions: Array<{ width: number, height: number }> }}
 */
function parseIconSizes(sizes) {
	if (typeof sizes !== 'string' || !sizes.trim()) {
		return { maxEdge: 0, any: false, dimensions: [] }
	}
	let maxEdge = 0
	let any = false
	/** @type {Array<{ width: number, height: number }>} */
	const dimensions = []

	for (const token of sizes.trim().split(/\s+/)) {
		if (token.toLowerCase() === 'any') {
			any = true
			continue
		}
		const match = /^([1-9]\d{0,4})[xX]([1-9]\d{0,4})$/.exec(token)
		if (!match) continue
		const width = Number(match[1])
		const height = Number(match[2])
		dimensions.push({ width, height })
		const edge = Math.min(width, height)
		if (edge > maxEdge) maxEdge = edge
	}

	return { maxEdge, any, dimensions }
}

/**
 * Parse RFC 8288 HTTP Link headers for rel="manifest" or rel="serviceworker",
 * preserving commas inside <...> URIs and "..." quoted parameter values.
 * @param {string | string[] | undefined} headerValue
 * @param {string} baseUrl
 * @returns {{ manifestUrl: string | null, hasServiceWorkerLink: boolean }}
 */
function parseLinkHeader(headerValue, baseUrl) {
	let manifestUrl = null
	let hasServiceWorkerLink = false
	if (!headerValue) return { manifestUrl, hasServiceWorkerLink }

	const headers = Array.isArray(headerValue) ? headerValue : [headerValue]

	for (const header of headers) {
		if (typeof header !== 'string') continue
		let i = 0
		const len = header.length

		while (i < len) {
			while (i < len && (header[i] === ' ' || header[i] === '\t' || header[i] === ',')) i++
			if (i >= len) break

			if (header[i] !== '<') {
				let inQuotes = false
				while (i < len) {
					const ch = header[i]
					if (inQuotes) {
						if (ch === '\\' && i + 1 < len) {
							i += 2
							continue
						}
						if (ch === '"') inQuotes = false
					} else if (ch === '"') {
						inQuotes = true
					} else if (ch === ',') {
						i++
						break
					}
					i++
				}
				continue
			}

			i++
			const uriEnd = header.indexOf('>', i)
			if (uriEnd === -1) break
			const targetUri = header.slice(i, uriEnd).trim()
			i = uriEnd + 1

			/** @type {string | null} */
			let relValue = null

			while (i < len) {
				while (i < len && (header[i] === ' ' || header[i] === '\t')) i++
				if (i >= len) break
				if (header[i] === ',') {
					i++
					break
				}
				if (header[i] !== ';') {
					i++
					continue
				}
				i++

				while (i < len && (header[i] === ' ' || header[i] === '\t')) i++
				const nameStart = i
				while (
					i < len &&
					header[i] !== '=' &&
					header[i] !== ';' &&
					header[i] !== ',' &&
					header[i] !== ' ' &&
					header[i] !== '\t'
				) {
					i++
				}
				const paramName = header.slice(nameStart, i).toLowerCase()

				while (i < len && (header[i] === ' ' || header[i] === '\t')) i++
				let paramVal = ''
				if (i < len && header[i] === '=') {
					i++
					while (i < len && (header[i] === ' ' || header[i] === '\t')) i++
					if (i < len && header[i] === '"') {
						i++
						while (i < len) {
							if (header[i] === '\\' && i + 1 < len) {
								paramVal += header[i + 1]
								i += 2
								continue
							}
							if (header[i] === '"') {
								i++
								break
							}
							paramVal += header[i]
							i++
						}
					} else {
						const valStart = i
						while (i < len && header[i] !== ';' && header[i] !== ',' && header[i] !== ' ' && header[i] !== '\t') {
							i++
						}
						paramVal = header.slice(valStart, i)
					}
				}

				if (paramName === 'rel' && relValue === null) {
					relValue = paramVal
				}
			}

			if (relValue) {
				const rels = relValue.toLowerCase().split(/\s+/).filter(Boolean)
				if (!manifestUrl && rels.includes('manifest')) {
					manifestUrl = resolveHttpUrl(targetUri, baseUrl)
				}
				if (rels.includes('serviceworker')) {
					hasServiceWorkerLink = true
				}
			}
		}
	}

	return { manifestUrl, hasServiceWorkerLink }
}

/**
 * Extract manifest link, apple-touch-icon, theme-color, title, description, and SW hint from HTML.
 * @param {string} html
 * @param {string} pageUrl
 * @param {string | string[] | undefined} [linkHeader]
 */
export function extractHtmlMeta(html, pageUrl, linkHeader) {
	const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '')
	const headEnd = withoutComments.search(/<\/head>/i)
	const headSlice =
		headEnd !== -1
			? withoutComments.slice(0, Math.min(headEnd, HEAD_SCAN_LIMIT))
			: withoutComments.slice(0, HEAD_SCAN_LIMIT)

	const linkHeaderMeta = parseLinkHeader(linkHeader, pageUrl)

	/** @type {string | null} */
	let manifestUrl = null
	/** @type {string | null} */
	let appleTouchIcon = null
	let bestAppleIconEdge = -1
	/** @type {string | null} */
	let themeColor = null
	/** @type {string | null} */
	let description = null
	let hasServiceWorkerLink = linkHeaderMeta.hasServiceWorkerLink

	const linkPattern = /<link\b([^>]*)>/gi
	let linkMatch = linkPattern.exec(headSlice)
	while (linkMatch !== null) {
		const attrs = parseAttributes(linkMatch[1])
		const rels = (attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean)

		if (!manifestUrl && rels.includes('manifest') && attrs.href) {
			manifestUrl = resolveHttpUrl(attrs.href, pageUrl)
		}

		if (rels.includes('apple-touch-icon') || rels.includes('apple-touch-icon-precomposed')) {
			const iconUrl = resolveHttpUrl(attrs.href, pageUrl)
			if (iconUrl) {
				const { maxEdge } = parseIconSizes(attrs.sizes)
				if (maxEdge > bestAppleIconEdge) {
					bestAppleIconEdge = maxEdge
					appleTouchIcon = iconUrl
				}
			}
		}

		if (rels.includes('serviceworker')) {
			hasServiceWorkerLink = true
		}

		linkMatch = linkPattern.exec(headSlice)
	}

	if (!manifestUrl && linkHeaderMeta.manifestUrl) {
		manifestUrl = linkHeaderMeta.manifestUrl
	}

	const metaPattern = /<meta\b([^>]*)>/gi
	let metaMatch = metaPattern.exec(headSlice)
	while (metaMatch !== null) {
		const attrs = parseAttributes(metaMatch[1])
		const name = (attrs.name || '').toLowerCase()
		if (name === 'theme-color' && !themeColor && attrs.content) {
			themeColor = attrs.content.slice(0, 64)
		} else if (name === 'description' && !description && attrs.content) {
			description = attrs.content.slice(0, 300)
		}
		metaMatch = metaPattern.exec(headSlice)
	}

	const titleMatch = /<title\b[^>]*>([^<]*)<\/title>/i.exec(headSlice)
	const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()).slice(0, 120) || null : null

	const swHint = hasServiceWorkerLink || /\bserviceWorker\s*\.\s*register\s*\(/i.test(withoutComments)

	return {
		manifestUrl,
		appleTouchIcon,
		themeColor,
		title,
		description,
		swHint
	}
}

/**
 * Returns true if an icon declares a usable app-icon purpose (any or maskable).
 * @param {{ purpose: string[] }} icon
 * @returns {boolean}
 */
function hasUsableIconPurpose(icon) {
	return icon.purpose.includes('any') || icon.purpose.includes('maskable')
}

/**
 * Returns true if screenshot dimensions satisfy Chromium rich-install bounds:
 * each edge in [320, 3840] and aspect ratio <= 2.3.
 * @param {number} width
 * @param {number} height
 * @returns {boolean}
 */
function isValidScreenshotDimension(width, height) {
	const minEdge = Math.min(width, height)
	const maxEdge = Math.max(width, height)
	if (minEdge < MIN_SCREENSHOT_EDGE || maxEdge > MAX_SCREENSHOT_EDGE) return false
	return maxEdge / minEdge <= MAX_SCREENSHOT_ASPECT_RATIO
}

/**
 * Pick the highest-resolution HTTPS icon >= 128px for UI display.
 * @param {Array<{ src: string, maxEdge: number, any: boolean, purpose: string[] }>} icons
 * @returns {string | null}
 */
function pickBestHttpsIcon(icons) {
	/** @type {string | null} */
	let bestSrc = null
	let bestScore = -1

	for (const icon of icons) {
		if (!icon.src.startsWith('https://')) continue
		if (!hasUsableIconPurpose(icon)) continue
		if (!icon.any && icon.maxEdge < 128) continue
		const sizeScore = icon.any ? 1024 : Math.min(icon.maxEdge, 1024)
		const purposeBonus = icon.purpose.includes('any') ? 100 : 0
		const score = sizeScore + purposeBonus
		if (score > bestScore) {
			bestScore = score
			bestSrc = icon.src
		}
	}

	return bestSrc
}

/**
 * Parse and validate a Web App Manifest JSON string into a normalized inspection record.
 * @param {string} rawText
 * @param {string} manifestUrl
 * @param {string} pageUrl
 * @param {ReturnType<typeof extractHtmlMeta>} htmlMeta
 */
export function parseManifest(rawText, manifestUrl, pageUrl, htmlMeta) {
	const cleaned = rawText.replace(/^\uFEFF/, '')
	/** @type {unknown} */
	let data
	try {
		data = JSON.parse(cleaned)
	} catch {
		return null
	}

	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		return null
	}

	const obj = /** @type {Record<string, unknown>} */ (data)
	const pageOrigin = new URL(pageUrl).origin
	const isHttps = pageUrl.startsWith('https://')

	const readString = (/** @type {string} */ key, maxLen = 200) => {
		const value = obj[key]
		if (typeof value !== 'string') return null
		const trimmed = value.trim()
		return trimmed ? trimmed.slice(0, maxLen) : null
	}

	const name = readString('name', 120)
	const shortName = readString('short_name', 60)
	const description = readString('description', 300) || htmlMeta.description
	const themeColor = readString('theme_color', 64) || htmlMeta.themeColor
	const backgroundColor = readString('background_color', 64)

	const rawStartUrl = readString('start_url', 512)
	const resolvedStart = rawStartUrl ? resolveHttpUrl(rawStartUrl, manifestUrl) : null
	const startUrl = resolvedStart && new URL(resolvedStart).origin === pageOrigin ? resolvedStart : pageUrl

	const rawScope = readString('scope', 512)
	const resolvedScope = rawScope ? resolveHttpUrl(rawScope, manifestUrl) : null
	const defaultScope = startUrl.replace(/[?#].*$/, '').replace(/[^/]*$/, '') || `${pageOrigin}/`
	const scope =
		resolvedScope &&
		new URL(resolvedScope).origin === pageOrigin &&
		startUrl.startsWith(resolvedScope.replace(/[?#].*$/, ''))
			? resolvedScope
			: defaultScope

	const rawId = readString('id', 512)
	let resolvedId = null
	if (rawId) {
		const candidateId = resolveHttpUrl(rawId, `${pageOrigin}/`)
		if (candidateId && new URL(candidateId).origin === pageOrigin) {
			resolvedId = candidateId.replace(/#.*$/, '')
		}
	}
	const explicitId = resolvedId !== null
	const id = resolvedId || startUrl.replace(/#.*$/, '')

	const rawDisplay = readString('display', 40)
	const display = rawDisplay && DISPLAY_MODES.has(rawDisplay.toLowerCase()) ? rawDisplay.toLowerCase() : 'browser'

	const displayOverride = Array.isArray(obj.display_override)
		? obj.display_override
				.filter((d) => typeof d === 'string')
				.map((d) => d.trim().toLowerCase())
				.filter(Boolean)
				.slice(0, 8)
		: []

	const effectiveDisplay = displayOverride.find((mode) => INSTALLABLE_DISPLAY_MODES.has(mode)) || display

	/** @type {Array<{ src: string, sizes: string | null, type: string | null, purpose: string[], maxEdge: number, any: boolean }>} */
	const icons = []
	if (Array.isArray(obj.icons)) {
		for (const item of obj.icons) {
			if (icons.length >= MAX_ICONS) break
			if (!item || typeof item !== 'object') continue
			const iconObj = /** @type {Record<string, unknown>} */ (item)
			const src = typeof iconObj.src === 'string' ? resolveHttpUrl(iconObj.src, manifestUrl) : null
			if (!src) continue
			const sizes = typeof iconObj.sizes === 'string' ? iconObj.sizes.trim().slice(0, 64) || null : null
			const type = typeof iconObj.type === 'string' ? iconObj.type.trim().slice(0, 64) || null : null
			const purposeTokens =
				typeof iconObj.purpose === 'string'
					? iconObj.purpose
							.toLowerCase()
							.split(/\s+/)
							.filter((p) => p === 'any' || p === 'maskable' || p === 'monochrome')
					: []
			const purpose = purposeTokens.length > 0 ? purposeTokens : ['any']
			const parsedSize = parseIconSizes(sizes || undefined)
			icons.push({ src, sizes, type, purpose, maxEdge: parsedSize.maxEdge, any: parsedSize.any })
		}
	}

	/** @type {Array<{ src: string, sizes: string | null, type: string | null, formFactor: string | null, label: string | null }>} */
	const screenshots = []
	let hasNarrowScreenshot = false
	let hasWideScreenshot = false
	if (Array.isArray(obj.screenshots)) {
		for (const item of obj.screenshots) {
			if (screenshots.length >= MAX_SCREENSHOTS) break
			if (!item || typeof item !== 'object') continue
			const shotObj = /** @type {Record<string, unknown>} */ (item)
			const src = typeof shotObj.src === 'string' ? resolveHttpUrl(shotObj.src, manifestUrl) : null
			if (!src) continue
			const sizes = typeof shotObj.sizes === 'string' ? shotObj.sizes.trim().slice(0, 64) || null : null
			const type = typeof shotObj.type === 'string' ? shotObj.type.trim().slice(0, 64) || null : null
			const rawFormFactor = typeof shotObj.form_factor === 'string' ? shotObj.form_factor.trim().toLowerCase() : null
			const formFactor = rawFormFactor === 'narrow' || rawFormFactor === 'wide' ? rawFormFactor : null
			const label = typeof shotObj.label === 'string' ? shotObj.label.trim().slice(0, 120) || null : null

			if (sizes) {
				const parsedSize = parseIconSizes(sizes)
				for (const dim of parsedSize.dimensions) {
					if (!isValidScreenshotDimension(dim.width, dim.height)) continue
					if (formFactor === 'narrow') {
						if (dim.height >= dim.width) hasNarrowScreenshot = true
					} else if (formFactor === 'wide') {
						if (dim.width >= dim.height) hasWideScreenshot = true
					} else {
						if (dim.height > dim.width) hasNarrowScreenshot = true
						if (dim.width > dim.height) hasWideScreenshot = true
					}
				}
			}

			screenshots.push({ src, sizes, type, formFactor, label })
		}
	}

	const hasName = Boolean(name || shortName)
	const hasInstallableDisplay = INSTALLABLE_DISPLAY_MODES.has(effectiveDisplay)
	const hasIcon192 = icons.some((icon) => hasUsableIconPurpose(icon) && (icon.any || icon.maxEdge >= 192))
	const hasIcon512 = icons.some((icon) => hasUsableIconPurpose(icon) && (icon.any || icon.maxEdge >= 512))
	const hasMaskableIcon = icons.some((icon) => icon.purpose.includes('maskable'))
	const hasAppleTouchIcon = Boolean(htmlMeta.appleTouchIcon)
	const hasRichInstallScreenshots = hasNarrowScreenshot || hasWideScreenshot

	return {
		manifest: {
			id,
			explicitId,
			name,
			shortName,
			displayName: shortName || name || htmlMeta.title || null,
			description,
			startUrl,
			scope,
			display,
			displayOverride,
			themeColor,
			backgroundColor,
			bestIcon: pickBestHttpsIcon(icons),
			icons: icons.map(({ src, sizes, type, purpose }) => ({ src, sizes, type, purpose })),
			screenshots
		},
		checks: {
			https: isHttps,
			hasManifest: true,
			hasName,
			hasExplicitId: explicitId,
			hasInstallableDisplay,
			hasIcon192,
			hasIcon512,
			hasMaskableIcon,
			hasAppleTouchIcon,
			hasNarrowScreenshot,
			hasWideScreenshot,
			hasRichInstallScreenshots,
			swHint: htmlMeta.swHint,
			installable: isHttps && hasName && hasInstallableDisplay && hasIcon192 && hasIcon512
		}
	}
}

/**
 * Map internal SSRF/network errors to safe public reason codes without leaking host details.
 * @param {unknown} err
 * @returns {string}
 */
function mapErrorReason(err) {
	if (err instanceof SsrfError) {
		switch (err.code) {
			case 'BLOCKED_IP':
			case 'DISALLOWED_HOST':
			case 'DISALLOWED_PROTOCOL':
			case 'DISALLOWED_PORT':
				return 'blocked'
			case 'TIMEOUT':
				return 'timeout'
			case 'RESPONSE_TOO_LARGE':
				return 'response_too_large'
			case 'TOO_MANY_REDIRECTS':
			case 'REDIRECT_LOOP':
				return 'too_many_redirects'
			case 'DNS_LOOKUP_FAILED':
				return 'dns_error'
			default:
				return 'upstream_error'
		}
	}
	return 'upstream_error'
}

/**
 * Build a graceful fallback inspection record so upstream failures never surface as 5xx.
 * @param {string} domain
 * @param {string} reason
 * @param {string} fetchedAt
 * @param {{
 *   pageUrl?: string | null,
 *   manifestUrl?: string | null,
 *   meta?: { title: string | null, description: string | null, themeColor: string | null, appleTouchIcon: string | null },
 *   swHint?: boolean
 * }} [extra]
 */
function buildFallbackRecord(domain, reason, fetchedAt, extra = {}) {
	const pageUrl = extra.pageUrl || null
	const meta = extra.meta || { title: null, description: null, themeColor: null, appleTouchIcon: null }
	const isHttps = Boolean(pageUrl && pageUrl.startsWith('https://'))
	return {
		status: /** @type {const} */ ('fallback'),
		domain,
		reason,
		fetchedAt,
		pageUrl,
		manifestUrl: extra.manifestUrl || null,
		manifest: null,
		meta,
		checks: {
			https: isHttps,
			hasManifest: false,
			hasName: false,
			hasExplicitId: false,
			hasInstallableDisplay: false,
			hasIcon192: false,
			hasIcon512: false,
			hasMaskableIcon: false,
			hasAppleTouchIcon: Boolean(meta.appleTouchIcon),
			hasNarrowScreenshot: false,
			hasWideScreenshot: false,
			hasRichInstallScreenshots: false,
			swHint: Boolean(extra.swHint),
			installable: false
		}
	}
}

/**
 * Create an isolated manifest inspector with bounded LRU cache, single-flight coalescing,
 * per-domain upstream cooldown, and concurrent fetch cap.
 * @param {{
 *   maxEntries?: number,
 *   hitTtlMs?: number,
 *   domainCooldownMs?: number,
 *   maxConcurrentFetches?: number,
 *   timeoutMs?: number,
 *   protocol?: 'https:' | 'http:',
 *   lookup?: import('./ssrf.js').LookupAllFn,
 *   agent?: import('node:http').Agent | false,
 *   now?: () => number
 * }} [options]
 */
export function createManifestInspector(options = {}) {
	const maxEntries = options.maxEntries !== undefined ? options.maxEntries : DEFAULT_MAX_ENTRIES
	const hitTtlMs = options.hitTtlMs !== undefined ? options.hitTtlMs : DEFAULT_HIT_TTL_MS
	const domainCooldownMs =
		options.domainCooldownMs !== undefined ? options.domainCooldownMs : DEFAULT_DOMAIN_COOLDOWN_MS
	const maxConcurrentFetches =
		options.maxConcurrentFetches !== undefined ? options.maxConcurrentFetches : DEFAULT_MAX_CONCURRENT_FETCHES
	const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : DEFAULT_TIMEOUT_MS
	const protocol = options.protocol || 'https:'
	const now = options.now || Date.now

	/** @type {Map<string, { value: any, expiresAt: number }>} */
	const cache = new Map()
	/** @type {Map<string, Promise<any>>} */
	const inFlight = new Map()
	/** @type {Map<string, number>} */
	const lastFetchAt = new Map()

	/** @param {string} key */
	function getCached(key) {
		const entry = cache.get(key)
		if (!entry) return null
		if (now() >= entry.expiresAt) {
			cache.delete(key)
			return null
		}
		// Refresh LRU recency.
		cache.delete(key)
		cache.set(key, entry)
		return entry.value
	}

	/**
	 * @param {string} key
	 * @param {any} value
	 * @param {number} ttlMs
	 */
	function setCached(key, value, ttlMs) {
		if (maxEntries <= 0) return
		cache.delete(key)
		cache.set(key, { value, expiresAt: now() + ttlMs })
		while (cache.size > maxEntries) {
			const oldest = cache.keys().next().value
			if (oldest === undefined) break
			cache.delete(oldest)
		}
	}

	/**
	 * Record an upstream fetch timestamp in a bounded map.
	 * @param {string} domain
	 * @param {number} timestamp
	 */
	function recordFetchAttempt(domain, timestamp) {
		lastFetchAt.delete(domain)
		lastFetchAt.set(domain, timestamp)
		const maxTracked = Math.max(maxEntries * 2, 100)
		while (lastFetchAt.size > maxTracked) {
			const oldest = lastFetchAt.keys().next().value
			if (oldest === undefined) break
			lastFetchAt.delete(oldest)
		}
	}

	/**
	 * Fetch HTML and manifest for a validated domain within the total timeout budget.
	 * @param {string} domain
	 */
	async function fetchAndInspect(domain) {
		const fetchedAt = new Date(now()).toISOString()
		const deadline = Date.now() + timeoutMs

		try {
			const htmlRes = await safeFetch(`${protocol}//${domain}/`, {
				maxBytes: HTML_MAX_BYTES,
				timeoutMs: Math.max(1, deadline - Date.now()),
				accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
				lookup: options.lookup,
				agent: options.agent
			})

			if (htmlRes.status < 200 || htmlRes.status >= 400) {
				return buildFallbackRecord(domain, 'http_error', fetchedAt, { pageUrl: htmlRes.finalUrl })
			}

			const html = htmlRes.body.toString('utf8')
			const htmlMeta = extractHtmlMeta(html, htmlRes.finalUrl, htmlRes.headers.link)
			const meta = {
				title: htmlMeta.title,
				description: htmlMeta.description,
				themeColor: htmlMeta.themeColor,
				appleTouchIcon: htmlMeta.appleTouchIcon
			}

			if (!htmlMeta.manifestUrl) {
				return buildFallbackRecord(domain, 'no_manifest', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					meta,
					swHint: htmlMeta.swHint
				})
			}

			const remainingForManifest = deadline - Date.now()
			if (remainingForManifest <= 0) {
				return buildFallbackRecord(domain, 'timeout', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					manifestUrl: htmlMeta.manifestUrl,
					meta,
					swHint: htmlMeta.swHint
				})
			}

			const manifestRes = await safeFetch(htmlMeta.manifestUrl, {
				maxBytes: MANIFEST_MAX_BYTES,
				timeoutMs: remainingForManifest,
				accept: 'application/manifest+json, application/json;q=0.9, */*;q=0.1',
				lookup: options.lookup,
				agent: options.agent
			})

			if (manifestRes.status < 200 || manifestRes.status >= 400) {
				return buildFallbackRecord(domain, 'manifest_http_error', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					manifestUrl: manifestRes.finalUrl,
					meta
				})
			}

			const parsed = parseManifest(manifestRes.body.toString('utf8'), manifestRes.finalUrl, htmlRes.finalUrl, htmlMeta)

			if (!parsed) {
				return buildFallbackRecord(domain, 'invalid_manifest', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					manifestUrl: manifestRes.finalUrl,
					meta
				})
			}

			return {
				status: /** @type {const} */ ('ok'),
				domain,
				reason: null,
				fetchedAt,
				pageUrl: htmlRes.finalUrl,
				manifestUrl: manifestRes.finalUrl,
				manifest: parsed.manifest,
				meta,
				checks: parsed.checks
			}
		} catch (err) {
			return buildFallbackRecord(domain, mapErrorReason(err), fetchedAt)
		}
	}

	/**
	 * Inspect a user-supplied domain safely with caching, single-flight, and throttling.
	 * @param {string} rawDomain
	 */
	async function inspect(rawDomain) {
		const domain = normalizeDomain(rawDomain)
		if (!domain) {
			throw new SsrfError('DISALLOWED_HOST', 'Invalid domain')
		}

		const cached = getCached(domain)
		if (cached) return cached

		const existing = inFlight.get(domain)
		if (existing) return existing

		const currentTime = now()
		const previousAttempt = lastFetchAt.get(domain)
		if (domainCooldownMs > 0 && previousAttempt !== undefined && currentTime - previousAttempt < domainCooldownMs) {
			return buildFallbackRecord(domain, 'rate_limited', new Date(currentTime).toISOString())
		}

		if (inFlight.size >= maxConcurrentFetches) {
			return buildFallbackRecord(domain, 'busy', new Date(currentTime).toISOString())
		}

		recordFetchAttempt(domain, currentTime)

		const promise = fetchAndInspect(domain)
			.then((record) => {
				const ttl = record.status === 'ok' ? hitTtlMs : MISS_TTL_MS
				setCached(domain, record, ttl)
				return record
			})
			.finally(() => {
				inFlight.delete(domain)
			})

		inFlight.set(domain, promise)
		return promise
	}

	return {
		inspect,
		getCacheSize: () => cache.size
	}
}

const defaultInspector = createManifestInspector()

/**
 * Inspect a domain using the shared server-side manifest inspector.
 * @param {string} rawDomain
 */
export function inspectDomain(rawDomain) {
	return defaultInspector.inspect(rawDomain)
}
