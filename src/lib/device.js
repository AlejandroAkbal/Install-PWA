/**
 * @typedef {'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'other'} DeviceOs
 * @typedef {'chrome' | 'edge' | 'opera' | 'samsung' | 'firefox' | 'safari' | 'brave' | 'duckduckgo' | 'vivaldi' | 'arc' | 'orion' | 'other'} DeviceBrowser
 * @typedef {{ webkit26?: boolean, webkit27?: boolean }} DeviceFeatures
 * @typedef {object} DeviceInfo
 * @property {DeviceOs} os
 * @property {DeviceBrowser} browser
 * @property {boolean} isWebView
 * @property {string | null} [inAppName]
 * @property {boolean} isIpad
 * @property {number | null} safariVersion Major Safari version from Version/X when using Safari
 * @property {number | null} iosVersion Detected major iOS/iPadOS version (Safari Version/, unfrozen OS token, or Apple WebKit feature probes)
 */

/**
 * Pure OS, browser, iOS version, and in-app WebView detector.
 * Defaults to Android when no user agent is available (SSR) so
 * edge-cached HTML stays device-safe for the mobile majority.
 * Kept self-contained (no outer references) so DEVICE_INIT_SCRIPT can
 * serialize it directly into <head> for pre-first-paint detection.
 * @param {{ userAgent?: string, maxTouchPoints?: number, platform?: string, vendor?: string, brave?: unknown, hasMessageHandlers?: boolean, features?: DeviceFeatures }} [input]
 * @returns {DeviceInfo}
 */
