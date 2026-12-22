/**
 * @typedef {'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'other'} DeviceOs
 * @typedef {'chrome' | 'edge' | 'opera' | 'samsung' | 'firefox' | 'safari' | 'other'} DeviceBrowser
 * @typedef {object} DeviceInfo
 * @property {DeviceOs} os
 * @property {DeviceBrowser} browser
 * @property {boolean} isWebView
 * @property {0 | 1 | 2} tab 0 = Android, 1 = iOS / iPadOS, 2 = Desktop
 */

/**
 * Pure OS, browser, and in-app WebView detector.
 * Defaults to Android (tab 0) when no user agent is available (SSR) so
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

	/** @type {0 | 1 | 2} */
	const tab = os === 'ios' ? 1 : os === 'macos' || os === 'windows' || os === 'linux' ? 2 : 0

	return { os, browser, isWebView, tab }
}

/**
 * Map detected device info to the CSS/DOM device key.
 * @param {DeviceInfo} device
 * @returns {'android' | 'ios' | 'desktop' | 'mac-safari'}
 */
export function deviceKey(device) {
	if (device.os === 'macos' && device.browser === 'safari') return 'mac-safari'
	if (device.tab === 1) return 'ios'
	if (device.tab === 2) return 'desktop'
	return 'android'
}

/**
 * Map a CSS/DOM device key or radio tab value back to its tab index.
 * @param {string | undefined} key
 * @returns {0 | 1 | 2}
 */
export function tabIndexForDeviceKey(key) {
	if (key === 'ios') return 1
	if (key === 'desktop' || key === 'mac-safari') return 2
	return 0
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
 * Inline <head> boot script derived directly from detectDevice and deviceKey so
 * CSS displays the visitor's own guide, preview, and WebView banner from the
 * first paint, and pre-hydration radio tabs still work if JS bundles fail.
 */
export const DEVICE_INIT_SCRIPT = `(function(){var d=(${detectDevice.toString()})(navigator),k=(${deviceKey.toString()})(d),r=document.documentElement,m=k==='mac-safari',u=false;r.dataset.device=k;if(d.isWebView)r.dataset.webview='1';var sync=function(){if(u)return;var el=document.getElementById('guide-tab-'+(d.tab===1?'ios':d.tab===2?'desktop':'android'));if(el)el.checked=true};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();document.addEventListener('change',function(e){var t=e.target;if(t&&t.classList&&t.classList.contains('guide-radio')&&r.dataset.hydrated!=='1'){u=true;r.dataset.device=t.value==='desktop'&&m?'mac-safari':t.value}})})()`

/**
 * Screenshot and device-cutout assets for the Android, iOS, and Desktop tabs.
 * macOS Safari uses the plain website capture instead of Chrome's install dialog cutout.
 * @param {string} domainUrl
 * @param {DeviceInfo} [device]
 */
export function previewDevices(domainUrl, device) {
	const isMacSafari = device ? deviceKey(device) === 'mac-safari' : false
	return [
		{
			key: 'android',
			forDevices: 'android',
			name: 'Android',
			capture: `https://screenshot.akbal.dev/v1/capture?width=360&height=780&url=${domainUrl}`,
			cutout: '/media/img/android-360x780.png',
			cutoutMarginTop: 82,
			width: 360,
			height: 780
		},
		{
			key: 'ios',
			forDevices: 'ios',
			name: 'iOS',
			capture: `https://screenshot.akbal.dev/v1/capture?width=1024&height=715&url=${domainUrl}`,
			cutout: '/media/img/ios-1024x715.png',
			cutoutMarginTop: 68,
			width: 1024,
			height: 715
		},
		{
			key: 'desktop',
			forDevices: 'desktop mac-safari',
			name: 'Desktop',
			capture: `https://screenshot.akbal.dev/v1/capture?width=1920&height=1080&url=${domainUrl}`,
			cutout: isMacSafari ? null : '/media/img/desktop-1920x1080.png',
			cutoutMarginTop: isMacSafari ? 0 : 83,
			width: 1920,
			height: 1080
		}
	]
}
