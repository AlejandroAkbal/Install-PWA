import assert from 'node:assert/strict'
import test from 'node:test'
import {
	buildSwitchBrowserUrl,
	detectBrowserLabel,
	detectDevice,
	deviceKey,
	deviceKeyForTab,
	getBrowserSwitchNotice,
	needsBrowserSwitch,
	tabForDeviceKey
} from '../../src/lib/device.js'

const WEBKIT = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'

test('Safari on iPhone detects iOS 17/18 (<26), iOS 26 (frozen 18_6/18_7), and iOS 27+', () => {
	const ios17 = `Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) ${WEBKIT} Version/17.6 Mobile/15E148 Safari/604.1`
	const ios18 = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/18.7 Mobile/15E148 Safari/604.1`
	const ios26Frozen = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`
	const ios26Frozen7 = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/26.4 Mobile/15E148 Safari/604.1`
	const ios27Frozen = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/27.0 Mobile/15E148 Safari/604.1`

	assert.equal(detectDevice({ userAgent: ios17 }).iosVersion, 17)
	assert.equal(deviceKey(detectDevice({ userAgent: ios17 })), 'iphone-18')

	assert.equal(detectDevice({ userAgent: ios18 }).iosVersion, 18)
	assert.equal(deviceKey(detectDevice({ userAgent: ios18 })), 'iphone-18')

	assert.equal(detectDevice({ userAgent: ios26Frozen }).iosVersion, 26)
	assert.equal(deviceKey(detectDevice({ userAgent: ios26Frozen })), 'iphone-26')

	assert.equal(detectDevice({ userAgent: ios26Frozen7 }).iosVersion, 26)
	assert.equal(deviceKey(detectDevice({ userAgent: ios26Frozen7 })), 'iphone-26')

	assert.equal(detectDevice({ userAgent: ios27Frozen }).iosVersion, 27)
	assert.equal(deviceKey(detectDevice({ userAgent: ios27Frozen })), 'iphone')
})

