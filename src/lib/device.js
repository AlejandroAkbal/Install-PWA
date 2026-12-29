/**
 * @typedef {'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'other'} DeviceOs
 * @typedef {'chrome' | 'edge' | 'opera' | 'samsung' | 'firefox' | 'safari' | 'other'} DeviceBrowser
 * @typedef {object} DeviceInfo
 * @property {DeviceOs} os
 * @property {DeviceBrowser} browser
 * @property {boolean} isWebView
 * @property {boolean} isIpad
 * @property {number | null} safariVersion Major Safari version, which equals the iOS version since iOS 26
 */

/**
 * Pure OS, browser, and in-app WebView detector.
 * Defaults to Android when no user agent is available (SSR) so
 * edge-cached HTML stays device-safe for the mobile majority.
 * Kept self-contained (no outer references) so DEVICE_INIT_SCRIPT can
 * serialize it directly into <head> for pre-first-paint detection.
 * @param {{ userAgent?: string, maxTouchPoints?: number, platform?: string }} [input]
 * @returns {DeviceInfo}
 */
export function detectDevice(input = {}) {
	const webviewMarkers =
		/Android.*; wv\)|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Twitter|Telegram|Snapchat|Pinterest|LinkedInApp|GSA\//
	const userAgent = typeof input.userAgent === 'string' ? input.userAgent : ''
	const maxTouchPoints = Number(input.maxTouchPoints) || 0
	const platform = typeof input.platform === 'string' ? input.platform : ''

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

	/** @type {DeviceBrowser} */
	let browser = 'other'
	if (/EdgiOS\/|EdgA\/|Edg\//i.test(userAgent)) {
		browser = 'edge'
	} else if (/OPR\/|OPT\/|Opera/i.test(userAgent)) {
		browser = 'opera'
	} else if (/SamsungBrowser\//i.test(userAgent)) {
		browser = 'samsung'
	} else if (/Firefox\/|FxiOS\//i.test(userAgent)) {
		browser = 'firefox'
	} else if (/Chrome\/|Chromium\/|CriOS\//i.test(userAgent)) {
		browser = 'chrome'
	} else if (/Safari\//i.test(userAgent)) {
		browser = 'safari'
	}

	const isWebView =
		webviewMarkers.test(userAgent) ||
		(/iPhone|iPad|iPod/i.test(userAgent) && !/Safari\//i.test(userAgent) && /AppleWebKit/i.test(userAgent))

	const isIpad = os === 'ios' && !/iPhone|iPod/i.test(userAgent)
	const version = browser === 'safari' ? /Version\/(\d+)/.exec(userAgent) : null

	return { os, browser, isWebView, isIpad, safariVersion: version ? Number(version[1]) : null }
}

/**
 * Map detected device info to the guide that fits it.
 * @param {DeviceInfo} device
 * @returns {import('$lib/data/devices.js').DeviceKey}
 */
export function deviceKey(device) {
	if (device.isIpad) return 'ipad'
	if (device.os === 'ios') return device.safariVersion !== null && device.safariVersion <= 26 ? 'iphone-26' : 'iphone'
	if (device.os === 'macos' && device.browser === 'safari') return 'mac-safari'
	if (device.os === 'macos' || device.os === 'windows' || device.os === 'linux') return 'desktop'
	return 'android'
}

/**
 * The tab that holds a guide. Each tab key is also the key of its default guide.
 * @param {string | undefined} key
 * @returns {import('$lib/data/devices.js').DeviceTab}
 */
export function tabForDeviceKey(key) {
	if (key === 'iphone' || key === 'iphone-26') return 'iphone'
	if (key === 'ipad') return 'ipad'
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
}

/**
 * Inline <head> boot script derived directly from the functions above so CSS
 * displays the visitor's own guide and WebView banner from the first paint, and
 * pre-hydration radio tabs still work if JS bundles fail.
 */
export const DEVICE_INIT_SCRIPT = `(function(){var d=(${detectDevice.toString()})(navigator),k=(${deviceKey.toString()})(d),tab=(${tabForDeviceKey.toString()})(k),r=document.documentElement,u=false;r.dataset.device=k;if(d.isWebView)r.dataset.webview='1';var sync=function(){if(u)return;var el=document.getElementById('guide-tab-'+tab);if(el)el.checked=true};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();document.addEventListener('change',function(e){var t=e.target;if(t&&t.classList&&t.classList.contains('guide-radio')&&r.dataset.hydrated!=='1'){u=true;r.dataset.device=t.value===tab?k:t.value}})})()`