export function detectDevice(input = {}) {
	const webviewMarkers =
		/Android.*; wv\)|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Twitter|Telegram|Snapchat|Pinterest|LinkedInApp|GSA\//
	const userAgent = typeof input.userAgent === 'string' ? input.userAgent : ''
	const maxTouchPoints = Number(input.maxTouchPoints) || 0
	const platform = typeof input.platform === 'string' ? input.platform : ''
	const vendor = typeof input.vendor === 'string' ? input.vendor : ''

	const isIpadOsDesktop = /Macintosh/i.test(userAgent) && maxTouchPoints > 1

	/** @type {DeviceOs} */
	let os = 'other'
	if (/iPad|iPhone|iPod/i.test(userAgent) || isIpadOsDesktop || (/MacIntel/i.test(platform) && maxTouchPoints > 1)) {
		os = 'ios'
	} else if (/Android/i.test(userAgent)) {
		os = 'android'
	} else if (/Macintosh|Mac OS X/i.test(userAgent)) {
		os = 'macos'
	} else if (/Windows/i.test(userAgent)) {
		os = 'windows'
	} else if (/Linux|CrOS/i.test(userAgent)) {
		os = 'linux'
	}

	const isWebView =
		webviewMarkers.test(userAgent) ||
		(/iPhone|iPad|iPod/i.test(userAgent) && !/Safari\//i.test(userAgent) && /AppleWebKit/i.test(userAgent))

	const win = /** @type {any} */ (typeof window !== 'undefined' ? window : null)
	const hasMessageHandlers =
		typeof input.hasMessageHandlers === 'boolean'
			? input.hasMessageHandlers
			: Boolean(win && win.webkit && win.webkit.messageHandlers)

	/** @type {DeviceBrowser} */
	let browser = 'other'
	if (/\bBrave(?:\/|\b)/i.test(userAgent) || Boolean(input.brave)) {
		browser = 'brave'
	} else if (/EdgiOS\/|EdgA\/|Edg\//i.test(userAgent)) {
		browser = 'edge'
	} else if (/OPiOS\/|OPR\/|OPT\/|Opera/i.test(userAgent)) {
		browser = 'opera'
	} else if (/SamsungBrowser\//i.test(userAgent)) {
		browser = 'samsung'
	} else if (/DuckDuckGo\/|Ddg\//i.test(userAgent)) {
		browser = 'duckduckgo'
	} else if (/Vivaldi\//i.test(userAgent)) {
		browser = 'vivaldi'
	} else if (/\bArc\//i.test(userAgent)) {
		browser = 'arc'
	} else if (/\bOrion\//i.test(userAgent)) {
		browser = 'orion'
	} else if (/Firefox\/|FxiOS\/|Focus\//i.test(userAgent)) {
		browser = 'firefox'
	} else if (/Chrome\/|Chromium\/|CriOS\//i.test(userAgent)) {
		browser = 'chrome'
	} else if (
		/AlohaBrowser\/|Ecosia\/|YaBrowser\/|Whale\/|UCBrowser\/|Puffin\/|MQQBrowser\/|SogouMobileBrowser|Dolphin|Ghostery|Qwant/i.test(
			userAgent
		)
	) {
		browser = 'other'
	} else if (/Safari\//i.test(userAgent)) {
		// Real Safari on iOS/iPadOS always includes Version/X and never injects WKWebView messageHandlers.
		// Third-party iOS browsers (such as Brave with its UA token hidden) omit Version/ or expose messageHandlers.
		if (os === 'ios') {
			if (!isWebView && /Version\/\d+/i.test(userAgent) && !hasMessageHandlers) {
				browser = 'safari'
			}
		} else if (os === 'macos') {
			if (!isWebView && /Version\/\d+/i.test(userAgent)) {
				browser = 'safari'
			}
		} else {
			browser = 'safari'
		}
	}

	const isIpad = os === 'ios' && !/iPhone|iPod/i.test(userAgent)
	const versionMatch = browser === 'safari' ? /Version\/(\d+)/.exec(userAgent) : null
	const safariVersion = versionMatch ? Number(versionMatch[1]) : null

	/** @type {number | null} */
	let iosVersion = null
	if (os === 'ios') {
		if (safariVersion !== null) {
			// In Safari on iOS/iPadOS, Version/X tracks the real OS major version even when the OS token is frozen at 18_6/18_7.
			iosVersion = safariVersion
		} else {
			const osMatch = /(?:iPhone |CPU )OS (\d+)(?:[_.](\d+))?/i.exec(userAgent)
			const uaMajor = osMatch ? Number(osMatch[1]) : null
			const uaMinor = osMatch && osMatch[2] ? Number(osMatch[2]) : 0
			const isFrozenToken = uaMajor === 18 && uaMinor >= 6

			if (uaMajor !== null && !isFrozenToken) {
				// Unfrozen third-party browser / WebView token (e.g. CriOS OS 26_0, OS 27_0, or pre-freeze OS 18_5 and earlier).
				iosVersion = uaMajor
			} else if (input.features) {
				if (input.features.webkit27) iosVersion = 27
				else if (input.features.webkit26) iosVersion = 26
				else iosVersion = uaMajor ?? 18
			} else if (/Apple/i.test(vendor) && typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
				// On real iOS WebKit (all iOS browsers/WebViews report vendor "Apple Computer, Inc."),
				// probe engine capabilities to break Apple's frozen 18_6/18_7 UA token.
				const hasAriaNotify =
					typeof Element !== 'undefined' && Boolean(Element.prototype) && 'ariaNotify' in Element.prototype
				const webkit27 = CSS.supports('appearance', 'base-select') || hasAriaNotify
				const webkit26 = CSS.supports('position-anchor', '--a') || CSS.supports('animation-timeline', 'scroll()')
				if (webkit27) iosVersion = 27
				else if (webkit26) iosVersion = 26
				else iosVersion = uaMajor ?? 18
			}
		}
	}

	return { os, browser, isWebView, isIpad, safariVersion, iosVersion }
}

/**
 * Whether the visitor is in an in-app WebView or a browser that cannot install
 * (or does not match the native install browser for their OS).
 * Kept self-contained so DEVICE_INIT_SCRIPT can serialize it directly into <head>.
 * @param {{ os?: string, browser?: string, isWebView?: boolean }} device
 * @returns {boolean}
 */
export function needsBrowserSwitch(device) {
	if (!device) return false
	if (device.isWebView) return true
	if (device.os === 'ios') return device.browser !== 'safari'
	if (device.os === 'android') return device.browser === 'duckduckgo'
	if (device.os === 'macos' || device.os === 'linux') return device.browser === 'firefox'
	return false
}

/**
 * Detect the human-readable name of an in-app browser from a user-agent string or debug query param.
 * Kept separate from detectDevice() so existing DeviceInfo object-equality tests remain unchanged.
 * @param {string | null | undefined} userAgent
 * @param {string | null | undefined} [debugSlug]
 * @returns {string | null}
 */
