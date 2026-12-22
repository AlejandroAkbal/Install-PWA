import { StringDecoder } from 'node:string_decoder'
import { Tokenizer } from 'htmlparser2'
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
const MIN_INSTALLABLE_ICON_PX = 144
const MIN_SCREENSHOT_EDGE = 320
const MAX_SCREENSHOT_EDGE = 3840
const MAX_SCREENSHOT_ASPECT_RATIO = 2.3
const MAX_TAG_OR_ATTR_NAME = 32
const MAX_HREF_BUFFER = 4096
const MAX_ATTR_BUFFER = 512
const MAX_TITLE_BUFFER = 512
const MAX_CANDIDATE_LINKS = 32

const HEAD_ALLOWED_TAGS = new Set([
	'html',
	'head',
	'base',
	'basefont',
	'bgsound',
	'link',
	'meta',
	'title',
	'style',
	'script',
	'noscript',
	'noframes',
	'template'
])
/** @type {Record<string, Set<string>>} */
const CAPTURED_TAG_ATTRS = {
	base: new Set(['href']),
	link: new Set(['rel', 'href', 'sizes']),
	meta: new Set(['name', 'content'])
}
const DISPLAY_MODES = new Set(['fullscreen', 'standalone', 'minimal-ui', 'browser'])
const INSTALLABLE_DISPLAY_MODES = new Set([
	'fullscreen',
	'standalone',
	'minimal-ui',
	'window-controls-overlay',
	'tabbed'
])
const SUPPORTED_DISPLAY_MODES = new Set([...DISPLAY_MODES, ...INSTALLABLE_DISPLAY_MODES])
const INSTALLABLE_ICON_MIME_TYPES = new Set(['image/png', 'image/svg+xml', 'image/webp'])
const INSTALLABLE_ICON_EXT_MIME = new Map([
	['.png', 'image/png'],
	['.svg', 'image/svg+xml'],
	['.svgz', 'image/svg+xml'],
	['.webp', 'image/webp']
])
/** @type {Record<string, string>} */
const ERROR_REASON_MAP = {
	BLOCKED_IP: 'blocked',
	DISALLOWED_HOST: 'blocked',
	DISALLOWED_PROTOCOL: 'blocked',
	DISALLOWED_PORT: 'blocked',
	TIMEOUT: 'timeout',
	RESPONSE_TOO_LARGE: 'response_too_large',
	TOO_MANY_REDIRECTS: 'too_many_redirects',
	REDIRECT_LOOP: 'too_many_redirects',
	DNS_LOOKUP_FAILED: 'dns_error'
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
		return resolved.protocol === 'http:' || resolved.protocol === 'https:' ? resolved.href : null
	} catch {
		return null
	}
}

/**
 * Parse WxH and "any" tokens from an icon/screenshot sizes attribute.
 * @param {string | undefined} sizes
 * @returns {{ maxEdge: number, maxSquareEdge: number, any: boolean, dimensions: Array<{ width: number, height: number }> }}
 */
function parseIconSizes(sizes) {
	if (typeof sizes !== 'string' || !sizes.trim()) {
		return { maxEdge: 0, maxSquareEdge: 0, any: false, dimensions: [] }
	}
	let maxEdge = 0
	let maxSquareEdge = 0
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
		if (width === height && width > maxSquareEdge) maxSquareEdge = width
	}
	return { maxEdge, maxSquareEdge, any, dimensions }
}

/**
 * Parse RFC 8288 HTTP Link headers for rel="manifest", preserving commas inside <...> and "...".
 * @param {string | string[] | undefined} headerValue
 * @param {string} baseUrl
 * @returns {string | null}
 */
