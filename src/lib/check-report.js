// Strip ASCII control characters and Unicode bidi overrides from untrusted site text.
// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g

/**
 * Clean and truncate untrusted text from remote HTML or manifests.
 * @param {unknown} value
 * @param {number} [maxLen]
 * @returns {string | null}
 */
export function sanitizeText(value, maxLen = 120) {
	if (typeof value !== 'string') return null
	const cleaned = value.replace(UNSAFE_TEXT_RE, ' ').replace(/\s+/g, ' ').trim()
	if (!cleaned) return null
	return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

/**
 * Validate an http(s) URL and return a safe href plus truncated display label.
 * @param {unknown} value
 * @param {number} [maxDisplayLen]
 * @returns {{ href: string, label: string } | null}
 */
export function sanitizeDisplayUrl(value, maxDisplayLen = 120) {
	if (typeof value !== 'string') return null
	const trimmed = value.trim()
	if (!trimmed || trimmed.length > 2048) return null
	try {
		const parsed = new URL(trimmed)
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
		return { href: parsed.href, label: sanitizeText(parsed.href, maxDisplayLen) || parsed.href.slice(0, maxDisplayLen) }
	} catch {
		return null
	}
}

/** @param {unknown} iso @returns {{ iso: string, label: string } | null} */
function formatCheckedAt(iso) {
	if (typeof iso !== 'string') return null
	const date = new Date(iso)
	if (Number.isNaN(date.getTime())) return null
	const normalized = date.toISOString()
	return { iso: normalized, label: `${normalized.slice(0, 19).replace('T', ' ')} UTC` }
}

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   status: 'pass' | 'fail' | 'skipped' | 'improve',
 *   summary: string,
 *   why: string,
 *   fix: string,
 *   code?: string
 * }} CheckItem
 */

/** @type {Record<string, [string, string]>} */
const COULD_NOT_CHECK_REASONS = {
	http_error: [
		'This site blocked or rejected our check',
		'The server returned an HTTP error or blocked automated requests. Visitors can still open the site and install it manually from their browser menu.'
	],
	manifest_http_error: [
		'We found a manifest link, but could not fetch it',
		'The page linked to a web app manifest, but the server returned an HTTP error when we requested it. Verify the manifest URL returns HTTP 200 publicly.'
	],
	timeout: [
		'This site took too long to respond',
		'The server did not respond within our time limit. Try again in a moment, or inspect it in Chrome DevTools → Application → Manifest.'
	],
	dns_error: [
		'Could not resolve this domain',
		'No DNS records were found for this domain. Double-check the spelling and make sure the site is live.'
	],
	blocked: [
		'We could not connect to this address safely',
		'This address or one of its redirects points to a private, local, or restricted network address that our checker cannot access.'
	],
	response_too_large: [
		'The page or manifest exceeded our size limit',
		'The HTML head or manifest file was larger than our checker allows. Inspect the manifest in Chrome DevTools → Application → Manifest.'
	],
	too_many_redirects: [
		'Too many redirects',
		'The site redirected more than 3 times or looped back to itself before serving the page.'
	],
	rate_limited: [
		'Checked very recently — please wait a few seconds',
		'To avoid flooding target websites, we pause briefly between repeat checks of the same site.'
	],
	busy: ['Our checker is busy right now', 'Too many live checks are running at the same time. Please try again soon.'],
	upstream_error: [
		'Could not connect to this website',
		'A network or TLS error stopped us from reading the page. Make sure the site is reachable over HTTPS and try again.'
	]
}

const MINIMAL_MANIFEST_SNIPPET = `{
  "name": "My Web App",
  "short_name": "My App",
  "start_url": "/",
  "display": "standalone",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
  ]
}`