export function detectInAppName(userAgent, debugSlug = null) {
	const slug = (debugSlug || '').trim().toLowerCase()
	/** @type {Record<string, string>} */
	const SLUG_LABELS = {
		instagram: 'Instagram',
		tiktok: 'TikTok',
		facebook: 'Facebook',
		messenger: 'Messenger',
		x: 'Twitter',
		twitter: 'Twitter',
		line: 'LINE',
		telegram: 'Telegram',
		snapchat: 'Snapchat',
		linkedin: 'LinkedIn',
		wechat: 'WeChat',
		1: 'Instagram',
		true: 'Instagram'
	}
	if (slug && SLUG_LABELS[slug]) return SLUG_LABELS[slug]
	if (slug) return 'in-app browser'

	const ua = typeof userAgent === 'string' ? userAgent : ''
	if (/Instagram/i.test(ua)) return 'Instagram'
	if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok'
	if (/Messenger/i.test(ua)) return 'Messenger'
	if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook'
	if (/Line\//i.test(ua)) return 'LINE'
	if (/MicroMessenger/i.test(ua)) return 'WeChat'
	if (/Twitter/i.test(ua)) return 'Twitter'
	if (/Telegram/i.test(ua)) return 'Telegram'
	if (/Snapchat/i.test(ua)) return 'Snapchat'
	if (/Pinterest/i.test(ua)) return 'Pinterest'
	if (/LinkedInApp/i.test(ua)) return 'LinkedIn'
	if (/GSA\//i.test(ua)) return 'the Google app'
	return null
}

/**
 * Human-readable browser name for non-Safari/unsupported browser notices and debug previews.
 * @param {Pick<DeviceInfo, 'browser'>} device
 * @param {string | null | undefined} [userAgent]
 * @param {string | null | undefined} [debugBrowser]
 * @returns {string | null}
 */
export function detectBrowserLabel(device, userAgent = '', debugBrowser = null) {
	const slug = (debugBrowser || '').trim().toLowerCase()
	/** @type {Record<string, string>} */
	const LABELS = {
		brave: 'Brave',
		chrome: 'Chrome',
		firefox: 'Firefox',
		focus: 'Firefox Focus',
		edge: 'Edge',
		opera: 'Opera',
		duckduckgo: 'DuckDuckGo',
		ddg: 'DuckDuckGo',
		vivaldi: 'Vivaldi',
		arc: 'Arc',
		orion: 'Orion',
		aloha: 'Aloha',
		ecosia: 'Ecosia',
		yandex: 'Yandex'
	}
	if (slug && LABELS[slug]) return LABELS[slug]
	if (slug) return null

	const ua = typeof userAgent === 'string' ? userAgent : ''
	if (/Focus\//i.test(ua)) return 'Firefox Focus'
	if (/AlohaBrowser\//i.test(ua)) return 'Aloha'
	if (/Ecosia\//i.test(ua)) return 'Ecosia'
	if (/YaBrowser\//i.test(ua)) return 'Yandex'
	if (/Whale\//i.test(ua)) return 'Whale'
	if (/UCBrowser\//i.test(ua)) return 'UC Browser'
	if (/Puffin\//i.test(ua)) return 'Puffin'
	if (/Qwant/i.test(ua)) return 'Qwant'
	if (/Ghostery/i.test(ua)) return 'Ghostery'

	return LABELS[device.browser] ?? null
}

/**
 * Strip preview/debug query params before handing a URL to another browser app.
 * @param {string} rawUrl
 * @returns {URL | null}
 */
function parseSwitchTarget(rawUrl) {
	if (typeof rawUrl !== 'string' || !rawUrl) return null
	try {
		const parsed = new URL(rawUrl)
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
		parsed.searchParams.delete('inapp')
		parsed.searchParams.delete('browser')
		return parsed
	} catch {
		return null
	}
}

/**
 * Build a platform-native URL that switches the visitor into the right browser app:
 * - iOS / iPadOS / macOS -> `x-safari-https://...` (or `x-safari-http://...`)
 * - Android -> `intent://...#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=...;end`
 * Returns `null` when no native browser-switch scheme exists (e.g. Linux/Windows) or input is unsafe.
 * @param {string} targetUrl
 * @param {{ os?: string, browser?: string, isWebView?: boolean }} device
 * @returns {string | null}
 */
export function buildSwitchBrowserUrl(targetUrl, device) {
	const parsed = parseSwitchTarget(targetUrl)
	if (!parsed || !device) return null

	const cleanUrl = parsed.toString()
	const withoutScheme = cleanUrl.slice(parsed.protocol.length + 2)

	if (device.os === 'ios' || device.os === 'macos') {
		const safariScheme = parsed.protocol === 'https:' ? 'x-safari-https' : 'x-safari-http'
		return `${safariScheme}://${withoutScheme}`
	}

	if (device.os === 'android') {
		const scheme = parsed.protocol.slice(0, -1)
		// Strip fragment before #Intent; so a second '#' never breaks Android's Intent.parseUri().
		const intentPath = `${parsed.host}${parsed.pathname}${parsed.search}`
		const fallback = encodeURIComponent(cleanUrl)
		return `intent://${intentPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`
	}

	return null
}

/**
 * Compute copy and target browser for the switch-browser / in-app banner.
 * Returns null when the visitor is already in a browser that can follow the guide directly.
 * @typedef {{
 *   kind: 'inapp' | 'unsupported' | 'other-ios',
 *   targetBrowser: 'Safari' | 'Chrome',
 *   effectiveDevice: DeviceInfo,
 *   sourceName: string | null,
 *   titlePrefix: string,
 *   body: string,
 *   ctaLabel: string,
 *   showHelpLink: boolean
 * }} BrowserSwitchNotice
 *
 * @param {DeviceInfo} device
 * @param {{ userAgent?: string, debugInApp?: string | null, debugBrowser?: string | null }} [options]
 * @returns {BrowserSwitchNotice | null}
 */
export function getBrowserSwitchNotice(device, options = {}) {
	const userAgent = options.userAgent ?? ''
	const debugInApp = (options.debugInApp ?? '').trim() || null
	const debugBrowser = (options.debugBrowser ?? '').trim().toLowerCase() || null

	const isInApp = Boolean(device.isWebView || debugInApp)
	const isDebugBrowser = Boolean(debugBrowser)
	const needsSwitch = isInApp || isDebugBrowser || needsBrowserSwitch(device)
	if (!needsSwitch) return null

	/** @type {DeviceInfo} */
	let effectiveDevice = device
	if (debugBrowser) {
		const [rawBrowser, rawOs] = debugBrowser.split('-')
		/** @type {Record<string, DeviceBrowser>} */
		const DEBUG_BROWSERS = {
			brave: 'brave',
			chrome: 'chrome',
			firefox: 'firefox',
			focus: 'firefox',
			edge: 'edge',
			opera: 'opera',
			duckduckgo: 'duckduckgo',
			ddg: 'duckduckgo',
			vivaldi: 'vivaldi',
			arc: 'arc',
			orion: 'orion',
			other: 'other'
		}
		/** @type {Record<string, DeviceOs>} */
		const DEBUG_OS = {
			ios: 'ios',
			iphone: 'ios',
			ipad: 'ios',
			android: 'android',
			mac: 'macos',
			macos: 'macos',
			linux: 'linux'
		}
		const targetOs = (rawOs && DEBUG_OS[rawOs]) || 'ios'
		effectiveDevice = {
			...device,
			os: targetOs,
			isIpad: rawOs === 'ipad',
			browser: DEBUG_BROWSERS[rawBrowser] ?? 'other',
			isWebView: false
		}
	} else if (debugInApp && device.os !== 'ios' && device.os !== 'android') {
		const lowerInApp = debugInApp.toLowerCase()
		effectiveDevice = {
			...device,
			os: lowerInApp.endsWith('-android') ? 'android' : 'ios',
			isIpad: false,
			isWebView: true
		}
	}

	const cleanDebugBrowser = debugBrowser ? debugBrowser.split('-')[0] : null
	const cleanDebugInApp = debugInApp ? debugInApp.replace(/-android$|-ios$/i, '') : null

	const targetBrowser = effectiveDevice.os === 'ios' || effectiveDevice.os === 'macos' ? 'Safari' : 'Chrome'
	const deviceNoun = effectiveDevice.isIpad
		? 'iPad'
		: effectiveDevice.os === 'ios'
			? 'iPhone'
			: effectiveDevice.os === 'macos'
				? 'Mac'
				: effectiveDevice.os === 'linux'
					? 'Linux'
					: 'Android'

	if (isInApp) {
		const inAppName = detectInAppName(userAgent, cleanDebugInApp)
		return {
			kind: 'inapp',
			targetBrowser,
			effectiveDevice,
			sourceName: inAppName,
			titlePrefix: `Open in ${targetBrowser} to install`,
			body: inAppName
				? `Tap Open in ${targetBrowser}, or ••• in ${inAppName}.`
				: `Open in ${targetBrowser}, or copy this link.`,
			ctaLabel: `Open in ${targetBrowser}`,
			showHelpLink: true
		}
	}

	const browserLabel = detectBrowserLabel(effectiveDevice, userAgent, cleanDebugBrowser)
	const isIosShareCapable =
		effectiveDevice.os === 'ios' &&
		(effectiveDevice.browser === 'chrome' ||
			effectiveDevice.browser === 'edge' ||
			(effectiveDevice.browser === 'firefox' && browserLabel !== 'Firefox Focus'))

	if (isIosShareCapable) {
		return {
			kind: 'other-ios',
			targetBrowser: 'Safari',
			effectiveDevice,
			sourceName: browserLabel,
			titlePrefix: 'Open in Safari to install',
			body: browserLabel
				? `These steps match Safari. Open in Safari from ${browserLabel}.`
				: 'These steps match Safari. Switch to Safari to install.',
			ctaLabel: 'Open in Safari',
			showHelpLink: false
		}
	}

	const cannotInstallMsg =
		effectiveDevice.os === 'linux'
			? `${browserLabel || 'This browser'} on Linux can't install web apps. Copy this link into Chrome.`
			: effectiveDevice.os === 'macos'
				? `${browserLabel || 'This browser'} on Mac can't install web apps. Open in Safari or Chrome.`
				: browserLabel
					? `${browserLabel} on ${deviceNoun} can't add web apps. Switch to ${targetBrowser}.`
					: `This browser can't add web apps on ${deviceNoun}. Switch to ${targetBrowser}.`

	return {
		kind: 'unsupported',
		targetBrowser,
		effectiveDevice,
		sourceName: browserLabel,
		titlePrefix: `Open in ${targetBrowser} to install`,
		body: cannotInstallMsg,
		ctaLabel: `Open in ${targetBrowser}`,
		showHelpLink: false
	}
}

/**
 * Map detected device info to the guide that fits it.
 * @param {DeviceInfo} device
 * @returns {import('$lib/data/devices.js').DeviceKey}
 */
export function deviceKey(device) {
	if (device.isIpad) return device.iosVersion !== null && device.iosVersion < 26 ? 'ipad-18' : 'ipad'
	if (device.os === 'ios') {
		if (device.iosVersion !== null && device.iosVersion < 26) return 'iphone-18'
		if (device.iosVersion === 26) return 'iphone-26'
		return 'iphone'
	}
	if (device.os === 'macos' && (device.browser === 'safari' || device.browser === 'firefox')) return 'mac-safari'
	if (device.os === 'macos' || device.os === 'windows' || device.os === 'linux') return 'desktop'
	return 'android'
}

/**
 * The tab that holds a guide. Each tab key is also the key of its default guide.
 * @param {string | undefined} key
 * @returns {import('$lib/data/devices.js').DeviceTab}
 */
export function tabForDeviceKey(key) {
	if (key === 'iphone' || key === 'iphone-26' || key === 'iphone-18') return 'iphone'
	if (key === 'ipad' || key === 'ipad-18') return 'ipad'
	if (key === 'desktop' || key === 'mac-safari') return 'desktop'
	return 'android'
}

/**
 * The guide behind a tab: the visitor's own variant on their own tab, else the default.
 * @param {import('$lib/data/devices.js').DeviceTab} tab
 * @param {import('$lib/data/devices.js').DeviceKey} ownKey
 * @returns {import('$lib/data/devices.js').DeviceKey}
 */
export function deviceKeyForTab(tab, ownKey) {
	return tabForDeviceKey(ownKey) === tab ? ownKey : tab
}

/**
 * Synchronize root element attributes with detected device state.
 * @param {DeviceInfo} device
 * @param {HTMLElement} [root]
 */
export function syncDeviceDataset(device, root = document.documentElement) {
	root.dataset.device = deviceKey(device)
	if (device.isWebView) root.dataset.webview = '1'
	else delete root.dataset.webview
	if (needsBrowserSwitch(device)) root.dataset.switchBrowser = '1'
	else delete root.dataset.switchBrowser
}

/**
 * Inline <head> boot script derived directly from the functions above so CSS
 * displays the visitor's own guide and browser-switch banner from the first paint, and
 * pre-hydration radio tabs still work if JS bundles fail.
 */
export const DEVICE_INIT_SCRIPT = `(function(){var d=(${detectDevice.toString()})(navigator),k=(${deviceKey.toString()})(d),tab=(${tabForDeviceKey.toString()})(k),sw=(${needsBrowserSwitch.toString()})(d),r=document.documentElement,u=false;r.dataset.device=k;if(d.isWebView)r.dataset.webview='1';if(sw)r.dataset.switchBrowser='1';var sync=function(){if(u)return;var el=document.getElementById('guide-tab-'+tab);if(el)el.checked=true};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();document.addEventListener('change',function(e){var t=e.target;if(t&&t.classList&&t.classList.contains('guide-radio')&&r.dataset.hydrated!=='1'){u=true;r.dataset.device=t.value===tab?k:t.value}})})()`
