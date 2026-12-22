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
	if (cleaned.length <= maxLen) return cleaned
	return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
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
		const href = parsed.href
		const label = sanitizeText(href, maxDisplayLen) || href.slice(0, maxDisplayLen)
		return { href, label }
	} catch {
		return null
	}
}

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   status: 'pass' | 'fail' | 'skipped',
 *   summary: string,
 *   why: string,
 *   fix: string,
 *   code?: string
 * }} RequiredCheckItem
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   status: 'pass' | 'improve' | 'skipped',
 *   summary: string,
 *   why: string,
 *   fix: string,
 *   code?: string
 * }} RecommendationItem
 */

/** @type {Record<string, { headline: string, detail: string }>} */
const COULD_NOT_CHECK_REASONS = {
	http_error: {
		headline: 'This site blocked or rejected our check',
		detail:
			'The server returned an HTTP error or blocked automated requests. That does not mean the site is not installable — visitors can still open it in their browser.'
	},
	manifest_http_error: {
		headline: 'We found a manifest link, but could not fetch it',
		detail:
			'The page linked to a web app manifest, but the server returned an HTTP error when we requested it. Verify the manifest URL returns HTTP 200 publicly.'
	},
	timeout: {
		headline: 'This site took too long to respond',
		detail:
			'The server did not finish responding within our time limit. Try again in a moment, or test directly in Chrome DevTools → Application → Manifest.'
	},
	dns_error: {
		headline: 'Could not resolve this domain',
		detail: 'No DNS records were found for this domain. Double-check the spelling and make sure the site is live.'
	},
	blocked: {
		headline: 'We could not connect to this address safely',
		detail:
			'This domain or one of its redirects points to a private, local, or restricted network address that our checker cannot access.'
	},
	response_too_large: {
		headline: 'The page or manifest exceeded our size limit',
		detail:
			'The HTML head or manifest file was larger than our checker allows. Check the manifest size in Chrome DevTools → Application → Manifest.'
	},
	too_many_redirects: {
		headline: 'Too many redirects',
		detail: 'The site redirected more than 3 times or looped back to itself before serving the page.'
	},
	rate_limited: {
		headline: 'Checked very recently — please wait a few seconds',
		detail: 'To avoid hammering target websites, we pause briefly between repeat checks of the same domain.'
	},
	busy: {
		headline: 'Our checker is busy right now',
		detail: 'Too many live checks are running at the same time. Please try again in a few seconds.'
	},
	upstream_error: {
		headline: 'Could not connect to this website',
		detail:
			'A network or TLS error stopped us from reading the page. Make sure the site is reachable over HTTPS and try again.'
	}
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

/**
 * Convert a server manifest inspection record into a safe, plain-language report.
 * Separates Chrome/Edge requirements from optional recommendations, and keeps
 * "could_not_check" strictly distinct from "not_installable".
 * @param {any} record
 */
export function buildCheckReport(record) {
	const domain = sanitizeText(record?.domain, 253) || ''
	const pageUrl = sanitizeDisplayUrl(record?.pageUrl, 120)
	const manifestUrl = sanitizeDisplayUrl(record?.manifestUrl, 120)
	const metaTitle = sanitizeText(record?.meta?.title, 80)
	const metaDescription = sanitizeText(record?.meta?.description, 200)
	const hasAppleTouchIcon = Boolean(record?.meta?.appleTouchIcon)

	if (record?.status !== 'ok') {
		const reason = typeof record?.reason === 'string' ? record.reason : 'upstream_error'

		if (reason === 'no_manifest' || reason === 'invalid_manifest') {
			const isHttps = Boolean(pageUrl && pageUrl.href.startsWith('https://'))
			const isInvalidJson = reason === 'invalid_manifest'

			/** @type {RequiredCheckItem[]} */
			const requiredChecks = [
				{
					id: 'https',
					label: 'Served over HTTPS',
					status: isHttps ? 'pass' : 'fail',
					summary: isHttps ? 'The page loaded over HTTPS.' : 'The page did not load over HTTPS.',
					why: 'Browsers require a secure HTTPS connection before offering to install a website as an app.',
					fix: 'Enable TLS (HTTPS) on your server and redirect HTTP traffic to HTTPS.'
				},
				{
					id: 'manifest',
					label: 'Web app manifest',
					status: 'fail',
					summary: isInvalidJson
						? 'A manifest link was found, but the file is not valid JSON.'
						: 'No <link rel="manifest"> tag or HTTP Link manifest header was found.',
					why: 'Chrome and Edge read the web app manifest to get your app name, start URL, display mode, and icons.',
					fix: isInvalidJson
						? 'Fix syntax errors in the manifest file so it returns a valid UTF-8 JSON object with Content-Type: application/manifest+json.'
						: 'Add <link rel="manifest" href="/manifest.webmanifest"> inside <head> and serve a valid JSON manifest file.',
					code: isInvalidJson
						? MINIMAL_MANIFEST_SNIPPET
						: `<link rel="manifest" href="/manifest.webmanifest">\n\n${MINIMAL_MANIFEST_SNIPPET}`
				},
				{
					id: 'name',
					label: 'App name (name or short_name)',
					status: 'skipped',
					summary: 'Not checked until a valid manifest is available.',
					why: 'Used as the app label on the Home Screen, taskbar, and install dialog.',
					fix: 'Include "name" (and optionally a shorter "short_name") in your manifest.'
				},
				{
					id: 'start_url',
					label: 'Same-origin start_url',
					status: 'skipped',
					summary: 'Not checked until a valid manifest is available.',
					why: 'Tells the browser which page to open when launching the installed app.',
					fix: 'Set "start_url": "/" (or another path on the same origin) in your manifest.'
				},
				{
					id: 'display',
					label: 'App-like display mode',
					status: 'skipped',
					summary: 'Not checked until a valid manifest is available.',
					why: 'Opens the installed site in its own app window instead of a standard browser tab.',
					fix: 'Set "display": "standalone" (or "fullscreen" or "minimal-ui") in your manifest.'
				},
				{
					id: 'icon',
					label: 'Installable app icon (144×144 px or larger)',
					status: 'skipped',
					summary: 'Not checked until a valid manifest is available.',
					why: 'Chrome and Edge require at least one square PNG, SVG, or WebP icon (≥144×144 px) with purpose "any".',
					fix: 'Add square 192×192 and 512×512 PNG icons to the "icons" array in your manifest.'
				}
			]

			/** @type {RecommendationItem[]} */
			const recommendations = [
				{
					id: 'apple_touch_icon',
					label: 'Apple touch icon',
					status: hasAppleTouchIcon ? 'pass' : 'improve',
					summary: hasAppleTouchIcon
						? 'Found an <link rel="apple-touch-icon"> in the page head.'
						: 'No <link rel="apple-touch-icon"> found in <head>.',
					why: 'Safari on iPhone and iPad uses this icon for the Home Screen shortcut when present.',
					fix: 'Add <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"> inside <head>.',
					code: '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
				},
				{
					id: 'manifest_extras',
					label: '192/512 icons, maskable icon, explicit id, and screenshots',
					status: 'skipped',
					summary: 'Add a valid manifest first to unlock icon, maskable, id, and rich-install screenshot checks.',
					why: 'These optional manifest fields polish your icon on Android and enable Chrome’s richer install sheet.',
					fix: 'Once your manifest is live, re-run this check to inspect every recommendation.'
				}
			]

			return {
				outcome: /** @type {const} */ ('not_installable'),
				reason,
				domain,
				displayName: metaTitle || domain,
				description: metaDescription,
				pageUrl,
				manifestUrl,
				displayMode: null,
				manifestId: null,
				iconCount: 0,
				screenshotCount: 0,
				preferRelatedApplications: false,
				headline: isInvalidJson
					? 'Not installable in Chrome or Edge (invalid manifest)'
					: 'Not installable in Chrome or Edge (no web app manifest)',
				summary: isInvalidJson
					? 'We found a manifest link on this site, but the file could not be parsed as valid JSON. Fix the manifest to enable browser install prompts.'
					: 'This site loaded cleanly, but it does not publish a web app manifest. Chrome and Edge require a manifest to offer an install prompt.',
				requiredChecks,
				recommendations,
				failedRequiredCount: requiredChecks.filter((c) => c.status === 'fail').length,
				passedRequiredCount: requiredChecks.filter((c) => c.status === 'pass').length
			}
		}

		const info = COULD_NOT_CHECK_REASONS[reason] || COULD_NOT_CHECK_REASONS.upstream_error
		return {
			outcome: /** @type {const} */ ('could_not_check'),
			reason,
			domain,
			displayName: metaTitle || domain,
			description: metaDescription,
			pageUrl,
			manifestUrl,
			displayMode: null,
			manifestId: null,
			iconCount: 0,
			screenshotCount: 0,
			preferRelatedApplications: false,
			headline: info.headline,
			summary: info.detail,
			requiredChecks: /** @type {RequiredCheckItem[]} */ ([]),
			recommendations: /** @type {RecommendationItem[]} */ ([]),
			failedRequiredCount: 0,
			passedRequiredCount: 0
		}
	}

	const manifest = record.manifest || {}
	const checks = record.checks || {}
	const rec = record.recommendations || {}
	const displayName =
		sanitizeText(manifest.displayName || manifest.shortName || manifest.name || metaTitle, 80) || domain
	const description = sanitizeText(manifest.description || metaDescription, 200)
	const displayMode = sanitizeText(manifest.display, 40)
	const manifestId = sanitizeText(manifest.id, 140)
	const iconCount = Array.isArray(manifest.icons) ? manifest.icons.length : 0
	const screenshotCount = Array.isArray(manifest.screenshots) ? manifest.screenshots.length : 0
	const preferRelatedApplications = Boolean(manifest.preferRelatedApplications)

	/** @type {RequiredCheckItem[]} */
	const requiredChecks = [
		{
			id: 'https',
			label: 'Served over HTTPS',
			status: checks.https ? 'pass' : 'fail',
			summary: checks.https ? 'The site loaded over HTTPS.' : 'The site was not served over HTTPS.',
			why: 'Browsers require HTTPS so an installed web app cannot be modified in transit.',
			fix: 'Serve the site over HTTPS with a valid certificate and redirect HTTP requests to HTTPS.'
		},
		{
			id: 'manifest',
			label: 'Valid web app manifest',
			status: checks.hasManifest ? 'pass' : 'fail',
			summary: 'Valid JSON web app manifest found and parsed.',
			why: 'Chrome and Edge use the manifest to configure the installed app’s identity, icon, and launch behavior.',
			fix: 'Link a valid JSON manifest file from <head> using <link rel="manifest" href="/manifest.webmanifest">.'
		},
		{
			id: 'name',
			label: 'App name (name or short_name)',
			status: checks.hasName ? 'pass' : 'fail',
			summary: checks.hasName
				? `Found app name "${sanitizeText(manifest.shortName || manifest.name, 60)}".`
				: 'Neither "name" nor "short_name" is set in the manifest.',
			why: 'Chrome and Edge require a non-empty name or short_name to label the installed app.',
			fix: 'Add a "name" (and an optional shorter "short_name") to your manifest.',
			code: '"name": "Your App Name",\n"short_name": "Your App"'
		},
		{
			id: 'start_url',
			label: 'Same-origin start_url',
			status: checks.hasValidStartUrl ? 'pass' : 'fail',
			summary: checks.hasValidStartUrl
				? 'Manifest specifies a valid start_url on the same origin.'
				: 'Missing or cross-origin "start_url" in the manifest.',
			why: 'Browsers need a same-origin start_url to know which page to launch when the user opens the app.',
			fix: 'Set "start_url" to a path on the same origin as the site.',
			code: '"start_url": "/"'
		},
		{
			id: 'display',
			label: 'App-like display mode',
			status: checks.hasInstallableDisplay ? 'pass' : 'fail',
			summary: checks.hasInstallableDisplay
				? `Display mode resolves to an installable app mode (${displayMode || 'standalone'}).`
				: `Effective display mode is "${displayMode || 'browser'}", which opens as a regular browser tab.`,
			why: 'Chrome and Edge require display to be "standalone", "fullscreen", or "minimal-ui" (or an installable display_override).',
			fix: 'Set "display": "standalone" in your manifest and do not place "browser" ahead of it in display_override.',
			code: '"display": "standalone"'
		},
		{
			id: 'icon',
			label: 'Installable app icon (144×144 px or larger)',
			status: checks.hasInstallableIcon ? 'pass' : 'fail',
			summary: checks.hasInstallableIcon
				? `Found at least one square PNG, SVG, or WebP icon ≥144×144 px with purpose "any" (${iconCount} icon${iconCount === 1 ? '' : 's'} declared).`
				: 'No square PNG, SVG (sizes="any"), or WebP icon of at least 144×144 px with purpose "any" was found.',
			why: 'Chrome and Edge require at least one square PNG, SVG, or WebP icon ≥144×144 px whose purpose includes "any" (the default). Maskable-only icons do not satisfy this requirement.',
			fix: 'Add a square 192×192 PNG icon (and ideally a 512×512 PNG icon) with default purpose or "purpose": "any".',
			code: '"icons": [\n  { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },\n  { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }\n]'
		}
	]

	const hasBothStandardIcons = Boolean(rec.hasIcon192 && rec.hasIcon512)
	const iconRecSummary = hasBothStandardIcons
		? 'Includes both 192×192 and 512×512 (or scalable SVG) icons.'
		: rec.hasIcon192
			? 'Has a 192×192 icon, but is missing a 512×512 icon for splash screens and app UI.'
			: rec.hasIcon512
				? 'Has a 512×512 icon, but is missing a 192×192 icon.'
				: 'Missing recommended 192×192 and 512×512 square icons.'

	const shotSummary =
		checks.hasNarrowScreenshot && checks.hasWideScreenshot
			? 'Includes both narrow (mobile) and wide (desktop) screenshots for Chrome’s richer install UI.'
			: checks.hasNarrowScreenshot
				? 'Has a mobile (narrow) screenshot; add a wide screenshot for desktop install dialogs.'
				: checks.hasWideScreenshot
					? 'Has a desktop (wide) screenshot; add a narrow screenshot for mobile install dialogs.'
					: 'No valid install screenshots declared.'

	/** @type {RecommendationItem[]} */
	const recommendations = [
		{
			id: 'icons_192_512',
			label: '192×192 and 512×512 icons',
			status: hasBothStandardIcons ? 'pass' : 'improve',
			summary: iconRecSummary,
			why: 'Providing both 192 px and 512 px square PNG/WebP icons (or SVG with sizes="any") keeps icons sharp across launchers and splash screens.',
			fix: 'Include both 192×192 and 512×512 entries in your manifest "icons" array.',
			code: '{\n  "src": "/icon-512.png",\n  "sizes": "512x512",\n  "type": "image/png"\n}'
		},
		{
			id: 'maskable_icon',
			label: 'Maskable icon for Android',
			status: checks.hasMaskableIcon ? 'pass' : 'improve',
			summary: checks.hasMaskableIcon
				? 'Declares at least one maskable icon.'
				: 'No icon with "purpose": "maskable" declared.',
			why: 'Android crops icons into circles or rounded squares; a dedicated maskable icon avoids awkward white borders or clipped edges.',
			fix: 'Add a separate icon entry with "purpose": "maskable" whose key artwork fits inside the center 80% safe zone.',
			code: '{ "src": "/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }'
		},
		{
			id: 'explicit_id',
			label: 'Explicit manifest id',
			status: checks.hasExplicitId ? 'pass' : 'improve',
			summary: checks.hasExplicitId
				? `Explicit same-origin id set (${manifestId}).`
				: 'No explicit "id" field set — browsers derive one from start_url.',
			why: 'Setting an explicit "id" keeps your app’s identity stable if you ever change start_url or add query parameters.',
			fix: 'Add a same-origin "id" field (for example "/") to your manifest.',
			code: '"id": "/"'
		},
		{
			id: 'apple_touch_icon',
			label: 'Apple touch icon',
			status: checks.hasAppleTouchIcon ? 'pass' : 'improve',
			summary: checks.hasAppleTouchIcon
				? 'Found <link rel="apple-touch-icon"> in the page head.'
				: 'No <link rel="apple-touch-icon"> tag found in <head>.',
			why: 'Safari on iPhone and iPad uses apple-touch-icon (typically 180×180 PNG) for the Home Screen icon alongside manifest icons.',
			fix: 'Add an 180×180 PNG apple-touch-icon link tag inside <head>.',
			code: '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
		},
		{
			id: 'rich_screenshots',
			label: 'Richer install UI screenshots',
			status: checks.hasRichInstallScreenshots ? 'pass' : 'improve',
			summary: shotSummary,
			why: 'Valid narrow and wide screenshots upgrade Chrome’s install prompt into a richer sheet with app previews.',
			fix: 'Add screenshots between 320 px and 3840 px (aspect ratio ≤ 2.3:1) with form_factor "narrow" and "wide".',
			code: '"screenshots": [\n  { "src": "/shot-mobile.png", "sizes": "390x844", "type": "image/png", "form_factor": "narrow" },\n  { "src": "/shot-desktop.png", "sizes": "1280x720", "type": "image/png", "form_factor": "wide" }\n]'
		}
	]

	const installable = Boolean(checks.installable)
	const failedRequiredCount = requiredChecks.filter((c) => c.status === 'fail').length
	const passedRequiredCount = requiredChecks.filter((c) => c.status === 'pass').length

	return {
		outcome: installable ? /** @type {const} */ ('installable') : /** @type {const} */ ('not_installable'),
		reason: null,
		domain,
		displayName,
		description,
		pageUrl,
		manifestUrl,
		displayMode,
		manifestId,
		iconCount,
		screenshotCount,
		preferRelatedApplications,
		headline: installable ? 'Installable as an app' : 'Not installable in Chrome or Edge yet',
		summary: installable
			? `${displayName} meets all manifest requirements for Chrome and Edge installation.`
			: `${displayName} has a web app manifest, but ${failedRequiredCount} required ${failedRequiredCount === 1 ? 'check needs' : 'checks need'} fixing before Chrome and Edge will treat it as installable.`,
		requiredChecks,
		recommendations,
		failedRequiredCount,
		passedRequiredCount
	}
}
