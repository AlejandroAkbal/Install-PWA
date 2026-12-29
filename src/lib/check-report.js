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
 *   status: 'pass' | 'fail' | 'skipped' | 'improve' | 'unverified',
 *   summary: string,
 *   why: string,
 *   fix: string,
 *   code?: string
 * }} CheckItem
 */

/**
 * @typedef {{
 *   platform: string,
 *   badge: string,
 *   tone: 'pass' | 'warn',
 *   detail: string
 * }} PlatformResult
 */

/** @type {Record<string, [string, string]>} */
const COULD_NOT_CHECK_REASONS = {
	bot_challenge: [
		'This site served a bot protection challenge',
		'The server returned an automated verification challenge instead of the page itself, so our checker could not read its manifest. Open the site in Chrome DevTools → Application → Manifest to confirm installability.'
	],
	http_error: [
		'This site returned an HTTP error',
		'The server returned an HTTP error when we requested this page, so we could not read its manifest. Try again in a moment, or check whether the site is reachable in your browser.'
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
		'Paused briefly between checks on this site',
		'To avoid sending too many requests to one website at once, we pause briefly after a small burst of pages. Wait a few seconds and select Check again.'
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
		why: 'Chromium requires at least one square PNG, SVG, or WebP icon (≥144×144 px) with purpose "any" for the automatic install prompt (maskable-only icons do not qualify); web.dev and MDN recommend including 192×192 and 512×512 icons.',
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
		target: sanitizeText(context.target, 1024) || domain,
		targetLabel: sanitizeText(context.target, 320) || domain,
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
		retryAfterSeconds:
			typeof record?.retryAfterSeconds === 'number' && record.retryAfterSeconds > 0 ? record.retryAfterSeconds : 0,
		displayMode: /** @type {string | null} */ (null),
		manifestId: /** @type {string | null} */ (null),
		iconCount: 0,
		screenshotCount: 0,
		preferRelatedApplications: false,
		prefersRelatedAndroidApp: false,
		prefersRelatedDesktopApp: false,
		platformResults: /** @type {PlatformResult[]} */ ([]),
		badgeLabel: /** @type {string | null} */ (null)
	}

	const appleIconItem = (/** @type {boolean} */ present) => ({
		id: 'apple_touch_icon',
		label: 'Apple touch icon',
		status: /** @type {'pass' | 'improve'} */ (present ? 'pass' : 'improve'),
		summary: present
			? 'Found <link rel="apple-touch-icon"> in the HTML we received.'
			: 'No <link rel="apple-touch-icon"> tag found in the HTML we received.',
		why: 'Safari on iPhone and iPad uses apple-touch-icon (typically 180×180 PNG) for the Home Screen icon.',
		fix: 'Add <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"> inside <head>.',
		code: '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'
	})

	if (record?.status !== 'ok') {
		const reason = typeof record?.reason === 'string' ? record.reason : 'upstream_error'
		if (reason === 'no_manifest' || reason === 'invalid_manifest') {
			const isHttps = Boolean(pageUrl?.href.startsWith('https://'))
			const isNoManifest = reason === 'no_manifest'
			const skipSummary = isNoManifest
				? 'Not checked because no manifest link was found in the HTML we received.'
				: 'Not checked until a valid JSON manifest is available.'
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
					status: isNoManifest ? 'unverified' : 'fail',
					summary: isNoManifest
						? 'No <link rel="manifest"> tag or HTTP Link manifest header appeared in the static HTML we received.'
						: 'A manifest link was found, but the response we received was not valid JSON.',
					why: isNoManifest
						? 'Our checker does not run page JavaScript, so a manifest added by scripts or hidden by bot protection will not appear here.'
						: REQUIRED_META.manifest.why,
					fix: isNoManifest
						? 'Open this page in Chrome DevTools → Application → Manifest to confirm. If the page has no manifest, add <link rel="manifest" href="/manifest.webmanifest"> inside <head> and serve valid JSON.'
						: 'Fix JSON syntax errors and serve a valid UTF-8 JSON object with Content-Type: application/manifest+json. If the manifest URL uses bot protection or login redirects, confirm it in Chrome DevTools → Application → Manifest.',
					code: isNoManifest
						? `<link rel="manifest" href="/manifest.webmanifest">\n\n${MINIMAL_MANIFEST_SNIPPET}`
						: MINIMAL_MANIFEST_SNIPPET
				},
				...['name', 'start_url', 'display', 'icon'].map((id) => ({
					id,
					...REQUIRED_META[/** @type {'name' | 'start_url' | 'display' | 'icon'} */ (id)],
					status: /** @type {const} */ ('skipped'),
					summary: skipSummary,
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
					summary: isNoManifest
						? skipSummary
						: 'Fix the manifest response first to check optional icon, id, and richer install sheet fields.',
					why: 'These optional manifest fields polish your icon on Android and enable Chrome’s richer install sheet.',
					fix: isNoManifest
						? 'Once a manifest link is present in the HTML, use Check again to inspect every recommendation.'
						: 'Once your manifest returns valid JSON, use Check again to inspect every recommendation.'
				}
			]
			return {
				...base,
				outcome: isNoManifest ? /** @type {const} */ ('no_manifest') : /** @type {const} */ ('not_installable'),
				reason,
				displayName: metaTitle || domain,
				description: metaDescription,
				headline: isNoManifest
					? 'We found no manifest link in the HTML we received'
					: 'Manifest response we received is not valid JSON',
				summary: isNoManifest
					? 'We do not run JavaScript, so a manifest added by scripts or hidden by bot protection will not appear here. Confirm in Chrome DevTools → Application → Manifest.'
					: 'We found a manifest link, but the file we received was not valid JSON. Chrome and Edge need valid JSON for an automatic install prompt; if the manifest URL is gated by bot protection or login, confirm it in Chrome DevTools → Application → Manifest. Visitors can still install this site manually from the browser menu.',
				requiredChecks,
				recommendations,
				failedRequiredCount: requiredChecks.filter((c) => c.status === 'fail').length,
				passedRequiredCount: requiredChecks.filter((c) => c.status === 'pass').length
			}
		}

		const httpStatus =
			typeof record?.httpStatus === 'number' &&
			Number.isInteger(record.httpStatus) &&
			record.httpStatus >= 400 &&
			record.httpStatus <= 599
				? record.httpStatus
				: null
		let [headline, detail] = COULD_NOT_CHECK_REASONS[reason] || COULD_NOT_CHECK_REASONS.upstream_error
		if (reason === 'http_error' && (httpStatus === 404 || httpStatus === 410)) {
			headline = `Page not found (HTTP ${httpStatus})`
			detail =
				'The server reported that this page does not exist. Check the address and path for typos, or try the site’s homepage instead.'
		} else if (reason === 'http_error' && httpStatus !== null && httpStatus >= 500) {
			headline = `This site returned an HTTP ${httpStatus} error`
			detail = `The server responded with HTTP ${httpStatus} when we requested this page, so we could not read its manifest. Try again in a moment, or check whether the site is reachable in your browser.`
		} else if (reason === 'http_error' && httpStatus !== null) {
			headline = `This site returned an HTTP ${httpStatus} error`
			detail = `The server responded with HTTP ${httpStatus} when we requested this page, so we could not read its manifest. Visitors can still open the site in their browser and install it manually from the browser menu.`
		} else if (reason === 'rate_limited' && base.retryAfterSeconds > 0) {
			const unit = base.retryAfterSeconds === 1 ? 'second' : 'seconds'
			headline = `Wait ${base.retryAfterSeconds} ${unit} before checking another page on ${domain || 'this site'}`
			detail = `To avoid flooding ${domain || 'this website'}, we allow a short burst of pages and then pause briefly. Wait about ${base.retryAfterSeconds} ${unit} and select Check again.`
		}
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
	const displayMode = sanitizeText(manifest.effectiveDisplay || manifest.display, 40)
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
				: 'Neither "name" nor "short_name" is set in the manifest we fetched.'
		},
		{
			id: 'start_url',
			...REQUIRED_META.start_url,
			status: checks.hasValidStartUrl ? 'pass' : 'fail',
			summary: checks.hasValidStartUrl
				? 'Manifest specifies a valid start_url on the same origin.'
				: 'Missing or cross-origin "start_url" in the manifest we fetched.'
		},
		{
			id: 'display',
			...REQUIRED_META.display,
			status: checks.hasInstallableDisplay ? 'pass' : 'fail',
			summary: checks.hasInstallableDisplay
				? `Display mode resolves to an app-like mode (${displayMode || 'standalone'}).`
				: `Effective display mode in the manifest we fetched is "${displayMode || 'browser'}", which opens as a regular browser tab.`
		},
		{
			id: 'icon',
			...REQUIRED_META.icon,
			status: checks.hasInstallableIcon ? 'pass' : 'fail',
			summary: checks.hasInstallableIcon
				? `Found a square PNG, SVG, or WebP icon ≥144×144 px with purpose "any" (${iconCount} icon${iconCount === 1 ? '' : 's'} declared).`
				: 'No square PNG, SVG (sizes="any"), or WebP icon ≥144×144 px with purpose "any" was declared in the manifest we fetched.'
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
			why: 'Both web.dev and MDN ask for 192×192 px and 512×512 px square icons to keep app icons sharp across launchers and splash screens.',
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
	const preferRelatedApplications = Boolean(manifest.preferRelatedApplications)
	const prefersRelatedAndroidApp = Boolean(checks.prefersRelatedAndroidApp)
	const prefersRelatedDesktopApp = Boolean(checks.prefersRelatedDesktopApp)
	const hasPlatformStorePreference = prefersRelatedAndroidApp || prefersRelatedDesktopApp

	if (hasPlatformStorePreference) {
		recommendations.unshift({
			id: 'prefer_related_applications',
			label: 'prefer_related_applications and store apps',
			status: 'improve',
			summary: prefersRelatedAndroidApp
				? 'Sets prefer_related_applications: true with a Google Play entry in related_applications.'
				: 'Sets prefer_related_applications: true with a Chrome Web Store entry in related_applications.',
			why: 'Chromium suppresses automatic web app prompts when prefer_related_applications is true and a listed app is on a supported platform (Google Play on Android; Chrome Web Store on desktop).',
			fix: 'Remove "prefer_related_applications" or set it to false if you want Chrome to promote the web app instead of the store app.',
			code: '"prefer_related_applications": false'
		})
	}

	/** @type {PlatformResult[]} */
	const platformResults =
		installable && hasPlatformStorePreference
			? [
					{
						platform: 'Desktop (Chrome & Edge)',
						badge: prefersRelatedDesktopApp ? 'May prefer Chrome Web Store app' : 'Automatic prompt ready',
						tone: prefersRelatedDesktopApp ? 'warn' : 'pass',
						detail: prefersRelatedDesktopApp
							? 'prefer_related_applications: true with a Chrome Web Store entry stops desktop Chrome from promoting the web app automatically.'
							: 'Meets desktop manifest criteria. A Google Play entry does not block desktop Chrome on Windows, macOS, or Linux (ChromeOS with Play Store enabled may still prefer the Android app).'
					},
					{
						platform: 'Android (Chrome)',
						badge: prefersRelatedAndroidApp ? 'May offer Play Store app instead' : 'Automatic prompt ready',
						tone: prefersRelatedAndroidApp ? 'warn' : 'pass',
						detail: prefersRelatedAndroidApp
							? 'prefer_related_applications: true with a Google Play entry causes Android Chrome to stop automatic web app promotion and may offer the Play Store app instead.'
							: 'Meets Android manifest criteria (no Google Play app is listed in related_applications).'
					}
				]
			: []

	const failedRequiredCount = requiredChecks.filter((c) => c.status === 'fail').length
	const outcome = !installable
		? /** @type {const} */ ('not_installable')
		: hasPlatformStorePreference
			? /** @type {const} */ ('platform_limited')
			: /** @type {const} */ ('installable')

	let headline = 'Missing criteria for Chrome & Edge install prompts'
	let summary = `${displayName} has a manifest, but ${failedRequiredCount} required ${failedRequiredCount === 1 ? 'check needs' : 'checks need'} fixing before Chrome and Edge show an automatic install prompt. Visitors can still install it manually from the browser menu.`
	/** @type {string | null} */
	let badgeLabel = null

	if (outcome === 'installable') {
		headline = 'Meets Chrome & Edge install prompt criteria'
		summary = `${displayName} meets the manifest criteria for Chrome and Edge to show an automatic install prompt (once Chrome’s user engagement criteria are met).`
	} else if (outcome === 'platform_limited') {
		if (prefersRelatedAndroidApp && !prefersRelatedDesktopApp) {
			badgeLabel = 'Desktop ready · Android store app'
			headline = 'Ready on desktop · Android Chrome may offer the store app instead'
			summary = `${displayName} meets the manifest criteria on desktop Chrome and Edge. On Android, prefer_related_applications: true with a Google Play app causes Chrome to suppress the automatic web app prompt and may offer the Play Store app instead.`
		} else if (!prefersRelatedAndroidApp && prefersRelatedDesktopApp) {
			badgeLabel = 'Android ready · Desktop store app'
			headline = 'Ready on Android · Desktop Chrome prefers the store app'
			summary = `${displayName} meets the manifest criteria on Android Chrome. On desktop, prefer_related_applications: true with a Chrome Web Store entry suppresses the automatic web app prompt.`
		} else {
			badgeLabel = 'Store app preferred'
			headline = 'Meets manifest criteria · Chrome prefers listed store apps'
			summary = `${displayName} meets the web app manifest criteria, but prefer_related_applications: true lists supported store apps, so Chrome suppresses the automatic web app prompt and may offer the store app instead.`
		}
	}

	return {
		...base,
		outcome,
		badgeLabel,
		reason: null,
		displayName,
		description: sanitizeText(manifest.description || metaDescription, 200),
		displayMode,
		manifestId,
		iconCount,
		screenshotCount: Array.isArray(manifest.screenshots) ? manifest.screenshots.length : 0,
		preferRelatedApplications,
		prefersRelatedAndroidApp,
		prefersRelatedDesktopApp,
		platformResults,
		headline,
		summary,
		requiredChecks,
		recommendations,
		failedRequiredCount,
		passedRequiredCount: requiredChecks.filter((c) => c.status === 'pass').length
	}
}
