import { MIMEType } from 'node:util'
import { Tokenizer } from 'htmlparser2'
import { normalizeInspectTarget } from '../domain.js'
import { createRateLimiter } from './inspect-limit.js'
import { BOT_USER_AGENT, DEFAULT_TIMEOUT_MS, MOBILE_USER_AGENT, safeFetch, SsrfError } from './ssrf.js'

export const HTML_MAX_BYTES = 1536 * 1024
const MANIFEST_MAX_BYTES = 128 * 1024
const DEFAULT_MAX_ENTRIES = 1000
const DEFAULT_HIT_TTL_MS = 6 * 60 * 60 * 1000
const DEFAULT_NOT_INSTALLABLE_TTL_MS = 60 * 1000
const MISS_TTL_MS = 5 * 60 * 1000
const DEFAULT_DOMAIN_COOLDOWN_MS = 5 * 1000
const DEFAULT_DOMAIN_MAX_BURST = 3
const DEFAULT_MAX_CONCURRENT_FETCHES = 10
const NOT_INSTALLABLE_FALLBACK_REASONS = new Set(['no_manifest', 'invalid_manifest'])
const CACHEABLE_FALLBACK_REASONS = new Set(['blocked', 'response_too_large', 'too_many_redirects'])

const MAX_ICONS = 32
const MAX_SCREENSHOTS = 16
const MAX_DISPLAY_OVERRIDE = 8
const MAX_RELATED_APPS = 16
const MIN_INSTALLABLE_ICON_PX = 144
const MIN_SCREENSHOT_EDGE = 320
const MAX_SCREENSHOT_EDGE = 3840
const MAX_SCREENSHOT_ASPECT_RATIO = 2.3
const MAX_TAG_OR_ATTR_NAME = 32
const MAX_HREF_BUFFER = 4096
const MAX_ATTR_BUFFER = 512
const MAX_TITLE_BUFFER = 512
const MAX_HEAD_TAGS = 1500
const MAX_TAGS_AFTER_MANIFEST = 256
const MAX_BODY_CHALLENGE_CHARS = 16384
const MAX_BODY_CHALLENGE_TAG_TAIL = 2048
const MAX_BODY_CHALLENGE_TAGS = 256
const PRESCAN_MAX_BYTES = 1024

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
const HEAD_TEXT_CONTAINERS = new Set(['title', 'style', 'script', 'noframes'])
/** @type {Record<string, Set<string>>} */
const CAPTURED_TAG_ATTRS = {
	base: new Set(['href']),
	link: new Set(['rel', 'href', 'sizes']),
	meta: new Set(['name', 'content', 'media'])
}
const CHALLENGE_INPUT_ATTRS = new Set(['type', 'name'])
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
	DNS_LOOKUP_FAILED: 'dns_error',
	TOO_MANY_PENDING_LOOKUPS: 'busy'
}
const UNKNOWN_CHECKS = Object.freeze({
	https: null,
	hasManifest: null,
	hasName: null,
	hasValidStartUrl: null,
	hasExplicitId: null,
	hasInstallableDisplay: null,
	hasInstallableIcon: null,
	hasMaskableIcon: null,
	hasAppleTouchIcon: null,
	hasNarrowScreenshot: null,
	hasWideScreenshot: null,
	hasRichInstallScreenshots: null,
	prefersRelatedAndroidApp: null,
	prefersRelatedDesktopApp: null,
	installable: null
})

/** @param {string | undefined} raw @param {string} baseUrl @param {boolean} [allowEmpty] @returns {string | null} */
function resolveHttpUrl(raw, baseUrl, allowEmpty = false) {
	if (typeof raw !== 'string') return null
	const trimmed = raw.trim()
	if (!trimmed && !allowEmpty) return null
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
 */
function parseIconSizes(sizes) {
	if (typeof sizes !== 'string' || !sizes.trim()) {
		return {
			maxEdge: 0,
			maxSquareEdge: 0,
			any: false,
			dimensions: /** @type {Array<{ width: number, height: number }>} */ ([])
		}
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
		while (i < header.length) {
			let inQuotes = false
			let inAngles = false
			const start = i
			while (i < header.length) {
				const ch = header[i++]
				if (inQuotes) {
					if (ch === '\\' && i < header.length) i++
					else if (ch === '"') inQuotes = false
				} else if (inAngles) {
					if (ch === '>') inAngles = false
				} else if (ch === '"') inQuotes = true
				else if (ch === '<') inAngles = true
				else if (ch === ',') break
			}
			const entry = header.slice(start, header[i - 1] === ',' ? i - 1 : i).trim()
			const uriMatch = /^<([^>]+)>/.exec(entry)
			if (!uriMatch) continue
			let rel = null
			for (const [, name, quoted, bare] of entry
				.slice(uriMatch[0].length)
				.matchAll(/;\s*([^\s=;,]+)(?:\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^\s;,]*)))?/g)) {
				if (name.toLowerCase() === 'rel' && rel === null) {
					rel = quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : bare || ''
				}
			}
			if (rel && rel.toLowerCase().split(/\s+/).includes('manifest')) {
				const resolved = resolveHttpUrl(uriMatch[1], baseUrl)
				if (resolved) return resolved
			}
		}
	}
	return null
}

/**
 * Evaluate a CSS media query list for a default light-mode screen browser.
 * @param {string | undefined} media
 * @returns {boolean}
 */
function matchesLightScreenMedia(media) {
	if (typeof media !== 'string' || !media.trim()) return true
	for (const rawQuery of media.split(',')) {
		const q = rawQuery.trim().toLowerCase().replace(/\s+/g, ' ')
		if (!q) return true
		const queryNegated = q.startsWith('not ')
		const rest = q.replace(/^(?:not|only)\s+/, '')

		let matched = true
		const typeMatch = /^([a-z][a-z0-9-]*)(?:\s|$)/.exec(rest)
		if (typeMatch && typeMatch[1] !== 'and' && typeMatch[1] !== 'all' && typeMatch[1] !== 'screen') {
			matched = false
		}

		if (matched) {
			const schemeRe = /(not\s+)?\(\s*prefers-color-scheme\s*:\s*([a-z-]+)\s*\)/g
			let m
			while ((m = schemeRe.exec(rest)) !== null) {
				const isLight = m[2] === 'light'
				if (m[1] ? isLight : !isLight) {
					matched = false
					break
				}
			}
		}

		if (queryNegated ? !matched : matched) return true
	}
	return false
}