const REQUIRED_META = {
	https: {
		label: 'Served over HTTPS',
		why: 'Chrome and Edge require HTTPS before offering an automatic install prompt.',
		fix: 'Serve the site over HTTPS with a valid certificate and redirect HTTP traffic to HTTPS.'
	},
	manifest: {
		label: 'Valid web app manifest',
		why: 'Chrome and Edge read the web app manifest to promote installation automatically and configure the app.',
		fix: 'Link a valid UTF-8 JSON manifest from <head> using <link rel="manifest" href="/manifest.webmanifest">.'
	},
	name: {
		label: 'App name (name or short_name)',
		why: 'Chrome and Edge require a non-empty name or short_name for the install prompt and app label.',
		fix: 'Add "name" (and optionally a shorter "short_name") to your manifest.',
		code: '"name": "Your App Name",\n"short_name": "Your App"'
	},
	start_url: {
		label: 'Same-origin start_url',
		why: 'Chrome and Edge require a same-origin start_url so the installed app opens the right page.',
		fix: 'Set "start_url" to a path on the same origin as the site.',
		code: '"start_url": "/"'
	},
	display: {
		label: 'App-like display mode',
		why: 'Chrome and Edge require display to be "standalone", "fullscreen", or "minimal-ui" (or an installable display_override) to show an automatic install prompt.',
		fix: 'Set "display": "standalone" in your manifest and do not place "browser" ahead of it in display_override.',
		code: '"display": "standalone"'
	},
	icon: {
		label: 'App icon (144×144 px or larger)',
		why: 'Chrome and Edge require at least one square PNG, SVG, or WebP icon (≥144×144 px) with purpose "any" for the automatic install prompt. Maskable-only icons do not qualify.',
		fix: 'Add square 192×192 and 512×512 PNG icons with default purpose or "purpose": "any".',
		code: '"icons": [\n  { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },\n  { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }\n]'
	}
}

/**
 * Convert a server manifest inspection record into a safe, plain-language report.
 * @param {any} record
 * @param {{ target?: string, hasPath?: boolean, droppedQuery?: boolean }} [context]
 */