test('Third-party iOS browsers (Chrome, Firefox, Edge) use unfrozen OS tokens accurately', () => {
	const chromeIos18 = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${WEBKIT} CriOS/143.0.7499.40 Mobile/15E148 Safari/604.1`
	const chromeIos26 = `Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) ${WEBKIT} CriOS/143.0.7499.40 Mobile/15E148 Safari/604.1`
	const chromeIos27 = `Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X) ${WEBKIT} CriOS/148.0.0.0 Mobile/15E148 Safari/604.1`
	const firefoxIos26 = `Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) ${WEBKIT} FxiOS/136.0 Mobile/15E148 Safari/605.1.15`
	const edgeIos17 = `Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) ${WEBKIT} EdgiOS/130.0.0.0 Mobile/15E148 Safari/605.1.15`

	assert.equal(detectDevice({ userAgent: chromeIos18 }).iosVersion, 18)
	assert.equal(deviceKey(detectDevice({ userAgent: chromeIos18 })), 'iphone-18')

	assert.equal(detectDevice({ userAgent: chromeIos26 }).iosVersion, 26)
	assert.equal(deviceKey(detectDevice({ userAgent: chromeIos26 })), 'iphone-26')

	assert.equal(detectDevice({ userAgent: chromeIos27 }).iosVersion, 27)
	assert.equal(deviceKey(detectDevice({ userAgent: chromeIos27 })), 'iphone')

	assert.equal(detectDevice({ userAgent: firefoxIos26 }).iosVersion, 26)
	assert.equal(deviceKey(detectDevice({ userAgent: firefoxIos26 })), 'iphone-26')

	assert.equal(detectDevice({ userAgent: edgeIos17 }).iosVersion, 17)
	assert.equal(deviceKey(detectDevice({ userAgent: edgeIos17 })), 'iphone-18')
})

test('Frozen 18_6 / 18_7 third-party iOS browsers and WebViews resolve via WebKit feature probes', () => {
	const frozenWebView = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Mobile/15E148 Instagram 350.0.0.0`
	const frozenFirefox = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`

	// Real iOS 18.7 (no Safari 26/27 features)
	assert.equal(
		deviceKey(detectDevice({ userAgent: frozenWebView, features: { webkit26: false, webkit27: false } })),
		'iphone-18'
	)
	// Frozen iOS 26 (Safari 26 features present, Safari 27 absent)
	assert.equal(
		deviceKey(detectDevice({ userAgent: frozenWebView, features: { webkit26: true, webkit27: false } })),
		'iphone-26'
	)
	assert.equal(
		deviceKey(detectDevice({ userAgent: frozenFirefox, features: { webkit26: true, webkit27: false } })),
		'iphone-26'
	)
	// Frozen iOS 27+ (Safari 27 features present)
	assert.equal(
		deviceKey(detectDevice({ userAgent: frozenWebView, features: { webkit26: true, webkit27: true } })),
		'iphone'
	)
	// Ambiguous frozen UA without WebKit runtime falls back to latest iOS ('iphone')
	assert.equal(detectDevice({ userAgent: frozenWebView }).iosVersion, null)
	assert.equal(deviceKey(detectDevice({ userAgent: frozenWebView })), 'iphone')
})

test('iPadOS detection distinguishes <26 (ipad-18) vs 26+ (ipad) in both desktop and mobile UAs', () => {
	const ipadDesktop18 = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/18.6 Safari/605.1.15`
	const ipadDesktop26 = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/26.0 Safari/605.1.15`
	const ipadMobile17 = `Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) ${WEBKIT} CriOS/130.0.0.0 Mobile/15E148 Safari/604.1`
	const ipadMobile26 = `Mozilla/5.0 (iPad; CPU OS 26_1 like Mac OS X) ${WEBKIT} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`

	assert.equal(deviceKey(detectDevice({ userAgent: ipadDesktop18, maxTouchPoints: 5 })), 'ipad-18')
	assert.equal(deviceKey(detectDevice({ userAgent: ipadDesktop26, maxTouchPoints: 5 })), 'ipad')
	assert.equal(deviceKey(detectDevice({ userAgent: ipadMobile17 })), 'ipad-18')
	assert.equal(deviceKey(detectDevice({ userAgent: ipadMobile26 })), 'ipad')
})

test('tab mapping preserves version-specific iPhone and iPad variants on their own tab', () => {
	assert.equal(tabForDeviceKey('iphone-18'), 'iphone')
	assert.equal(tabForDeviceKey('iphone-26'), 'iphone')
	assert.equal(tabForDeviceKey('iphone'), 'iphone')
	assert.equal(tabForDeviceKey('ipad-18'), 'ipad')
	assert.equal(tabForDeviceKey('ipad'), 'ipad')

	assert.equal(deviceKeyForTab('iphone', 'iphone-18'), 'iphone-18')
	assert.equal(deviceKeyForTab('iphone', 'iphone-26'), 'iphone-26')
	assert.equal(deviceKeyForTab('ipad', 'ipad-18'), 'ipad-18')
	assert.equal(deviceKeyForTab('iphone', 'android'), 'iphone')
	assert.equal(deviceKeyForTab('ipad', 'android'), 'ipad')
})

test('Brave and other third-party iOS browsers are detected accurately (never misclassified as Safari)', () => {
	const braveIosTrailing = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1 Brave`
	const braveIosToken = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Brave/1 Mobile/15E148 Safari/604.1`
	const braveIpad = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/26.0 Safari/605.1.15 Brave`
	const maskedNoVersion = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Mobile/15E148 Safari/604.1`
	const realSafari = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`
	const duckDuckGoIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Version/18.6 Mobile/15E148 Safari/604.1 DuckDuckGo/7`
	const operaIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} OPiOS/16.0.14 Mobile/15E148 Safari/9537.53`
	const arcIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Arc/1.30 Mobile/15E148 Safari/604.1`
	const orionIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Orion/1.3 Mobile/15E148 Safari/604.1`
	const vivaldiIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Vivaldi/6.8 Mobile/15E148 Safari/604.1`
	const focusIos = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) ${WEBKIT} Focus/130.0 Mobile/15E148 Safari/605.1.15`

	const dBrave1 = detectDevice({ userAgent: braveIosTrailing })
	assert.equal(dBrave1.os, 'ios')
	assert.equal(dBrave1.browser, 'brave')
	assert.equal(needsBrowserSwitch(dBrave1), true)
	assert.equal(detectBrowserLabel(dBrave1, braveIosTrailing), 'Brave')

	const dBrave2 = detectDevice({ userAgent: braveIosToken })
	assert.equal(dBrave2.browser, 'brave')
	assert.equal(needsBrowserSwitch(dBrave2), true)

	const dBraveIpad = detectDevice({ userAgent: braveIpad, maxTouchPoints: 5 })
	assert.equal(dBraveIpad.isIpad, true)
	assert.equal(dBraveIpad.browser, 'brave')
	assert.equal(needsBrowserSwitch(dBraveIpad), true)
	assert.match(getBrowserSwitchNotice(dBraveIpad, { userAgent: braveIpad })?.body ?? '', /Brave on iPad/)

	// Brave / third-party WKWebView omitting Version/ or injecting WKWebView messageHandlers
	const dNoVer = detectDevice({ userAgent: maskedNoVersion })
	assert.equal(dNoVer.browser, 'other')
	assert.equal(needsBrowserSwitch(dNoVer), true)

	const dHandlers = detectDevice({ userAgent: realSafari, hasMessageHandlers: true })
	assert.equal(dHandlers.browser, 'other')
	assert.equal(needsBrowserSwitch(dHandlers), true)

	const dBraveApi = detectDevice({ userAgent: realSafari, brave: {} })
	assert.equal(dBraveApi.browser, 'brave')
	assert.equal(needsBrowserSwitch(dBraveApi), true)

	// Real Mobile Safari stays clean with no switch banner
	const dRealSafari = detectDevice({ userAgent: realSafari, hasMessageHandlers: false })
	assert.equal(dRealSafari.browser, 'safari')
	assert.equal(needsBrowserSwitch(dRealSafari), false)
	assert.equal(getBrowserSwitchNotice(dRealSafari, { userAgent: realSafari }), null)

	for (const [ua, expectedBrowser] of [
		[duckDuckGoIos, 'duckduckgo'],
		[operaIos, 'opera'],
		[arcIos, 'arc'],
		[orionIos, 'orion'],
		[vivaldiIos, 'vivaldi'],
		[focusIos, 'firefox']
	]) {
		const info = detectDevice({ userAgent: ua })
		assert.equal(info.browser, expectedBrowser, ua)
		assert.equal(needsBrowserSwitch(info), true, ua)
	}

	// Firefox Focus cannot add to Home Screen (treated as unsupported, not share-capable Firefox)
	const dFocus = detectDevice({ userAgent: focusIos })
	const focusNotice = getBrowserSwitchNotice(dFocus, { userAgent: focusIos })
	assert.equal(focusNotice?.kind, 'unsupported')
	assert.match(focusNotice?.body ?? '', /Firefox Focus on iPhone/)
})