/**
 * Extract the charset parameter from a Content-Type header value using WHATWG MIMEType.
 * @param {string | string[] | undefined} headerValue
 * @returns {string | null}
 */
function parseContentTypeCharset(headerValue) {
	const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue
	if (typeof raw !== 'string') return null
	try {
		const charset = new MIMEType(raw).params.get('charset')
		return charset ? charset.replace(/^'(.*)'$/, '$1').trim() || null : null
	} catch {
		return null
	}
}

/** @param {number} code */
function isAsciiWhitespace(code) {
	return code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d || code === 0x20
}

/**
 * Resolve a WHATWG encoding label to a canonical TextDecoder name, or null if unsupported.
 * Per WHATWG HTML prescan rules, meta-declared UTF-16 maps to UTF-8 and x-user-defined to windows-1252.
 * @param {string | null | undefined} label
 * @param {boolean} [fromMeta]
 * @returns {string | null}
 */
function resolveEncodingLabel(label, fromMeta = false) {
	if (!label) return null
	const trimmed = label.trim()
	if (!trimmed) return null
	if (fromMeta && trimmed.toLowerCase() === 'x-user-defined') return 'windows-1252'
	try {
		const canonical = new TextDecoder(trimmed).encoding
		if (fromMeta && (canonical === 'utf-16le' || canonical === 'utf-16be')) return 'utf-8'
		return canonical
	} catch {
		return null
	}
}

/**
 * Create a streaming WHATWG TextDecoder for an encoding label, falling back to UTF-8.
 * @param {string | null | undefined} label
 * @returns {TextDecoder}
 */
function createHtmlDecoder(label) {
	return new TextDecoder(resolveEncodingLabel(label) || 'utf-8')
}

/**
 * Extract a charset label from a <meta http-equiv="content-type" content="..."> value
 * per WHATWG HTML "algorithm for extracting a character encoding from a meta element".
 * Linear-time scan with no backtracking regular expressions.
 * @param {string} value
 * @returns {string | null}
 */
function extractMetaContentCharset(value) {
	const lower = value.toLowerCase()
	let pos = 0
	while (pos < lower.length) {
		const idx = lower.indexOf('charset', pos)
		if (idx === -1) return null
		pos = idx + 7
		while (pos < lower.length && isAsciiWhitespace(lower.charCodeAt(pos))) pos++
		if (pos >= lower.length) return null
		if (lower.charCodeAt(pos) !== 0x3d) continue
		pos++
		while (pos < lower.length && isAsciiWhitespace(lower.charCodeAt(pos))) pos++
		if (pos >= lower.length) return null

		const ch = lower.charCodeAt(pos)
		if (ch === 0x22 || ch === 0x27) {
			const end = lower.indexOf(ch === 0x22 ? '"' : "'", pos + 1)
			return end === -1 ? null : value.slice(pos + 1, end)
		}
		let end = pos
		while (end < lower.length && !isAsciiWhitespace(lower.charCodeAt(end)) && lower.charCodeAt(end) !== 0x3b) end++
		return value.slice(pos, end)
	}
	return null
}

/**
 * Prescan up to the first 1024 bytes for <meta charset> or <meta http-equiv="Content-Type">
 * per WHATWG HTML "prescan a byte stream to determine its encoding".
 * Also stops once </head> or a non-<head> start tag (e.g. <body>) arrives so short
 * streaming responses without an explicit charset can decide their encoding immediately.
 * @param {Uint8Array} bytes
 * @returns {{ charset: string | null, headEnded: boolean }}
 */
function prescanMetaCharset(bytes) {
	const limit = Math.min(bytes.length, PRESCAN_MAX_BYTES)
	if (limit === 0) return { charset: null, headEnded: false }
	const sample = Buffer.from(bytes.buffer, bytes.byteOffset, limit).toString('latin1')

	/** @type {string | null} */
	let detected = null
	let headEnded = false
	let templateDepth = 0
	let inNoscript = false
	/** @type {string | null} */
	let textContainer = null
	let inMeta = false
	/** @type {Set<string> | null} */
	let seenAttrs = null
	let gotPragma = false
	/** @type {boolean | null} */
	let needPragma = null
	/** @type {string | null} */
	let tagCharset = null
	let attrName = ''
	let attrVal = ''

	const resetMeta = () => {
		inMeta = false
		seenAttrs = null
		gotPragma = false
		needPragma = null
		tagCharset = null
		attrName = ''
		attrVal = ''
	}

	const finishMetaTag = () => {
		if (inMeta && !detected && !headEnded && needPragma !== null && (!needPragma || gotPragma) && tagCharset) {
			detected = tagCharset
			tokenizer.pause()
		}
		resetMeta()
	}

	const noop = () => {}
	const tokenizer = new Tokenizer(
		{ decodeEntities: false },
		{
			onopentagname(start, end) {
				if (detected || headEnded) return
				resetMeta()
				const name = end - start <= MAX_TAG_OR_ATTR_NAME ? sample.slice(start, end).toLowerCase() : ''
				if (inNoscript) return
				if (templateDepth > 0 || name === 'template') {
					if (name === 'template') templateDepth += 1
					return
				}
				if (name === 'noscript') {
					inNoscript = true
					return
				}
				if (!HEAD_ALLOWED_TAGS.has(name)) {
					headEnded = true
					tokenizer.pause()
					return
				}
				if (HEAD_TEXT_CONTAINERS.has(name)) {
					textContainer = name
					return
				}
				if (name === 'meta') {
					inMeta = true
					seenAttrs = new Set()
				}
			},
			onattribname(start, end) {
				if (!inMeta || !seenAttrs) return
				const name = end - start <= 10 ? sample.slice(start, end).toLowerCase() : ''
				attrName = name === 'http-equiv' || name === 'content' || name === 'charset' ? name : ''
				attrVal = ''
			},
			onattribdata(start, end) {
				if (inMeta && attrName) attrVal += sample.slice(start, end)
			},
			onattribend() {
				if (!inMeta || !seenAttrs || !attrName || seenAttrs.has(attrName)) {
					attrName = ''
					attrVal = ''
					return
				}
				seenAttrs.add(attrName)
				if (attrName === 'http-equiv') {
					if (attrVal.trim().toLowerCase() === 'content-type') gotPragma = true
				} else if (attrName === 'content') {
					if (!tagCharset) {
						const extracted = resolveEncodingLabel(extractMetaContentCharset(attrVal), true)
						if (extracted) {
							tagCharset = extracted
							needPragma = true
						}
					}
				} else if (attrName === 'charset') {
					tagCharset = resolveEncodingLabel(attrVal, true)
					needPragma = false
				}
				attrName = ''
				attrVal = ''
			},
			onattribentity: noop,
			onopentagend: finishMetaTag,
			onselfclosingtag: finishMetaTag,
			ontext: noop,
			ontextentity: noop,
			onclosetag(start, end) {
				if (detected || headEnded) return
				const name = end - start <= MAX_TAG_OR_ATTR_NAME ? sample.slice(start, end).toLowerCase() : ''
				if (inNoscript) {
					if (name === 'noscript') inNoscript = false
					return
				}
				if (templateDepth > 0) {
					if (name === 'template') templateDepth -= 1
					return
				}
				if (textContainer !== null) {
					if (name === textContainer) textContainer = null
					return
				}
				if (name === 'head') {
					headEnded = true
					tokenizer.pause()
				}
			},
			oncomment: noop,
			ondeclaration: noop,
			oncdata: noop,
			onprocessinginstruction: noop,
			onend: noop
		}
	)

	tokenizer.write(sample)
	if (!detected && !headEnded) tokenizer.end()
	return { charset: detected, headEnded }
}