function parseLinkHeaderManifest(headerValue, baseUrl) {
	if (!headerValue) return null
	for (const header of Array.isArray(headerValue) ? headerValue : [headerValue]) {
		if (typeof header !== 'string') continue
		let i = 0
		const len = header.length
		const skipWs = () => {
			while (i < len && (header[i] === ' ' || header[i] === '\t')) i++
		}

		while (i < len) {
			while (i < len && (header[i] === ' ' || header[i] === '\t' || header[i] === ',')) i++
			if (i >= len) break
			if (header[i] !== '<') {
				let inQuotes = false
				while (i < len) {
					const ch = header[i++]
					if (inQuotes) {
						if (ch === '\\' && i < len) i++
						else if (ch === '"') inQuotes = false
					} else if (ch === '"') inQuotes = true
					else if (ch === ',') break
				}
				continue
			}

			const uriEnd = header.indexOf('>', ++i)
			if (uriEnd === -1) break
			const targetUri = header.slice(i, uriEnd).trim()
			i = uriEnd + 1

			/** @type {string | null} */
			let relValue = null
			while (i < len) {
				skipWs()
				if (i >= len) break
				if (header[i] === ',') {
					i++
					break
				}
				if (header[i++] !== ';') continue
				skipWs()
				const nameStart = i
				while (i < len && !'=,; \t'.includes(header[i])) i++
				const paramName = header.slice(nameStart, i).toLowerCase()
				skipWs()
				let paramVal = ''
				if (i < len && header[i] === '=') {
					i++
					skipWs()
					if (i < len && header[i] === '"') {
						i++
						while (i < len) {
							if (header[i] === '\\' && i + 1 < len) {
								paramVal += header[i + 1]
								i += 2
							} else if (header[i] === '"') {
								i++
								break
							} else {
								paramVal += header[i++]
							}
						}
					} else {
						const valStart = i
						while (i < len && !';, \t'.includes(header[i])) i++
						paramVal = header.slice(valStart, i)
					}
				}
				if (paramName === 'rel' && relValue === null) relValue = paramVal
			}

			if (relValue && relValue.toLowerCase().split(/\s+/).includes('manifest')) {
				const resolved = resolveHttpUrl(targetUri, baseUrl)
				if (resolved) return resolved
			}
		}
	}
	return null
}

/**
 * Linear-time streaming HTML <head> parser backed directly by htmlparser2's Tokenizer
 * (no open-tag nesting stack). Stops on </head> or the first non-<head> tag, ignores
 * <template>/<noscript> subtrees, and resolves HTML links against the first <base href>.
 * @param {string} pageUrl
 */