export function buildCheckReport(record, context = {}) {
	const domain = sanitizeText(record?.domain, 253) || ''
	const pageUrl = sanitizeDisplayUrl(record?.pageUrl, 120)
	const manifestUrl = sanitizeDisplayUrl(record?.manifestUrl, 120)
	const metaTitle = sanitizeText(record?.meta?.title, 80)
	const metaDescription = sanitizeText(record?.meta?.description, 200)
	const checkedAt = formatCheckedAt(record?.fetchedAt)

	const base = {
		domain,
		target: sanitizeText(context.target, 320) || domain,
		hasPath: Boolean(context.hasPath),
		droppedQuery: Boolean(context.droppedQuery),
		pageUrl,
		manifestUrl,
		checkedAt: checkedAt?.iso || null,
		checkedAtLabel: checkedAt?.label || null,
		refreshCooldownSeconds:
			typeof record?.refreshCooldownSeconds === 'number' && record.refreshCooldownSeconds > 0
				? record.refreshCooldownSeconds
				: 0,
		displayMode: /** @type {string | null} */ (null),
		manifestId: /** @type {string | null} */ (null),
		iconCount: 0,
		screenshotCount: 0,
		preferRelatedApplications: false
	}

	const appleIconItem = (/** @type {boolean} */ present) => ({
		id: 'apple_touch_icon',
		label: 'Apple touch icon',
		status: /** @type {'pass' | 'improve'} */ (present ? 'pass' : 'improve'),
		summary: present
			? 'Found <link rel="apple-touch-icon"> in the page head.'
			: 'No <link rel="apple-touch-icon"> tag found in <head>.',
		why: 'Safari on iPhone and iPad uses apple-touch-icon (typically 180×180 PNG) for the Home Screen icon.',
		fix: 'Add <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"> inside <head>.',
		code: '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
	})

	if (record?.status !== 'ok') {
		const reason = typeof record?.reason === 'string' ? record.reason : 'upstream_error'
		if (reason === 'no_manifest' || reason === 'invalid_manifest') {
			const isHttps = Boolean(pageUrl?.href.startsWith('https://'))
			const isInvalidJson = reason === 'invalid_manifest'
			/** @type {CheckItem[]} */
			const requiredChecks = [
				{
					id: 'https',
					...REQUIRED_META.https,
					status: isHttps ? 'pass' : 'fail',
					summary: isHttps ? 'The page loaded over HTTPS.' : 'The page did not load over HTTPS.'
				},
				{
					id: 'manifest',
					...REQUIRED_META.manifest,
					status: 'fail',
					summary: isInvalidJson
						? 'A manifest link was found, but the file is not valid JSON.'
						: 'No <link rel="manifest"> tag or HTTP Link manifest header was found on this page.',
					fix: isInvalidJson
						? 'Fix syntax errors so the manifest returns a valid UTF-8 JSON object with Content-Type: application/manifest+json.'
						: 'Add <link rel="manifest" href="/manifest.webmanifest"> inside <head> and serve a valid JSON manifest.',
					code: isInvalidJson
						? MINIMAL_MANIFEST_SNIPPET
						: `<link rel="manifest" href="/manifest.webmanifest">\n\n${MINIMAL_MANIFEST_SNIPPET}`
				},
				...['name', 'start_url', 'display', 'icon'].map((id) => ({
					id,
					...REQUIRED_META[/** @type {'name' | 'start_url' | 'display' | 'icon'} */ (id)],
					status: /** @type {const} */ ('skipped'),
					summary: 'Not checked until a valid manifest is available.',
					code: undefined
				}))
			]
			/** @type {CheckItem[]} */
			const recommendations = [
				appleIconItem(Boolean(record?.meta?.appleTouchIcon)),
				{
					id: 'manifest_extras',
					label: '192/512 icons, maskable icon, explicit id, and screenshots',
					status: 'skipped',
					summary: 'Add a valid manifest first to check optional icon, id, and richer install sheet fields.',
					why: 'These optional manifest fields polish your icon on Android and enable Chrome’s richer install sheet.',
					fix: 'Once your manifest is live, use Check again to inspect every recommendation.'
				}
			]
			return {
				...base,
				outcome: /** @type {const} */ ('not_installable'),
				reason,
				displayName: metaTitle || domain,
				description: metaDescription,
				headline: isInvalidJson
					? 'No automatic install prompt in Chrome or Edge (invalid manifest)'
					: 'No automatic install prompt in Chrome or Edge (no web app manifest)',
				summary: isInvalidJson
					? 'We found a manifest link, but it is not valid JSON, so Chrome and Edge will not show an automatic install prompt. Visitors can still install this site manually from the browser menu.'
					: 'This page does not link a web app manifest, so Chrome and Edge will not show an automatic install prompt. Visitors can still install it manually from the browser menu.',
				requiredChecks,
				recommendations,
				failedRequiredCount: requiredChecks.filter((c) => c.status === 'fail').length,
				passedRequiredCount: requiredChecks.filter((c) => c.status === 'pass').length
			}
		}

		const [headline, detail] = COULD_NOT_CHECK_REASONS[reason] || COULD_NOT_CHECK_REASONS.upstream_error
		return {
			...base,
			outcome: /** @type {const} */ ('could_not_check'),
			reason,
			displayName: metaTitle || domain,
			description: metaDescription,
			headline,
			summary: detail,
			requiredChecks: /** @type {CheckItem[]} */ ([]),
			recommendations: /** @type {CheckItem[]} */ ([]),
			failedRequiredCount: 0,
			passedRequiredCount: 0
		}
	}

	const manifest = record.manifest || {}
	const checks = record.checks || {}
	const rec = record.recommendations || {}
	const displayName =
		sanitizeText(manifest.displayName || manifest.shortName || manifest.name || metaTitle, 80) || domain
	const displayMode = sanitizeText(manifest.display, 40)
	const manifestId = sanitizeText(manifest.id, 140)
	const iconCount = Array.isArray(manifest.icons) ? manifest.icons.length : 0

	/** @type {CheckItem[]} */
	const requiredChecks = [
		{
			id: 'https',
			...REQUIRED_META.https,
			status: checks.https ? 'pass' : 'fail',
			summary: checks.https ? 'The page loaded over HTTPS.' : 'The page did not load over HTTPS.'
		},
		{
			id: 'manifest',
			...REQUIRED_META.manifest,
			status: checks.hasManifest ? 'pass' : 'fail',
			summary: 'Valid JSON web app manifest found and parsed.'
		},
		{
			id: 'name',
			...REQUIRED_META.name,
			status: checks.hasName ? 'pass' : 'fail',
			summary: checks.hasName
				? `Found app name "${sanitizeText(manifest.shortName || manifest.name, 60)}".`
				: 'Neither "name" nor "short_name" is set in the manifest.'
		},
		{
			id: 'start_url',
			...REQUIRED_META.start_url,
			status: checks.hasValidStartUrl ? 'pass' : 'fail',
			summary: checks.hasValidStartUrl
				? 'Manifest specifies a valid start_url on the same origin.'
				: 'Missing or cross-origin "start_url" in the manifest.'
		},
		{
			id: 'display',
			...REQUIRED_META.display,
			status: checks.hasInstallableDisplay ? 'pass' : 'fail',
			summary: checks.hasInstallableDisplay
				? `Display mode resolves to an app-like mode (${displayMode || 'standalone'}).`
				: `Effective display mode is "${displayMode || 'browser'}", which opens as a regular browser tab.`
		},
		{
			id: 'icon',
			...REQUIRED_META.icon,
			status: checks.hasInstallableIcon ? 'pass' : 'fail',
			summary: checks.hasInstallableIcon
				? `Found a square PNG, SVG, or WebP icon ≥144×144 px with purpose "any" (${iconCount} icon${iconCount === 1 ? '' : 's'} declared).`
				: 'No square PNG, SVG (sizes="any"), or WebP icon ≥144×144 px with purpose "any" was found.'
		}
	]

	const hasBothIcons = Boolean(rec.hasIcon192 && rec.hasIcon512)
	/** @type {CheckItem[]} */
	const recommendations = [
		{
			id: 'icons_192_512',
			label: '192×192 and 512×512 icons',
			status: hasBothIcons ? 'pass' : 'improve',
			summary: hasBothIcons
				? 'Includes both 192×192 and 512×512 (or scalable SVG) icons.'
				: rec.hasIcon192
					? 'Has a 192×192 icon, but is missing a 512×512 icon.'
					: rec.hasIcon512
						? 'Has a 512×512 icon, but is missing a 192×192 icon.'
						: 'Missing recommended 192×192 and 512×512 square icons.',
			why: 'Providing both 192 px and 512 px square icons keeps app icons sharp across launchers and splash screens.',
			fix: 'Include both 192×192 and 512×512 entries in your manifest "icons" array.',
			code: '{ "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }'
		},
		{
			id: 'maskable_icon',
			label: 'Maskable icon for Android',
			status: checks.hasMaskableIcon ? 'pass' : 'improve',
			summary: checks.hasMaskableIcon ? 'Declares at least one maskable icon.' : 'No "purpose": "maskable" icon found.',
			why: 'Android crops icons into circles or rounded squares; a maskable icon avoids clipped edges or borders.',
			fix: 'Add an icon entry with "purpose": "maskable" whose artwork fits inside the center 80% safe zone.',
			code: '{ "src": "/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }'
		},
		{
			id: 'explicit_id',
			label: 'Explicit manifest id',
			status: checks.hasExplicitId ? 'pass' : 'improve',
			summary: checks.hasExplicitId
				? `Explicit same-origin id set (${manifestId}).`
				: 'No explicit "id" field set — browsers derive one from start_url.',
			why: 'Setting an explicit "id" keeps your app identity stable if start_url changes later.',
			fix: 'Add a same-origin "id" field (for example "/") to your manifest.',
			code: '"id": "/"'
		},
		appleIconItem(Boolean(checks.hasAppleTouchIcon)),
		{
			id: 'rich_screenshots',
			label: 'Richer install UI screenshots',
			status: checks.hasRichInstallScreenshots ? 'pass' : 'improve',
			summary:
				checks.hasNarrowScreenshot && checks.hasWideScreenshot
					? 'Includes both narrow (mobile) and wide (desktop) screenshots.'
					: checks.hasNarrowScreenshot
						? 'Has a mobile (narrow) screenshot; add a wide screenshot for desktop.'
						: checks.hasWideScreenshot
							? 'Has a desktop (wide) screenshot; add a narrow screenshot for mobile.'
							: 'No valid install screenshots declared.',
			why: 'Valid narrow and wide screenshots upgrade Chrome’s install prompt into a richer sheet with previews.',
			fix: 'Add screenshots between 320 px and 3840 px (ratio ≤ 2.3:1) with form_factor "narrow" and "wide".',
			code: '"screenshots": [\n  { "src": "/shot-mobile.png", "sizes": "390x844", "type": "image/png", "form_factor": "narrow" },\n  { "src": "/shot-desktop.png", "sizes": "1280x720", "type": "image/png", "form_factor": "wide" }\n]'
		}
	]

	const installable = Boolean(checks.installable)
	const failedRequiredCount = requiredChecks.filter((c) => c.status === 'fail').length
	return {
		...base,
		outcome: installable ? /** @type {const} */ ('installable') : /** @type {const} */ ('not_installable'),
		reason: null,
		displayName,
		description: sanitizeText(manifest.description || metaDescription, 200),
		displayMode,
		manifestId,
		iconCount,
		screenshotCount: Array.isArray(manifest.screenshots) ? manifest.screenshots.length : 0,
		preferRelatedApplications: Boolean(manifest.preferRelatedApplications),
		headline: installable
			? 'Meets Chrome & Edge install prompt criteria'
			: 'Missing criteria for Chrome & Edge install prompts',
		summary: installable
			? `${displayName} meets the manifest criteria for Chrome and Edge to show an automatic install prompt.`
			: `${displayName} has a manifest, but ${failedRequiredCount} required ${failedRequiredCount === 1 ? 'check needs' : 'checks need'} fixing before Chrome and Edge show an automatic install prompt. Visitors can still install it manually from the browser menu.`,
		requiredChecks,
		recommendations,
		failedRequiredCount,
		passedRequiredCount: requiredChecks.filter((c) => c.status === 'pass').length
	}
}