/**
 * Detect a UTF-8 or UTF-16 BOM prefix, or return 'more' when the buffer may still complete one.
 * @param {Uint8Array} bytes
 * @returns {'utf-8' | 'utf-16le' | 'utf-16be' | 'more' | null}
 */
function sniffBom(bytes) {
	if (bytes.length === 0) return 'more'
	const b0 = bytes[0]
	if (b0 === 0xef) {
		if (bytes.length === 1) return 'more'
		if (bytes[1] !== 0xbb) return null
		if (bytes.length === 2) return 'more'
		return bytes[2] === 0xbf ? 'utf-8' : null
	}
	if (b0 === 0xff) {
		if (bytes.length === 1) return 'more'
		return bytes[1] === 0xfe ? 'utf-16le' : null
	}
	if (b0 === 0xfe) {
		if (bytes.length === 1) return 'more'
		return bytes[1] === 0xff ? 'utf-16be' : null
	}
	return null
}

/**
 * Linear-time streaming HTML <head> parser backed directly by htmlparser2's Tokenizer.
 * Stops on </head>, non-<head> tags, direct text in <head>, or bounded tag limits once a
 * valid manifest link is found; ignores <template>/<noscript> subtrees; respects media on
 * theme-color; and resolves HTML links against the first <base href>.
 * @param {string} pageUrl
 * @param {string | string[] | undefined} [contentType]
 */
