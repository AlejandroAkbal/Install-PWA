import { StringDecoder } from 'node:string_decoder'
import { Parser } from 'htmlparser2'
import { normalizeDomain } from '../domain.js'
import { DEFAULT_TIMEOUT_MS, safeFetch, SsrfError } from './ssrf.js'

export const HTML_MAX_BYTES = 1536 * 1024
const MANIFEST_MAX_BYTES = 128 * 1024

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
const MAX_TITLE_BUFFER = 512

const DISPLAY_MODES = new Set(['fullscreen', 'standalone', 'minimal-ui', 'browser'])
const INSTALLABLE_DISPLAY_MODES = new Set([
	'fullscreen',
	'standalone',
	'minimal-ui',
	'window-controls-overlay',
	'tabbed'
])
const SUPPORTED_DISPLAY_MODES = new Set([...DISPLAY_MODES, ...INSTALLABLE_DISPLAY_MODES])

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
 * Parse RFC 8288 HTTP Link headers for rel="manifest",
 * preserving commas inside <...> URIs and "..." quoted parameter values.
 * @param {string | string[] | undefined} headerValue
 * @param {string} baseUrl
 * @returns {string | null}
 */
function parseLinkHeaderManifest(headerValue, baseUrl) {
	if (!headerValue) return null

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
				if (rels.includes('manifest')) {
					const resolved = resolveHttpUrl(targetUri, baseUrl)
					if (resolved) return resolved
				}
			}
		}
	}

	return null
}

/**
 * Create a streaming HTML <head> parser backed by htmlparser2.
 * Stops tokenizing as soon as </head> or <body> is reached.
 * @param {string} pageUrl
 */
function createHtmlHeadParser(pageUrl) {
	/** @type {string | null} */
	let manifestUrl = null
	/** @type {string | null} */
	let appleTouchIcon = null
	let bestAppleIconEdge = -1
	/** @type {string | null} */
	let themeColor = null
	/** @type {string | null} */
	let description = null

	let inTitle = false
	let hasTitle = false
	let titleText = ''
	let templateDepth = 0
	let done = false

	const decoder = new StringDecoder('utf8')

	const parser = new Parser(
		{
			onopentag(name, attrs) {
				if (done) return
				if (name === 'template') {
					templateDepth += 1
					return
				}
				if (templateDepth > 0) return

				if (name === 'body') {
					done = true
					parser.pause()
					return
				}

				if (name === 'link') {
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
					return
				}

				if (name === 'meta') {
					const metaName = (attrs.name || '').trim().toLowerCase()
					const content = (attrs.content || '').trim()
					if (metaName === 'theme-color' && !themeColor && content) {
						themeColor = content.slice(0, 64)
					} else if (metaName === 'description' && !description && content) {
						description = content.slice(0, 300)
					}
					return
				}

				if (name === 'title' && !hasTitle) {
					inTitle = true
				}
			},
			ontext(text) {
				if (done || !inTitle || templateDepth > 0) return
				if (titleText.length < MAX_TITLE_BUFFER) {
					const normalized = text.replace(/[ \t\r\n\f]+/g, ' ')
					if (titleText || normalized !== ' ') {
						titleText += normalized.slice(0, MAX_TITLE_BUFFER - titleText.length)
					}
				}
			},
			onclosetag(name) {
				if (done) return
				if (name === 'template' && templateDepth > 0) {
					templateDepth -= 1
					return
				}
				if (templateDepth > 0) return

				if (name === 'title' && inTitle) {
					inTitle = false
					hasTitle = true
					return
				}
				if (name === 'head') {
					done = true
					parser.pause()
				}
			}
		},
		{
			decodeEntities: true,
			lowerCaseTags: true,
			lowerCaseAttributeNames: true
		}
	)

	return {
		/**
		 * Feed a Buffer or string chunk. Returns false once </head> or <body> is reached.
		 * @param {Buffer | string} chunk
		 * @returns {boolean}
		 */
		write(chunk) {
			if (done) return false
			const str = typeof chunk === 'string' ? chunk : decoder.write(chunk)
			if (str) parser.write(str)
			return !done
		},
		/**
		 * Finalize parsing and fall back to HTTP Link header if no HTML manifest link was found.
		 * @param {string | string[] | undefined} [linkHeader]
		 */
		finish(linkHeader) {
			if (!done) {
				const tail = decoder.end()
				if (tail) parser.write(tail)
				parser.end()
			}
			if (!manifestUrl) {
				manifestUrl = parseLinkHeaderManifest(linkHeader, pageUrl)
			}
			const title =
				titleText
					.replace(/[ \t\r\n\f]+/g, ' ')
					.trim()
					.slice(0, 120) || null
			return {
				manifestUrl,
				appleTouchIcon,
				themeColor,
				title,
				description
			}
		}
	}
}

/**
 * Extract manifest link, apple-touch-icon, theme-color, title, and description from HTML <head>.
 * @param {string} html
 * @param {string} pageUrl
 * @param {string | string[] | undefined} [linkHeader]
 */
export function extractHtmlMeta(html, pageUrl, linkHeader) {
	const headParser = createHtmlHeadParser(pageUrl)
	headParser.write(html)
	return headParser.finish(linkHeader)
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

	const effectiveDisplay = displayOverride.find((mode) => SUPPORTED_DISPLAY_MODES.has(mode)) || display
	const preferRelatedApplications = obj.prefer_related_applications === true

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
			preferRelatedApplications,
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
			installable: isHttps && hasName && hasInstallableDisplay && hasIcon192 && hasIcon512 && !preferRelatedApplications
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
 *   meta?: { title: string | null, description: string | null, themeColor: string | null, appleTouchIcon: string | null }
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
			/** @type {ReturnType<typeof createHtmlHeadParser> | null} */
			let headParser = null

			const htmlRes = await safeFetch(`${protocol}//${domain}/`, {
				maxBytes: HTML_MAX_BYTES,
				timeoutMs: Math.max(1, deadline - Date.now()),
				accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
				lookup: options.lookup,
				agent: options.agent,
				onChunk: (chunk, { finalUrl }) => {
					if (!headParser) headParser = createHtmlHeadParser(finalUrl)
					return headParser.write(chunk)
				}
			})

			if (htmlRes.status < 200 || htmlRes.status >= 400) {
				return buildFallbackRecord(domain, 'http_error', fetchedAt, { pageUrl: htmlRes.finalUrl })
			}

			if (!headParser) headParser = createHtmlHeadParser(htmlRes.finalUrl)
			const htmlMeta = headParser.finish(htmlRes.headers.link)
			const meta = {
				title: htmlMeta.title,
				description: htmlMeta.description,
				themeColor: htmlMeta.themeColor,
				appleTouchIcon: htmlMeta.appleTouchIcon
			}

			if (!htmlMeta.manifestUrl) {
				return buildFallbackRecord(domain, 'no_manifest', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					meta
				})
			}

			const remainingForManifest = deadline - Date.now()
			if (remainingForManifest <= 0) {
				return buildFallbackRecord(domain, 'timeout', fetchedAt, {
					pageUrl: htmlRes.finalUrl,
					manifestUrl: htmlMeta.manifestUrl,
					meta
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
