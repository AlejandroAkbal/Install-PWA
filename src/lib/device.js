/**
 * @typedef {'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'other'} DeviceOs
 * @typedef {'chrome' | 'edge' | 'opera' | 'samsung' | 'firefox' | 'safari' | 'other'} DeviceBrowser
 * @typedef {object} DeviceInfo
 * @property {DeviceOs} os
 * @property {DeviceBrowser} browser
 * @property {boolean} isWebView
 * @property {0 | 1 | 2} tab 0 = Android, 1 = iOS / iPadOS, 2 = Desktop
 */

const WEBVIEW_MARKERS =
	/Android.*; wv\)|FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview|Twitter|Telegram|Snapchat|Pinterest|LinkedInApp|GSA\//

/**
 * Pure OS, browser, and in-app WebView detector.
 * Defaults to Android (tab 0) when no user agent is available (SSR) so
 * edge-cached HTML stays device-safe for the mobile majority.
 * @param {{ userAgent?: string, maxTouchPoints?: number, platform?: string }} [input]
 * @returns {DeviceInfo}
 */
export function detectDevice(input = {}) {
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
		WEBVIEW_MARKERS.test(userAgent) ||
		(/iPhone|iPad|iPod/i.test(userAgent) && !/Safari\//i.test(userAgent) && /AppleWebKit/i.test(userAgent))

	/** @type {0 | 1 | 2} */
	const tab = os === 'ios' ? 1 : os === 'macos' || os === 'windows' || os === 'linux' ? 2 : 0

	return { os, browser, isWebView, tab }
}

/**
 * Screenshot and device-cutout assets for the Android, iOS, and Desktop tabs.
 * macOS Safari uses the plain website capture instead of Chrome's install dialog cutout.
 * @param {string} domainUrl
 * @param {DeviceInfo} [device]
 */
export function previewDevices(domainUrl, device) {
	const isMacSafari = device?.os === 'macos' && device?.browser === 'safari'
	return [
		{
			name: 'Android',
			capture: `https://screenshot.akbal.dev/v1/capture?width=360&height=780&url=${domainUrl}`,
			cutout: '/media/img/android-360x780.png',
			cutoutMarginTop: 82,
			width: 360,
			height: 780
		},
		{
			name: 'iOS',
			capture: `https://screenshot.akbal.dev/v1/capture?width=1024&height=715&url=${domainUrl}`,
			cutout: '/media/img/ios-1024x715.png',
			cutoutMarginTop: 68,
			width: 1024,
			height: 715
		},
		{
			name: 'Desktop',
			capture: `https://screenshot.akbal.dev/v1/capture?width=1920&height=1080&url=${domainUrl}`,
			cutout: isMacSafari ? null : '/media/img/desktop-1920x1080.png',
			cutoutMarginTop: isMacSafari ? 0 : 83,
			width: 1920,
			height: 1080
		}
	]
}