export function createHtmlHeadParser(pageUrl, contentType) {
	/** @type {string[]} */
	let chunks = []
	let chunkHead = 0
	let bufferOffset = 0
	let sawFirstNonEmpty = false

	/** @type {string | null} */
	let manifestHref = null
	/** @type {Map<string, number>} */
	const appleIconEdges = new Map()
	let seenBaseHref = false
	let documentBaseUrl = pageUrl
	/** @type {string | null} */
	let themeColor = null
	/** @type {string | null} */
	let description = null

	/** @type {string | null} */
	let textContainer = null
	let hasTitle = false
	let titleText = ''
	let templateDepth = 0
	let inNoscript = false
	let headTagCount = 0
	let tagsAfterManifest = 0
	let inBodyChallengeScan = false
	let totalDecodedChars = 0
	let bodyScanStart = -1
	let bodyScanTags = 0
	let inBodyForm = false
	let isBotChallenge = false
	let done = false

	let currentTag = ''
	/** @type {Set<string> | null} */
	let wantedAttrs = null
	/** @type {Record<string, string> | null} */
	let currentAttrs = null
	let currentAttrName = ''
	let currentAttrVal = ''
	let capturingAttr = false
	const headerEncoding = resolveEncodingLabel(parseContentTypeCharset(contentType))
	/** @type {TextDecoder | null} */
	let decoder = null
	/** @type {Buffer} */
	let pendingBytes = Buffer.alloc(0)

	function stopParsing() {
		done = true
		tokenizer.pause()
	}

	/** @param {number} absIndex */
	function endHeadOrScanBody(absIndex) {
		resetTag()
		textContainer = null
		if (manifestHref) {
			stopParsing()
			return
		}
		inBodyChallengeScan = true
		bodyScanStart = absIndex
	}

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
		if (!done && !inBodyChallengeScan && currentAttrs) {
			if (currentTag === 'base') {
				if (!seenBaseHref && Object.hasOwn(currentAttrs, 'href')) {
					seenBaseHref = true
					const resolved = resolveHttpUrl(currentAttrs.href, pageUrl)
					if (resolved) documentBaseUrl = resolved
				}
			} else if (currentTag === 'link' && currentAttrs.href) {
				const rels = (currentAttrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean)
				if (!manifestHref && rels.includes('manifest') && resolveHttpUrl(currentAttrs.href, documentBaseUrl)) {
					manifestHref = currentAttrs.href
				}
				if (rels.includes('apple-touch-icon') || rels.includes('apple-touch-icon-precomposed')) {
					const edge = parseIconSizes(currentAttrs.sizes).maxEdge
					const prev = appleIconEdges.get(currentAttrs.href)
					if (prev === undefined || edge > prev) appleIconEdges.set(currentAttrs.href, edge)
				}
			} else if (currentTag === 'meta') {
				const metaName = (currentAttrs.name || '').trim().toLowerCase()
				const content = (currentAttrs.content || '').trim()
				if (metaName === 'theme-color' && !themeColor && content && matchesLightScreenMedia(currentAttrs.media)) {
					themeColor = content.slice(0, 64)
				} else if (metaName === 'description' && !description && content) {
					description = content.slice(0, 300)
				}
			}
		}
		if (!done && inBodyChallengeScan && bodyScanStart >= 0 && end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) {
			stopParsing()
		}
		resetTag()
	}

	/** @param {number} _s @param {number} end */
	const drop = (_s, end) => {
		discardBefore(end)
		if (!done && inBodyChallengeScan && bodyScanStart >= 0 && end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) {
			stopParsing()
		}
	}

	const tokenizer = new Tokenizer(
		{ decodeEntities: true },
		{
			onopentagname(start, end) {
				if (done) return discardBefore(end)
				if (inBodyChallengeScan) {
					if (bodyScanStart >= 0 && start - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) {
						discardBefore(end)
						stopParsing()
						return
					}
					bodyScanTags += 1
					if (bodyScanTags > MAX_BODY_CHALLENGE_TAGS) {
						discardBefore(end)
						stopParsing()
						return
					}
					const name = readShortLower(start, end)
					resetTag()
					if (inNoscript) return
					if (templateDepth > 0 || name === 'template') {
						if (name === 'template') templateDepth += 1
						return
					}
					if (name === 'noscript') {
						inNoscript = true
						return
					}
					if (name === 'form') {
						inBodyForm = true
					} else if (name === 'input' && inBodyForm) {
						currentTag = 'input'
						wantedAttrs = CHALLENGE_INPUT_ATTRS
						currentAttrs = {}
					}
					return
				}
				headTagCount += 1
				if (manifestHref) tagsAfterManifest += 1
				if (headTagCount > MAX_HEAD_TAGS || tagsAfterManifest > MAX_TAGS_AFTER_MANIFEST) {
					discardBefore(end)
					stopParsing()
					return
				}
				const name = readShortLower(start, end)
				resetTag()
				if (inNoscript) return
				if (templateDepth > 0 || name === 'template') {
					if (name === 'template') templateDepth += 1
					return
				}
				if (name === 'noscript') {
					inNoscript = true
					return
				}
				if (!HEAD_ALLOWED_TAGS.has(name)) {
					endHeadOrScanBody(start)
					if (inBodyChallengeScan && name === 'form') inBodyForm = true
					return
				}
				if (HEAD_TEXT_CONTAINERS.has(name)) {
					textContainer = name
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
				if (
					!done &&
					inBodyChallengeScan &&
					bodyScanStart >= 0 &&
					end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS + MAX_BODY_CHALLENGE_TAG_TAIL
				) {
					stopParsing()
				}
			},
			onattribentity(cp) {
				if (done || !capturingAttr) return
				const limit = currentAttrName === 'href' ? MAX_HREF_BUFFER : MAX_ATTR_BUFFER
				if (currentAttrVal.length < limit) currentAttrVal += String.fromCodePoint(cp)
			},
			onattribend(_quote, end) {
				discardBefore(end)
				if (done || !currentAttrs) return
				if (
					inBodyChallengeScan &&
					bodyScanStart >= 0 &&
					end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS + MAX_BODY_CHALLENGE_TAG_TAIL
				) {
					stopParsing()
					return
				}
				if (!capturingAttr) return
				currentAttrs[currentAttrName] = currentAttrVal
				currentAttrName = ''
				currentAttrVal = ''
				capturingAttr = false
				if (inBodyChallengeScan && currentTag === 'input') {
					const inputType = (currentAttrs.type || '').trim().toLowerCase()
					const inputName = (currentAttrs.name || '').trim().toLowerCase()
					// Verified on live HTTP 200 bot challenge pages (e.g. www.reddit.com):
					// <form hidden><input type="hidden" name="js_challenge" value="1"/>
					if (inputType === 'hidden' && inputName === 'js_challenge') {
						isBotChallenge = true
						stopParsing()
					}
				}
			},
			onopentagend: finishOpenTag,
			onselfclosingtag: finishOpenTag,
			ontext(start, end) {
				if (done) return discardBefore(end)
				if (inBodyChallengeScan) {
					discardBefore(end)
					if (bodyScanStart >= 0 && end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) stopParsing()
					return
				}
				if (templateDepth > 0 || inNoscript) return discardBefore(end)
				if (textContainer === 'title') {
					if (hasTitle || titleText.length >= MAX_TITLE_BUFFER) return discardBefore(end)
					const normalized = getSlice(start, end).replace(/[ \t\r\n\f]+/g, ' ')
					discardBefore(end)
					if (titleText || normalized !== ' ') titleText += normalized.slice(0, MAX_TITLE_BUFFER - titleText.length)
					return
				}
				if (textContainer !== null) return discardBefore(end)
				const text = getSlice(start, end)
				discardBefore(end)
				if (/[^\t\n\f\r ]/.test(text)) endHeadOrScanBody(start)
			},
			ontextentity(cp, end) {
				discardBefore(end)
				if (done) return
				if (inBodyChallengeScan) {
					if (bodyScanStart >= 0 && end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) stopParsing()
					return
				}
				if (templateDepth > 0 || inNoscript) return
				const isAsciiWs = cp === 32 || cp === 9 || cp === 10 || cp === 12 || cp === 13
				if (textContainer === 'title') {
					if (hasTitle || titleText.length >= MAX_TITLE_BUFFER) return
					if (isAsciiWs) {
						if (titleText && !titleText.endsWith(' ')) titleText += ' '
					} else {
						titleText += String.fromCodePoint(cp)
					}
					return
				}
				if (textContainer === null && !isAsciiWs) endHeadOrScanBody(end)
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
				if (inBodyChallengeScan) {
					if (name === 'form') inBodyForm = false
					else if (name === 'body' || name === 'html') stopParsing()
					if (!done && bodyScanStart >= 0 && end - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS) stopParsing()
					return
				}
				if (textContainer !== null && name === textContainer) {
					if (name === 'title') hasTitle = true
					textContainer = null
				} else if (name === 'head') {
					endHeadOrScanBody(end)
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
			let str = ''
			if (typeof chunk === 'string') {
				str = chunk
				if (str && !sawFirstNonEmpty) {
					sawFirstNonEmpty = true
					if (str.startsWith('\uFEFF')) str = str.slice(1)
				}
			} else if (chunk.length > 0) {
				if (!decoder) {
					const combined = pendingBytes.length > 0 ? Buffer.concat([pendingBytes, chunk]) : chunk
					const bom = sniffBom(combined)
					if (bom === 'more') {
						pendingBytes = pendingBytes.length > 0 ? combined : Buffer.from(chunk)
						return !done
					}
					let resolved = bom || headerEncoding
					let decided = Boolean(resolved) || combined.length >= PRESCAN_MAX_BYTES
					const canPrescan =
						decided ||
						(combined.includes(0x3c) &&
							(chunk.includes(0x3e) ||
								chunk.includes(0x20) ||
								chunk.includes(0x09) ||
								chunk.includes(0x0a) ||
								chunk.includes(0x0c) ||
								chunk.includes(0x0d) ||
								chunk.includes(0x2f)))
					if (!resolved && canPrescan) {
						const prescan = prescanMetaCharset(combined)
						resolved = prescan.charset
						if (resolved || prescan.headEnded) decided = true
					}
					if (!decided) {
						pendingBytes = pendingBytes.length > 0 ? combined : Buffer.from(chunk)
						return !done
					}
					pendingBytes = Buffer.alloc(0)
					decoder = createHtmlDecoder(resolved)
					str = decoder.decode(combined, { stream: true })
				} else {
					str = decoder.decode(chunk, { stream: true })
				}
			}
			if (str) {
				totalDecodedChars += str.length
				chunks.push(str)
				tokenizer.write(str)
				if (
					!done &&
					inBodyChallengeScan &&
					bodyScanStart >= 0 &&
					totalDecodedChars - bodyScanStart >= MAX_BODY_CHALLENGE_CHARS + MAX_BODY_CHALLENGE_TAG_TAIL
				) {
					stopParsing()
				}
			}
			return !done
		},
		/** @param {string | string[] | undefined} [linkHeader] */
		finish(linkHeader) {
			if (!done) {
				let tail = ''
				if (!decoder && pendingBytes.length > 0) {
					const bom = sniffBom(pendingBytes)
					const resolved = (bom !== 'more' ? bom : null) || headerEncoding || prescanMetaCharset(pendingBytes).charset
					decoder = createHtmlDecoder(resolved)
					tail = decoder.decode(pendingBytes)
					pendingBytes = Buffer.alloc(0)
				} else if (decoder) {
					tail = decoder.decode()
				}
				if (tail) {
					chunks.push(tail)
					tokenizer.write(tail)
				}
				if (!done) tokenizer.end()
			}

			// Per RFC 8288, HTTP Link headers resolve against the request URI, not HTML <base href>.
			const manifestUrl =
				(manifestHref ? resolveHttpUrl(manifestHref, documentBaseUrl) : null) ||
				parseLinkHeaderManifest(linkHeader, pageUrl)

			/** @type {string | null} */
			let appleTouchIcon = null
			let bestAppleIconEdge = -1
			for (const [href, maxEdge] of appleIconEdges) {
				const iconUrl = resolveHttpUrl(href, documentBaseUrl)
				if (!iconUrl || maxEdge <= bestAppleIconEdge) continue
				bestAppleIconEdge = maxEdge
				appleTouchIcon = iconUrl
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
				description,
				isBotChallenge
			}
		}
	}
}

/**
 * Extract manifest link, apple-touch-icon, theme-color, title, and description from HTML <head>.
 * @param {string | Buffer} html
 * @param {string} pageUrl
 * @param {string | string[] | undefined} [linkHeader]
 * @param {string | string[] | undefined} [contentType]
 */
export function extractHtmlMeta(html, pageUrl, linkHeader, contentType) {
	const headParser = createHtmlHeadParser(pageUrl, contentType)
	headParser.write(html)
	return headParser.finish(linkHeader)
}

/** @param {{ src: string, type: string | null }} icon @returns {string | null} */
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

/** @param {{ src: string, type: string | null, purpose: string[], maxSquareEdge: number, any: boolean }} icon @param {number} minSize */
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

/** @param {{ src: string, maxEdge: number, any: boolean, purpose: string[] }} icon */
function scoreHttpsIcon(icon) {
	if (!icon.src.startsWith('https://')) return -1
	if (!icon.purpose.includes('any') && !icon.purpose.includes('maskable')) return -1
	if (!icon.any && icon.maxEdge < 128) return -1
	return (icon.any ? 1024 : Math.min(icon.maxEdge, 1024)) + (icon.purpose.includes('any') ? 100 : 0)
}

/**
 * Parse and validate a Web App Manifest JSON string into a normalized inspection record.
 * Evaluates all checks on full data and truncates only returned fields.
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

	const readFull = (/** @type {string} */ key) => (typeof obj[key] === 'string' ? obj[key].trim() || null : null)
	const readStr = (/** @type {string} */ key, maxLen = 200) => readFull(key)?.slice(0, maxLen) || null
	const readLine = (/** @type {string} */ key, maxLen = 200) =>
		readFull(key)
			?.replace(/[\r\n\t]+/g, '')
			.slice(0, maxLen) || null

	const name = readLine('name', 120)
	const shortName = readLine('short_name', 60)
	const description = readStr('description', 300) || htmlMeta.description
	const themeColor = readStr('theme_color', 64) || htmlMeta.themeColor
	const backgroundColor = readStr('background_color', 64)

	const resolvedStart = typeof obj.start_url === 'string' ? resolveHttpUrl(obj.start_url, manifestUrl, true) : null
	const hasValidStartUrl = Boolean(resolvedStart && new URL(resolvedStart).origin === pageOrigin)
	const startUrl = hasValidStartUrl && resolvedStart ? resolvedStart : pageUrl

	const resolvedScope = resolveHttpUrl(readFull('scope') || undefined, manifestUrl)
	const normalizedScope = resolvedScope ? resolvedScope.replace(/[?#].*$/, '') : null
	const defaultScope = startUrl.replace(/[?#].*$/, '').replace(/[^/]*$/, '') || `${pageOrigin}/`
	const scope =
		normalizedScope && new URL(normalizedScope).origin === pageOrigin && startUrl.startsWith(normalizedScope)
			? normalizedScope
			: defaultScope

	const candidateId = resolveHttpUrl(readFull('id') || undefined, `${pageOrigin}/`)
	const resolvedId = candidateId && new URL(candidateId).origin === pageOrigin ? candidateId.replace(/#.*$/, '') : null
	const explicitId = resolvedId !== null
	const id = resolvedId || startUrl.replace(/#.*$/, '')

	const rawDisplay = readFull('display')?.toLowerCase() || ''
	const display = DISPLAY_MODES.has(rawDisplay) ? rawDisplay : 'browser'
	const allDisplayOverrides = Array.isArray(obj.display_override)
		? obj.display_override
				.filter((d) => typeof d === 'string')
				.map((d) => d.trim().toLowerCase())
				.filter(Boolean)
		: []
	const effectiveDisplay = allDisplayOverrides.find((mode) => SUPPORTED_DISPLAY_MODES.has(mode)) || display
	const displayOverride = allDisplayOverrides.slice(0, MAX_DISPLAY_OVERRIDE)
	const preferRelatedApplications = obj.prefer_related_applications === true

	// Per Chromium ManifestParser::ParseRelatedApplications and AppBannerManager::ShouldDeferToRelatedNonWebApp:
	// an entry requires non-empty platform plus at least one of valid url or non-empty id.
	// Android defers on platform === "play" (app_banner_manager_android.cc); desktop defers on "chrome_web_store".
	/** @type {Array<{ platform: string, url: string | null, id: string | null }>} */
	const relatedApplications = []
	let hasRelatedPlayApp = false
	let hasRelatedChromeWebStoreApp = false
	if (Array.isArray(obj.related_applications)) {
		for (const item of obj.related_applications) {
			if (!item || typeof item !== 'object') continue
			const appObj = /** @type {Record<string, unknown>} */ (item)
			const platform = typeof appObj.platform === 'string' ? appObj.platform.trim() : ''
			if (!platform) continue
			const appId = typeof appObj.id === 'string' ? appObj.id.trim() || null : null
			const appUrl = typeof appObj.url === 'string' ? resolveHttpUrl(appObj.url, manifestUrl) : null
			if (!appId && !appUrl) continue
			if (platform === 'play') hasRelatedPlayApp = true
			if (platform === 'chrome_web_store') hasRelatedChromeWebStoreApp = true
			if (relatedApplications.length < MAX_RELATED_APPS) {
				relatedApplications.push({
					platform: platform.slice(0, 64),
					url: appUrl,
					id: appId ? appId.slice(0, 120) : null
				})
			}
		}
	}
	const prefersRelatedAndroidApp = preferRelatedApplications && hasRelatedPlayApp
	const prefersRelatedDesktopApp = preferRelatedApplications && hasRelatedChromeWebStoreApp

	/** @type {Array<{ src: string, sizes: string | null, type: string | null, purpose: string[] }>} */
	const icons = []
	/** @type {string | null} */
	let bestIcon = null
	let bestIconScore = -1
	let hasInstallableIcon = false
	let hasMaskableIcon = false
	let hasIcon192 = false
	let hasIcon512 = false

	if (Array.isArray(obj.icons)) {
		for (const item of obj.icons) {
			if (!item || typeof item !== 'object') continue
			const iconObj = /** @type {Record<string, unknown>} */ (item)
			const src = typeof iconObj.src === 'string' ? resolveHttpUrl(iconObj.src, manifestUrl) : null
			if (!src) continue
			const fullSizes = typeof iconObj.sizes === 'string' ? iconObj.sizes.trim() || null : null
			const fullType = typeof iconObj.type === 'string' ? iconObj.type.trim() || null : null
			const purpose =
				typeof iconObj.purpose !== 'string' || !iconObj.purpose.trim()
					? ['any']
					: iconObj.purpose
							.toLowerCase()
							.split(/\s+/)
							.filter((p) => p === 'any' || p === 'maskable' || p === 'monochrome')
			if (purpose.length === 0) continue

			const parsedSize = parseIconSizes(fullSizes || undefined)
			const evaluated = {
				src,
				type: fullType,
				purpose,
				maxEdge: parsedSize.maxEdge,
				maxSquareEdge: parsedSize.maxSquareEdge,
				any: parsedSize.any
			}
			if (isInstallableIcon(evaluated, MIN_INSTALLABLE_ICON_PX)) hasInstallableIcon = true
			if (purpose.includes('maskable')) hasMaskableIcon = true
			if (isInstallableIcon(evaluated, 192)) hasIcon192 = true
			if (isInstallableIcon(evaluated, 512)) hasIcon512 = true
			const iconScore = scoreHttpsIcon(evaluated)
			if (iconScore > bestIconScore) {
				bestIconScore = iconScore
				bestIcon = evaluated.src
			}

			if (icons.length < MAX_ICONS) {
				icons.push({
					src,
					sizes: fullSizes ? fullSizes.slice(0, 64) : null,
					type: fullType ? fullType.slice(0, 64) : null,
					purpose
				})
			}
		}
	}

	/** @type {Array<{ src: string, sizes: string | null, type: string | null, formFactor: string | null, label: string | null }>} */
	const screenshots = []
	let hasNarrowScreenshot = false
	let hasWideScreenshot = false
	if (Array.isArray(obj.screenshots)) {
		for (const item of obj.screenshots) {
			if (!item || typeof item !== 'object') continue
			const shotObj = /** @type {Record<string, unknown>} */ (item)
			const src = typeof shotObj.src === 'string' ? resolveHttpUrl(shotObj.src, manifestUrl) : null
			if (!src) continue
			const fullSizes = typeof shotObj.sizes === 'string' ? shotObj.sizes.trim() || null : null
			const fullType = typeof shotObj.type === 'string' ? shotObj.type.trim() || null : null
			const rawFormFactor = typeof shotObj.form_factor === 'string' ? shotObj.form_factor.trim().toLowerCase() : null
			const formFactor = rawFormFactor === 'narrow' || rawFormFactor === 'wide' ? rawFormFactor : null
			const label = typeof shotObj.label === 'string' ? shotObj.label.trim().slice(0, 120) || null : null

			if (fullSizes) {
				for (const dim of parseIconSizes(fullSizes).dimensions) {
					if (!isValidScreenshotDimension(dim.width, dim.height)) continue
					if (formFactor === 'narrow' ? dim.height >= dim.width : !formFactor && dim.height > dim.width)
						hasNarrowScreenshot = true
					if (formFactor === 'wide' ? dim.width >= dim.height : !formFactor && dim.width > dim.height)
						hasWideScreenshot = true
				}
			}
			if (screenshots.length < MAX_SCREENSHOTS) {
				screenshots.push({
					src,
					sizes: fullSizes ? fullSizes.slice(0, 64) : null,
					type: fullType ? fullType.slice(0, 64) : null,
					formFactor,
					label
				})
			}
		}
	}

	const hasName = Boolean(name || shortName)
	const hasInstallableDisplay = INSTALLABLE_DISPLAY_MODES.has(effectiveDisplay)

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
			effectiveDisplay,
			displayOverride,
			preferRelatedApplications,
			relatedApplications,
			themeColor,
			backgroundColor,
			bestIcon,
			icons,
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
			hasMaskableIcon,
			hasAppleTouchIcon: Boolean(htmlMeta.appleTouchIcon),
			hasNarrowScreenshot,
			hasWideScreenshot,
			hasRichInstallScreenshots: hasNarrowScreenshot || hasWideScreenshot,
			prefersRelatedAndroidApp,
			prefersRelatedDesktopApp,
			installable: isHttps && hasName && hasValidStartUrl && hasInstallableDisplay && hasInstallableIcon
		},
		recommendations: { hasIcon192, hasIcon512 }
	}
}

/** @param {import('node:http').IncomingHttpHeaders} headers */
function hasBotChallengeHeader(headers) {
	const raw = headers['x-amzn-waf-action']
	const values = Array.isArray(raw) ? raw : raw ? [raw] : []
	return values.some((v) => v.split(',').some((part) => part.trim().toLowerCase() === 'challenge'))
}

/**
 * Build a graceful fallback inspection record with unknown (null) checks so upstream failures never surface as 5xx.
 * @param {string} domain
 * @param {string} reason
 * @param {string} fetchedAt
 * @param {{
 *   pageUrl?: string | null,
 *   manifestUrl?: string | null,
 *   httpStatus?: number,
 *   retryAfterSeconds?: number,
 *   meta?: { title: string | null, description: string | null, themeColor: string | null, appleTouchIcon: string | null }
 * }} [extra]
 */
function buildFallbackRecord(domain, reason, fetchedAt, extra = {}) {
	return {
		status: /** @type {const} */ ('fallback'),
		domain,
		reason,
		fetchedAt,
		pageUrl: extra.pageUrl || null,
		manifestUrl: extra.manifestUrl || null,
		...(typeof extra.httpStatus === 'number' &&
		Number.isInteger(extra.httpStatus) &&
		extra.httpStatus >= 100 &&
		extra.httpStatus <= 599
			? { httpStatus: extra.httpStatus }
			: {}),
		...(typeof extra.retryAfterSeconds === 'number' && extra.retryAfterSeconds > 0
			? { retryAfterSeconds: extra.retryAfterSeconds }
			: {}),
		manifest: null,
		meta: extra.meta || { title: null, description: null, themeColor: null, appleTouchIcon: null },
		checks: { ...UNKNOWN_CHECKS },
		recommendations: { hasIcon192: null, hasIcon512: null }
	}
}

/**
 * Create an isolated manifest inspector with bounded LRU cache, single-flight coalescing,
 * per-domain upstream cooldown, and concurrent fetch cap.
 * @param {{
 *   maxEntries?: number,
 *   hitTtlMs?: number,
 *   notInstallableTtlMs?: number,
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
	const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES
	const hitTtlMs = options.hitTtlMs ?? DEFAULT_HIT_TTL_MS
	const notInstallableTtlMs = options.notInstallableTtlMs ?? DEFAULT_NOT_INSTALLABLE_TTL_MS
	const domainCooldownMs = options.domainCooldownMs ?? DEFAULT_DOMAIN_COOLDOWN_MS
	const maxConcurrentFetches = options.maxConcurrentFetches ?? DEFAULT_MAX_CONCURRENT_FETCHES
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
	const protocol = options.protocol || 'https:'
	const now = options.now || Date.now

	/** @type {Map<string, { value: any, expiresAt: number }>} */
	const cache = new Map()
	/** @type {Map<string, Promise<any>>} */
	const inFlight = new Map()
	/** @type {Map<string, { at: number, fallback: any }>} */
	const lastTargetFetchAt = new Map()
	const maxTrackedTargets = Math.max(maxEntries * 2, 100)
	// Allow a small burst of distinct paths on the same domain (default 3) while keeping the
	// sustained per-domain rate capped at 1 upstream fetch per domainCooldownMs.
	const domainBurstLimiter =
		domainCooldownMs > 0
			? createRateLimiter({
					maxRequests: DEFAULT_DOMAIN_MAX_BURST,
					windowMs: domainCooldownMs * DEFAULT_DOMAIN_MAX_BURST,
					maxClients: maxTrackedTargets,
					now
				})
			: null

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

	/** @param {string} domain @param {string} pathname @param {number} deadline @param {string} userAgent */
	async function fetchHtmlHead(domain, pathname, deadline, userAgent) {
		/** @type {ReturnType<typeof createHtmlHeadParser> | null} */
		let headParser = null
		const htmlRes = await safeFetch(`${protocol}//${domain}${pathname}`, {
			maxBytes: HTML_MAX_BYTES,
			timeoutMs: Math.max(1, deadline - Date.now()),
			accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
			userAgent,
			lookup: options.lookup,
			agent: options.agent,
			onChunk: (chunk, { finalUrl, headers }) => {
				if (hasBotChallengeHeader(headers)) return false
				if (!headParser) headParser = createHtmlHeadParser(finalUrl, headers['content-type'])
				return headParser.write(chunk)
			}
		})

		if (htmlRes.status < 200 || htmlRes.status >= 400) {
			return { ok: /** @type {const} */ (false), htmlRes, htmlMeta: null, meta: null }
		}

		if (hasBotChallengeHeader(htmlRes.headers)) {
			const emptyMeta = { title: null, description: null, themeColor: null, appleTouchIcon: null }
			return {
				ok: /** @type {const} */ (true),
				htmlRes,
				htmlMeta: { manifestUrl: null, ...emptyMeta, isBotChallenge: true },
				meta: emptyMeta
			}
		}

		if (!headParser) headParser = createHtmlHeadParser(htmlRes.finalUrl, htmlRes.headers['content-type'])
		const htmlMeta = headParser.finish(htmlRes.headers.link)
		const meta = {
			title: htmlMeta.title,
			description: htmlMeta.description,
			themeColor: htmlMeta.themeColor,
			appleTouchIcon: htmlMeta.appleTouchIcon
		}
		return { ok: /** @type {const} */ (true), htmlRes, htmlMeta, meta }
	}

	/** @param {string} domain @param {string} pathname */
	async function fetchAndInspect(domain, pathname) {
		const fetchedAt = new Date(now()).toISOString()
		const deadline = Date.now() + timeoutMs
		/** @type {{ pageUrl?: string | null, manifestUrl?: string | null, meta?: { title: string | null, description: string | null, themeColor: string | null, appleTouchIcon: string | null } }} */
		let fallbackExtra = {}
		try {
			let activeUserAgent = MOBILE_USER_AGENT
			let page = await fetchHtmlHead(domain, pathname, deadline, activeUserAgent)

			// Some sites omit <link rel="manifest"> or reject requests on mobile/Chrome UAs without
			// full browser headers (e.g. youtube.com -> m.youtube.com, instagram.com, whatsapp.com).
			// Retry once with the plain bot UA when no manifest was found and budget remains.
			if ((!page.ok || !page.htmlMeta.manifestUrl) && deadline - Date.now() > 500) {
				try {
					const fallbackPage = await fetchHtmlHead(domain, pathname, deadline, BOT_USER_AGENT)
					if (
						fallbackPage.ok &&
						(fallbackPage.htmlMeta.manifestUrl ||
							!page.ok ||
							(page.htmlMeta.isBotChallenge && !fallbackPage.htmlMeta.isBotChallenge))
					) {
						page = fallbackPage
						activeUserAgent = BOT_USER_AGENT
					}
				} catch {
					// Keep the primary fetch result if the fallback UA retry fails.
				}
			}

			if (!page.ok) {
				return buildFallbackRecord(domain, 'http_error', fetchedAt, {
					pageUrl: page.htmlRes.finalUrl,
					httpStatus: page.htmlRes.status
				})
			}

			const { htmlRes, htmlMeta, meta } = page
			if (!htmlMeta.manifestUrl) {
				const reason = htmlMeta.isBotChallenge ? 'bot_challenge' : 'no_manifest'
				return buildFallbackRecord(domain, reason, fetchedAt, { pageUrl: htmlRes.finalUrl, meta })
			}

			fallbackExtra = { pageUrl: htmlRes.finalUrl, manifestUrl: htmlMeta.manifestUrl, meta }

			const remainingForManifest = deadline - Date.now()
			if (remainingForManifest <= 0) {
				return buildFallbackRecord(domain, 'timeout', fetchedAt, fallbackExtra)
			}

			const manifestRes = await safeFetch(htmlMeta.manifestUrl, {
				maxBytes: MANIFEST_MAX_BYTES,
				timeoutMs: remainingForManifest,
				accept: 'application/manifest+json, application/json;q=0.9, */*;q=0.1',
				userAgent: activeUserAgent,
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
				const manifestCt = String(manifestRes.headers['content-type'] || '').toLowerCase()
				const isChallenge =
					hasBotChallengeHeader(manifestRes.headers) ||
					(manifestCt.includes('text/html') &&
						extractHtmlMeta(manifestRes.body, manifestRes.finalUrl, undefined, manifestRes.headers['content-type'])
							.isBotChallenge)
				return buildFallbackRecord(domain, isChallenge ? 'bot_challenge' : 'invalid_manifest', fetchedAt, {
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
			const reason = err instanceof SsrfError ? ERROR_REASON_MAP[err.code] || 'upstream_error' : 'upstream_error'
			return buildFallbackRecord(domain, reason, fetchedAt, fallbackExtra)
		}
	}

	/**
	 * @param {string} rawTarget
	 * @param {{ bypassCache?: boolean }} [inspectOptions]
	 */
	async function inspect(rawTarget, inspectOptions = {}) {
		const parsedTarget = normalizeInspectTarget(rawTarget)
		if (!parsedTarget) throw new SsrfError('DISALLOWED_HOST', 'Invalid domain')

		const { domain, pathname, target } = parsedTarget
		const bypassCache = Boolean(inspectOptions.bypassCache)

		const cached = getCached(target)
		if (cached && !bypassCache) return cached

		const existing = inFlight.get(target)
		if (existing) return existing

		const currentTime = now()
		const previousTargetAttempt = lastTargetFetchAt.get(target)
		if (
			domainCooldownMs > 0 &&
			previousTargetAttempt !== undefined &&
			currentTime - previousTargetAttempt.at < domainCooldownMs
		) {
			const waitSeconds = Math.max(1, Math.ceil((domainCooldownMs - (currentTime - previousTargetAttempt.at)) / 1000))
			const previous = previousTargetAttempt.fallback || cached
			if (previous) {
				return {
					...previous,
					refreshCooldownSeconds: waitSeconds
				}
			}
			return buildFallbackRecord(domain, 'rate_limited', new Date(currentTime).toISOString(), {
				retryAfterSeconds: waitSeconds
			})
		}
		if (inFlight.size >= maxConcurrentFetches) {
			return cached || buildFallbackRecord(domain, 'busy', new Date(currentTime).toISOString())
		}
		if (domainBurstLimiter) {
			const burst = domainBurstLimiter.consume(domain)
			if (!burst.allowed) {
				const recentFallback =
					previousTargetAttempt?.fallback &&
					currentTime - previousTargetAttempt.at < domainCooldownMs * DEFAULT_DOMAIN_MAX_BURST
						? previousTargetAttempt.fallback
						: null
				const previous = recentFallback || cached
				if (previous) {
					return {
						...previous,
						refreshCooldownSeconds: burst.retryAfterSeconds
					}
				}
				return buildFallbackRecord(domain, 'rate_limited', new Date(currentTime).toISOString(), {
					retryAfterSeconds: burst.retryAfterSeconds
				})
			}
		}

		const attempt = { at: currentTime, fallback: /** @type {any} */ (null) }
		lastTargetFetchAt.delete(target)
		lastTargetFetchAt.set(target, attempt)
		while (lastTargetFetchAt.size > maxTrackedTargets) {
			lastTargetFetchAt.delete(/** @type {string} */ (lastTargetFetchAt.keys().next().value))
		}

		const promise = fetchAndInspect(domain, pathname)
			.then((record) => {
				if (record.status === 'ok') {
					setCached(target, record, record.checks.installable ? hitTtlMs : notInstallableTtlMs)
				} else if (NOT_INSTALLABLE_FALLBACK_REASONS.has(record.reason)) {
					setCached(target, record, notInstallableTtlMs)
				} else if (CACHEABLE_FALLBACK_REASONS.has(record.reason)) {
					setCached(target, record, MISS_TTL_MS)
				} else {
					cache.delete(target)
					if (domainCooldownMs > 0) {
						attempt.at = now()
						attempt.fallback = record
					}
				}
				return record
			})
			.finally(() => inFlight.delete(target))

		inFlight.set(target, promise)
		return promise
	}

	/** @param {string} rawTarget */
	function lookupCached(rawTarget) {
		const parsedTarget = normalizeInspectTarget(rawTarget)
		if (!parsedTarget) return null
		const cached = getCached(parsedTarget.target)
		if (cached) return cached
		if (domainCooldownMs > 0) {
			const attempt = lastTargetFetchAt.get(parsedTarget.target)
			const currentTime = now()
			if (attempt?.fallback && currentTime - attempt.at < domainCooldownMs) {
				return {
					...attempt.fallback,
					refreshCooldownSeconds: Math.max(1, Math.ceil((domainCooldownMs - (currentTime - attempt.at)) / 1000))
				}
			}
		}
		return null
	}

	return { inspect, getCached: lookupCached, getCacheSize: () => cache.size }
}

const defaultInspector = createManifestInspector()

/**
 * @param {string} rawTarget
 * @param {{ bypassCache?: boolean }} [inspectOptions]
 */
export function inspectDomain(rawTarget, inspectOptions) {
	return defaultInspector.inspect(rawTarget, inspectOptions)
}

/** @param {string} rawTarget */
export function getCachedInspection(rawTarget) {
	return defaultInspector.getCached(rawTarget)
}