function createHtmlHeadParser(pageUrl) {
	/** @type {string[]} */
	let chunks = []
	let chunkHead = 0
	let bufferOffset = 0

	/** @type {string[]} */
	const manifestHrefs = []
	/** @type {Array<{ href: string, sizes: string | undefined }>} */
	const appleIconCandidates = []
	let seenBaseHref = false
	let documentBaseUrl = pageUrl
	/** @type {string | null} */
	let themeColor = null
	/** @type {string | null} */
	let description = null

	let inTitle = false
	let hasTitle = false
	let titleText = ''
	let templateDepth = 0
	let inNoscript = false
	let done = false

	let currentTag = ''
	/** @type {Set<string> | null} */
	let wantedAttrs = null
	/** @type {Record<string, string> | null} */
	let currentAttrs = null
	let currentAttrName = ''
	let currentAttrVal = ''
	let capturingAttr = false
	const decoder = new StringDecoder('utf8')

	/** @param {number} absIndex */
	function discardBefore(absIndex) {
		while (chunkHead < chunks.length && absIndex - bufferOffset >= chunks[chunkHead].length) {
			bufferOffset += chunks[chunkHead].length
			chunks[chunkHead++] = ''
		}
		if (chunkHead >= 64 && chunkHead * 2 >= chunks.length) {
			chunks = chunks.slice(chunkHead)
			chunkHead = 0
		}
	}

	/** @param {number} start @param {number} end */
	function getSlice(start, end) {
		if (end <= start) return ''
		discardBefore(start)
		if (chunkHead >= chunks.length) return ''
		let idx = chunkHead
		let offset = bufferOffset
		let slice = chunks[idx].slice(start - offset, end - offset)
		while (end - offset > chunks[idx].length) {
			offset += chunks[idx++].length
			if (idx >= chunks.length) break
			slice += chunks[idx].slice(0, end - offset)
		}
		return slice
	}

	/** @param {number} start @param {number} end */
	function readShortLower(start, end) {
		const name = end - start <= MAX_TAG_OR_ATTR_NAME ? getSlice(start, end).toLowerCase() : ''
		discardBefore(end)
		return name
	}

	function resetTag() {
		currentTag = ''
		wantedAttrs = null
		currentAttrs = null
		currentAttrName = ''
		currentAttrVal = ''
		capturingAttr = false
	}

	/** @param {number} end */
	function finishOpenTag(end) {
		discardBefore(end)
		if (!done && currentAttrs) {
			if (currentTag === 'base') {
				if (!seenBaseHref && Object.hasOwn(currentAttrs, 'href')) {
					seenBaseHref = true
					const resolved = resolveHttpUrl(currentAttrs.href, pageUrl)
					if (resolved) documentBaseUrl = resolved
				}
			} else if (currentTag === 'link' && currentAttrs.href) {
				const rels = (currentAttrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean)
				if (rels.includes('manifest') && manifestHrefs.length < MAX_CANDIDATE_LINKS) {
					manifestHrefs.push(currentAttrs.href)
				}
				if (
					(rels.includes('apple-touch-icon') || rels.includes('apple-touch-icon-precomposed')) &&
					appleIconCandidates.length < MAX_CANDIDATE_LINKS
				) {
					appleIconCandidates.push({ href: currentAttrs.href, sizes: currentAttrs.sizes })
				}
			} else if (currentTag === 'meta') {
				const metaName = (currentAttrs.name || '').trim().toLowerCase()
				const content = (currentAttrs.content || '').trim()
				if (metaName === 'theme-color' && !themeColor && content) themeColor = content.slice(0, 64)
				else if (metaName === 'description' && !description && content) description = content.slice(0, 300)
			}
		}
		resetTag()
	}

	/** @param {number} _s @param {number} end */
	const drop = (_s, end) => discardBefore(end)

	const tokenizer = new Tokenizer(
		{ decodeEntities: true },
		{
			onopentagname(start, end) {
				if (done) return discardBefore(end)
				const name = readShortLower(start, end)
				resetTag()
				if (inNoscript) return
				if (templateDepth > 0) {
					if (name === 'template') templateDepth += 1
					return
				}
				if (name === 'template') {
					templateDepth += 1
					return
				}
				if (name === 'noscript') {
					inNoscript = true
					return
				}
				if (!HEAD_ALLOWED_TAGS.has(name)) {
					done = true
					tokenizer.pause()
					return
				}
				if (name === 'title' && !hasTitle) {
					inTitle = true
					return
				}
				const attrSet = CAPTURED_TAG_ATTRS[name]
				if (attrSet) {
					currentTag = name
					wantedAttrs = attrSet
					currentAttrs = {}
				}
			},
			onattribname(start, end) {
				if (done || !wantedAttrs || !currentAttrs) return discardBefore(end)
				const name = readShortLower(start, end)
				capturingAttr = wantedAttrs.has(name) && !Object.hasOwn(currentAttrs, name)
				currentAttrName = capturingAttr ? name : ''
				currentAttrVal = ''
			},
			onattribdata(start, end) {
				if (!done && capturingAttr) {
					const limit = currentAttrName === 'href' ? MAX_HREF_BUFFER : MAX_ATTR_BUFFER
					if (currentAttrVal.length < limit) {
						currentAttrVal += getSlice(start, Math.min(end, start + (limit - currentAttrVal.length)))
					}
				}
				discardBefore(end)
			},
			onattribentity(cp) {
				if (done || !capturingAttr) return
				const limit = currentAttrName === 'href' ? MAX_HREF_BUFFER : MAX_ATTR_BUFFER
				if (currentAttrVal.length < limit) currentAttrVal += String.fromCodePoint(cp)
			},
			onattribend(_quote, end) {
				discardBefore(end)
				if (done || !capturingAttr || !currentAttrs) return
				currentAttrs[currentAttrName] = currentAttrVal
				currentAttrName = ''
				currentAttrVal = ''
				capturingAttr = false
			},
			onopentagend: finishOpenTag,
			onselfclosingtag: finishOpenTag,
			ontext(start, end) {
				if (done || !inTitle || templateDepth > 0 || inNoscript || titleText.length >= MAX_TITLE_BUFFER) {
					return discardBefore(end)
				}
				const normalized = getSlice(start, end).replace(/[ \t\r\n\f]+/g, ' ')
				discardBefore(end)
				if (titleText || normalized !== ' ') {
					titleText += normalized.slice(0, MAX_TITLE_BUFFER - titleText.length)
				}
			},
			ontextentity(cp, end) {
				discardBefore(end)
				if (done || !inTitle || templateDepth > 0 || inNoscript || titleText.length >= MAX_TITLE_BUFFER) return
				if (cp === 32 || cp === 9 || cp === 10 || cp === 12 || cp === 13) {
					if (titleText && !titleText.endsWith(' ')) titleText += ' '
				} else {
					titleText += String.fromCodePoint(cp)
				}
			},
			onclosetag(start, end) {
				if (done) return discardBefore(end)
				const name = readShortLower(start, end)
				if (inNoscript) {
					if (name === 'noscript') inNoscript = false
					return
				}
				if (templateDepth > 0) {
					if (name === 'template') templateDepth -= 1
					return
				}
				if (name === 'title' && inTitle) {
					inTitle = false
					hasTitle = true
				} else if (name === 'head') {
					done = true
					tokenizer.pause()
				}
			},
			oncomment: drop,
			ondeclaration: drop,
			oncdata: drop,
			onprocessinginstruction: drop,
			onend() {}
		}
	)

	return {
		/** @param {Buffer | string} chunk */
		write(chunk) {
			if (done) return false
			const str = typeof chunk === 'string' ? chunk : decoder.write(chunk)
			if (str) {
				chunks.push(str)
				tokenizer.write(str)
			}
			return !done
		},
		/** @param {string | string[] | undefined} [linkHeader] */
		finish(linkHeader) {
			if (!done) {
				const tail = decoder.end()
				if (tail) {
					chunks.push(tail)
					tokenizer.write(tail)
				}
				tokenizer.end()
			}

			let manifestUrl = manifestHrefs.map((h) => resolveHttpUrl(h, documentBaseUrl)).find(Boolean) || null
			if (!manifestUrl) {
				// Per RFC 8288, HTTP Link headers resolve against the request URI, not HTML <base href>.
				manifestUrl = parseLinkHeaderManifest(linkHeader, pageUrl)
			}

			/** @type {string | null} */
			let appleTouchIcon = null
			let bestAppleIconEdge = -1
			for (const candidate of appleIconCandidates) {
				const iconUrl = resolveHttpUrl(candidate.href, documentBaseUrl)
				if (!iconUrl) continue
				const { maxEdge } = parseIconSizes(candidate.sizes)
				if (maxEdge > bestAppleIconEdge) {
					bestAppleIconEdge = maxEdge
					appleTouchIcon = iconUrl
				}
			}

			return {
				manifestUrl,
				appleTouchIcon,
				themeColor,
				title:
					titleText
						.replace(/[ \t\r\n\f]+/g, ' ')
						.trim()
						.slice(0, 120) || null,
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
 * Matches Chromium ManifestIconSelector::IsIconTypeSupported (limited_image_types_for_installable_icon=true).
 * @param {{ src: string, type: string | null }} icon
 * @returns {string | null}
 */
function getInstallableIconMimeType(icon) {
	if (icon.type) {
		const normalized = icon.type.trim().toLowerCase()
		return INSTALLABLE_ICON_MIME_TYPES.has(normalized) ? normalized : null
	}
	try {
		const pathname = new URL(icon.src).pathname
		const filename = pathname.slice(pathname.lastIndexOf('/') + 1)
		const dotIdx = filename.lastIndexOf('.')
		return dotIdx > 0 ? INSTALLABLE_ICON_EXT_MIME.get(filename.slice(dotIdx).toLowerCase()) || null : null
	} catch {
		return null
	}
}

/**
 * Matches Chromium DoesManifestContainRequiredIcon / ManifestIconSelector:
 * purpose includes "any", supported MIME type (PNG/SVG/WebP), and size "any" or square >= minSize.
 * @param {{ src: string, type: string | null, purpose: string[], maxSquareEdge: number, any: boolean }} icon
 * @param {number} minSize
 */
function isInstallableIcon(icon, minSize) {
	return (
		icon.purpose.includes('any') &&
		Boolean(getInstallableIconMimeType(icon)) &&
		(icon.any || icon.maxSquareEdge >= minSize)
	)
}

/** @param {number} width @param {number} height */
function isValidScreenshotDimension(width, height) {
	const minEdge = Math.min(width, height)
	const maxEdge = Math.max(width, height)
	return (
		minEdge >= MIN_SCREENSHOT_EDGE && maxEdge <= MAX_SCREENSHOT_EDGE && maxEdge / minEdge <= MAX_SCREENSHOT_ASPECT_RATIO
	)
}

/** @param {Array<{ src: string, maxEdge: number, any: boolean, purpose: string[] }>} icons */
function pickBestHttpsIcon(icons) {
	/** @type {string | null} */
	let bestSrc = null
	let bestScore = -1
	for (const icon of icons) {
		if (!icon.src.startsWith('https://')) continue
		if (!icon.purpose.includes('any') && !icon.purpose.includes('maskable')) continue
		if (!icon.any && icon.maxEdge < 128) continue
		const score = (icon.any ? 1024 : Math.min(icon.maxEdge, 1024)) + (icon.purpose.includes('any') ? 100 : 0)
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
	/** @type {unknown} */
	let data
	try {
		data = JSON.parse(rawText.replace(/^\uFEFF/, ''))
	} catch {
		return null
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) return null

	const obj = /** @type {Record<string, unknown>} */ (data)
	const pageOrigin = new URL(pageUrl).origin
	const isHttps = pageUrl.startsWith('https://')

	const readString = (/** @type {string} */ key, maxLen = 200) => {
		const value = obj[key]
		if (typeof value !== 'string') return null
		const trimmed = value.trim()
		return trimmed ? trimmed.slice(0, maxLen) : null
	}
	const readSingleLine = (/** @type {string} */ key, maxLen = 200) => {
		const raw = readString(key, maxLen)
		return raw ? raw.replace(/[\r\n\t]+/g, '') || null : null
	}

	const name = readSingleLine('name', 120)
	const shortName = readSingleLine('short_name', 60)
	const description = readString('description', 300) || htmlMeta.description
	const themeColor = readString('theme_color', 64) || htmlMeta.themeColor
	const backgroundColor = readString('background_color', 64)

	const rawStartUrl = readString('start_url', 512)
	const resolvedStart = rawStartUrl ? resolveHttpUrl(rawStartUrl, manifestUrl) : null
	const hasValidStartUrl = Boolean(resolvedStart && new URL(resolvedStart).origin === pageOrigin)
	const startUrl = hasValidStartUrl && resolvedStart ? resolvedStart : pageUrl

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
	const candidateId = rawId ? resolveHttpUrl(rawId, `${pageOrigin}/`) : null
	const resolvedId = candidateId && new URL(candidateId).origin === pageOrigin ? candidateId.replace(/#.*$/, '') : null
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

	/** @type {Array<{ src: string, sizes: string | null, type: string | null, purpose: string[], maxEdge: number, maxSquareEdge: number, any: boolean }>} */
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
			/** @type {string[]} */
			let purpose
			if (typeof iconObj.purpose !== 'string' || !iconObj.purpose.trim()) {
				purpose = ['any']
			} else {
				purpose = iconObj.purpose
					.toLowerCase()
					.split(/\s+/)
					.filter((p) => p === 'any' || p === 'maskable' || p === 'monochrome')
				if (purpose.length === 0) continue
			}
			const parsedSize = parseIconSizes(sizes || undefined)
			icons.push({
				src,
				sizes,
				type,
				purpose,
				maxEdge: parsedSize.maxEdge,
				maxSquareEdge: parsedSize.maxSquareEdge,
				any: parsedSize.any
			})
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
				for (const dim of parseIconSizes(sizes).dimensions) {
					if (!isValidScreenshotDimension(dim.width, dim.height)) continue
					if (formFactor === 'narrow' ? dim.height >= dim.width : !formFactor && dim.height > dim.width) {
						hasNarrowScreenshot = true
					}
					if (formFactor === 'wide' ? dim.width >= dim.height : !formFactor && dim.width > dim.height) {
						hasWideScreenshot = true
					}
				}
			}
			screenshots.push({ src, sizes, type, formFactor, label })
		}
	}

	const hasName = Boolean(name || shortName)
	const hasInstallableDisplay = INSTALLABLE_DISPLAY_MODES.has(effectiveDisplay)
	const hasInstallableIcon = icons.some((icon) => isInstallableIcon(icon, MIN_INSTALLABLE_ICON_PX))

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
			hasValidStartUrl,
			hasExplicitId: explicitId,
			hasInstallableDisplay,
			hasInstallableIcon,
			hasMaskableIcon: icons.some((icon) => icon.purpose.includes('maskable')),
			hasAppleTouchIcon: Boolean(htmlMeta.appleTouchIcon),
			hasNarrowScreenshot,
			hasWideScreenshot,
			hasRichInstallScreenshots: hasNarrowScreenshot || hasWideScreenshot,
			installable:
				isHttps &&
				hasName &&
				hasValidStartUrl &&
				hasInstallableDisplay &&
				hasInstallableIcon &&
				!preferRelatedApplications
		},
		recommendations: {
			hasIcon192: icons.some((icon) => isInstallableIcon(icon, 192)),
			hasIcon512: icons.some((icon) => isInstallableIcon(icon, 512))
		}
	}
}

/** @param {unknown} err */
function mapErrorReason(err) {
	return err instanceof SsrfError ? ERROR_REASON_MAP[err.code] || 'upstream_error' : 'upstream_error'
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
			https: Boolean(pageUrl && pageUrl.startsWith('https://')),
			hasManifest: false,
			hasName: false,
			hasValidStartUrl: false,
			hasExplicitId: false,
			hasInstallableDisplay: false,
			hasInstallableIcon: false,
			hasMaskableIcon: false,
			hasAppleTouchIcon: Boolean(meta.appleTouchIcon),
			hasNarrowScreenshot: false,
			hasWideScreenshot: false,
			hasRichInstallScreenshots: false,
			installable: false
		},
		recommendations: { hasIcon192: false, hasIcon512: false }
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
		cache.delete(key)
		cache.set(key, entry)
		return entry.value
	}

	/** @param {string} key @param {any} value @param {number} ttlMs */
	function setCached(key, value, ttlMs) {
		if (maxEntries <= 0) return
		cache.delete(key)
		cache.set(key, { value, expiresAt: now() + ttlMs })
		while (cache.size > maxEntries) cache.delete(/** @type {string} */ (cache.keys().next().value))
	}

	/** @param {string} domain */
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
				return buildFallbackRecord(domain, 'no_manifest', fetchedAt, { pageUrl: htmlRes.finalUrl, meta })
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
				checks: parsed.checks,
				recommendations: parsed.recommendations
			}
		} catch (err) {
			return buildFallbackRecord(domain, mapErrorReason(err), fetchedAt)
		}
	}

	/** @param {string} rawDomain */
	async function inspect(rawDomain) {
		const domain = normalizeDomain(rawDomain)
		if (!domain) throw new SsrfError('DISALLOWED_HOST', 'Invalid domain')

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

		lastFetchAt.delete(domain)
		lastFetchAt.set(domain, currentTime)
		const maxTracked = Math.max(maxEntries * 2, 100)
		while (lastFetchAt.size > maxTracked) lastFetchAt.delete(/** @type {string} */ (lastFetchAt.keys().next().value))

		const promise = fetchAndInspect(domain)
			.then((record) => {
				setCached(domain, record, record.status === 'ok' ? hitTtlMs : MISS_TTL_MS)
				return record
			})
			.finally(() => inFlight.delete(domain))

		inFlight.set(domain, promise)
		return promise
	}

	return { inspect, getCacheSize: () => cache.size }
}

const defaultInspector = createManifestInspector()

/** @param {string} rawDomain */
export function inspectDomain(rawDomain) {
	return defaultInspector.inspect(rawDomain)
}