test('buildSwitchBrowserUrl builds safe platform-native app-switch URLs and strips debug params', () => {
	const iosBrave = detectDevice({
		userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1 Brave`
	})
	assert.equal(
		buildSwitchBrowserUrl('https://www.installpwa.com/from/r34.app?browser=brave&ref=test', iosBrave),
		'x-safari-https://www.installpwa.com/from/r34.app?ref=test'
	)
	assert.equal(
		buildSwitchBrowserUrl('http://127.0.0.1:19435/from/youtube.com', iosBrave),
		'x-safari-http://127.0.0.1:19435/from/youtube.com'
	)

	const androidIg = detectDevice({
		userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0'
	})
	assert.equal(
		buildSwitchBrowserUrl('https://www.installpwa.com/from/r34.app?inapp=instagram#steps', androidIg),
		'intent://www.installpwa.com/from/r34.app#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwww.installpwa.com%2Ffrom%2Fr34.app%23steps;end'
	)

	const macFirefox = detectDevice({
		userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0'
	})
	assert.equal(needsBrowserSwitch(macFirefox), true)
	assert.equal(deviceKey(macFirefox), 'mac-safari')
	assert.equal(buildSwitchBrowserUrl('https://youtube.com/', macFirefox), 'x-safari-https://youtube.com/')

	const linuxFirefox = detectDevice({
		userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0'
	})
	assert.equal(needsBrowserSwitch(linuxFirefox), true)
	assert.equal(buildSwitchBrowserUrl('https://youtube.com/', linuxFirefox), null)

	// Rejects unsafe schemes and malformed URLs
	assert.equal(buildSwitchBrowserUrl('javascript:alert(1)', iosBrave), null)
	assert.equal(buildSwitchBrowserUrl('data:text/html,hi', iosBrave), null)
	assert.equal(buildSwitchBrowserUrl('not a url', iosBrave), null)
})
