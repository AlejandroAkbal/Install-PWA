import { expect, test } from '@playwright/test'
import { detectDevice, deviceKey } from '../src/lib/device.js'
import { domainFromUrlInput, normalizeDomain, SITE_ORIGIN } from '../src/lib/domain.js'
import { ALL_VISITORS, assertGuideFits, LONG_DOMAIN, showsPicture, visitorContext, VISITORS } from './helpers/guide.js'
import {
	BASE,
	installClsObserver,
	paintGateStates,
	readSettledCls,
	stubExternal,
	TINY_SVG
} from './helpers/paint-gate.js'

const ANDROID_CHROME = VISITORS.android.ua
const CHROME_WINDOWS = VISITORS.desktop.ua
const IPHONE_SAFARI_26 = VISITORS['iphone-26'].ua
const MAC_SAFARI = VISITORS['mac-safari'].ua
const INSTAGRAM_IOS =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
const INSTAGRAM_ANDROID =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0'
const ANDROID_WEBVIEW =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'

/**
 * The website picture inside the drawn device is loaded and on screen.
 * @param {import('@playwright/test').Page} page
 */
async function assertCaptureVisible(page) {
	const capture = page.locator('.stage .website-capture')
	await expect(capture).toHaveCount(1)
	await expect(capture).toHaveJSProperty('complete', true)
	expect(await capture.evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth)).toBeGreaterThan(0)
	await expect(capture).toBeInViewport()
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {import('./helpers/guide.js').Visitor} visitor
 */
async function assertStepsOf(page, visitor) {
	await expect(page.getByRole('tab', { name: visitor.tab })).toHaveAttribute('aria-selected', 'true')
	const steps = page.locator('.step')
	await expect(steps).toHaveCount(visitor.steps.length)
	for (const [i, words] of visitor.steps.entries()) await expect(steps.nth(i)).toContainText(words)
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function stubClipboard(page) {
	await page.addInitScript(() => {
		const w = /** @type {any} */ (window)
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {
				/** @param {string} text */
				writeText: async (text) => {
					w.__copiedText = text
				}
			}
		})
		Object.defineProperty(navigator, 'share', {
			configurable: true,
			value: undefined
		})
	})
}

test('device detector classifies desktop, iOS, iPadOS, Android, SSR default, and WebViews', () => {
	expect(detectDevice()).toEqual({
		os: 'other',
		browser: 'other',
		isWebView: false,
		isIpad: false,
		safariVersion: null,
		iosVersion: null
	})
	expect(detectDevice({})).toEqual({
		os: 'other',
		browser: 'other',
		isWebView: false,
		isIpad: false,
		safariVersion: null,
		iosVersion: null
	})

	expect(detectDevice({ userAgent: ANDROID_CHROME })).toMatchObject({
		os: 'android',
		browser: 'chrome',
		isWebView: false
	})

	expect(detectDevice({ userAgent: CHROME_WINDOWS })).toMatchObject({
		os: 'windows',
		browser: 'chrome',
		isWebView: false
	})

	const edge =
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'
	expect(detectDevice({ userAgent: edge })).toMatchObject({ browser: 'edge' })

	const opera =
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/125.0.0.0'
	expect(detectDevice({ userAgent: opera })).toMatchObject({ os: 'macos', browser: 'opera' })

	expect(detectDevice({ userAgent: MAC_SAFARI })).toMatchObject({
		os: 'macos',
		browser: 'safari'
	})

	expect(detectDevice({ userAgent: IPHONE_SAFARI_26 })).toMatchObject({
		os: 'ios',
		browser: 'safari'
	})

	expect(detectDevice({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toMatchObject({
		os: 'ios'
	})

	const samsung =
		'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36'
	expect(detectDevice({ userAgent: samsung })).toMatchObject({
		os: 'android',
		browser: 'samsung'
	})

	const androidWebView =
		'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'
	expect(detectDevice({ userAgent: androidWebView })).toMatchObject({
		os: 'android',
		isWebView: true
	})

	expect(detectDevice({ userAgent: INSTAGRAM_IOS })).toMatchObject({
		os: 'ios',
		isWebView: true
	})

	const tablet = { userAgent: VISITORS.ipad.ua, maxTouchPoints: 5 }
	expect(detectDevice(tablet)).toMatchObject({ os: 'ios', isIpad: true, iosVersion: 26 })
	expect(detectDevice({ userAgent: IPHONE_SAFARI_26 })).toMatchObject({
		isIpad: false,
		safariVersion: 26,
		iosVersion: 26
	})
})

test('every visitor gets the guide of their own device', () => {
	const cases = /** @type {const} */ ([
		[undefined, 'android'],
		[VISITORS.iphone.ua, 'iphone'],
		[IPHONE_SAFARI_26, 'iphone-26'],
		[IPHONE_SAFARI_26.replace('OS 26_0', 'OS 18_6'), 'iphone-26'],
		[IPHONE_SAFARI_26.replace('Version/26.0', 'Version/18.5'), 'iphone-18'],
		[IPHONE_SAFARI_26.replace('Version/26.0', 'CriOS/143.0.0.0'), 'iphone-26'],
		[IPHONE_SAFARI_26.replace('OS 26_0', 'OS 27_0').replace('Version/26.0', 'CriOS/148.0.0.0'), 'iphone'],
		[IPHONE_SAFARI_26.replace('OS 26_0', 'OS 18_5').replace('Version/26.0', 'CriOS/143.0.0.0'), 'iphone-18'],
		[INSTAGRAM_IOS, 'iphone-18'],
		[IPHONE_SAFARI_26.replaceAll('iPhone', 'iPad'), 'ipad'],
		[IPHONE_SAFARI_26.replaceAll('iPhone', 'iPad').replace('Version/26.0', 'Version/18.5'), 'ipad-18'],
		[ANDROID_CHROME, 'android'],
		[INSTAGRAM_ANDROID, 'android'],
		[CHROME_WINDOWS, 'desktop'],
		[MAC_SAFARI.replace('Version/18.0', 'Chrome/143.0.0.0'), 'desktop'],
		[MAC_SAFARI, 'mac-safari']
	])
	for (const [userAgent, key] of cases) expect(deviceKey(detectDevice({ userAgent })), userAgent).toBe(key)
	expect(deviceKey(detectDevice({ userAgent: MAC_SAFARI, maxTouchPoints: 5 }))).toBe('ipad-18')
	expect(deviceKey(detectDevice({ userAgent: VISITORS.ipad.ua, maxTouchPoints: 5 }))).toBe('ipad')
})

test('live boot script breaks frozen iOS 18_7 WebKit UA via feature probes without flicker', async ({ browser }) => {
	const frozenWebView =
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
	const cases = [
		{ name: 'real iOS 18.7', webkit26: false, webkit27: false, expectedKey: 'iphone-18', expectedSteps: 3 },
		{ name: 'frozen iOS 26', webkit26: true, webkit27: false, expectedKey: 'iphone-26', expectedSteps: 5 },
		{ name: 'frozen iOS 27', webkit26: true, webkit27: true, expectedKey: 'iphone', expectedSteps: 5 }
	]
	for (const c of cases) {
		const context = await browser.newContext({
			userAgent: frozenWebView,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			hasTouch: true
		})
		await context.addInitScript(
			({ webkit26, webkit27 }) => {
				Object.defineProperty(navigator, 'vendor', { configurable: true, get: () => 'Apple Computer, Inc.' })
				const css = /** @type {any} */ (CSS)
				const origSupports = css.supports.bind(css)
				css.supports = (/** @type {string} */ prop, /** @type {string | undefined} */ val) => {
					if (prop === 'appearance' && val === 'base-select') return webkit27
					if (prop === 'position-anchor' || prop === 'animation-timeline') return webkit26
					return val === undefined ? origSupports(prop) : origSupports(prop, val)
				}
				if (!webkit27 && 'ariaNotify' in Element.prototype) {
					try {
						delete (/** @type {any} */ (Element.prototype).ariaNotify)
					} catch {
						// ignore non-configurable
					}
				}
			},
			{ webkit26: c.webkit26, webkit27: c.webkit27 }
		)
		const page = await context.newPage()
		await stubExternal(page)
		await page.goto(`${BASE}/from/youtube.com`)
		expect(await page.evaluate(() => document.documentElement.dataset.device), c.name).toBe(c.expectedKey)
		await expect(page.locator('.step'), c.name).toHaveCount(c.expectedSteps)
		await context.close()
	}
})

test('domain normalization rejects malformed input and extracts hostnames', () => {
	expect(normalizeDomain('youtube.com')).toBe('youtube.com')
	expect(normalizeDomain('  YouTube.COM. ')).toBe('youtube.com')
	expect(normalizeDomain('https://youtube.com')).toBe('youtube.com')
	expect(normalizeDomain('invalid:domain:test')).toBeNull()
	expect(normalizeDomain('youtube.com/path')).toBeNull()
	expect(normalizeDomain('localhost')).toBeNull()
	expect(normalizeDomain('printer.local')).toBeNull()
	expect(normalizeDomain('service.internal')).toBeNull()
	expect(normalizeDomain('example.home.arpa')).toBeNull()
	expect(normalizeDomain('foo_bar.com')).toBeNull()

	expect(domainFromUrlInput('youtube.com/watch?v=1')).toBe('youtube.com')
	expect(domainFromUrlInput('https://www.youtube.com/watch?v=1')).toBe('www.youtube.com')
	expect(domainFromUrlInput('not a url')).toBeNull()
	expect(domainFromUrlInput('javascript:alert(1)')).toBeNull()
	expect(domainFromUrlInput('')).toBeNull()
})

test('homepage is prerendered with absolute metadata and structured data', async ({ page, request }) => {
	const response = await request.get(`${BASE}/`)
	expect(response.status()).toBe(200)
	const html = await response.text()
	expect(html).not.toContain('sveltekit-prerender')
	expect(html).toContain(`href="${SITE_ORIGIN}/" rel="canonical"`)
	expect(html).toContain(`content="${SITE_ORIGIN}/" property="og:url"`)

	await page.goto(`${BASE}/`)
	await expect(page.locator('h1')).toContainText('Turn any website into an app')

	const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content')
	expect(ogImage).toMatch(/^https:\/\/screenshot\.akbal\.dev\//)
	expect(ogImage).toContain(SITE_ORIGIN)
	expect(ogImage).not.toContain('sveltekit-prerender')

	const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content')
	expect(ogUrl).toBe(`${SITE_ORIGIN}/`)

	const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
	expect(canonical).toBe(`${SITE_ORIGIN}/`)

	const jsonLd = await page.locator('script[type="application/ld+json"]').textContent()
	const structured = JSON.parse(jsonLd ?? '')
	expect(Array.isArray(structured)).toBe(true)
	expect(structured).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				'@type': 'WebSite',
				name: 'Install PWA',
				alternateName: ['InstallPWA', 'installpwa.com'],
				url: `${SITE_ORIGIN}/`
			}),
			expect.objectContaining({
				'@type': 'WebApplication',
				name: 'Install PWA',
				url: `${SITE_ORIGIN}/`,
				offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
			})
		])
	)
	expect(jsonLd).not.toContain('FAQPage')
	expect(jsonLd).not.toContain('HowTo')
})

test('homepage form validates input and accepts bare domains', async ({ page }) => {
	await stubExternal(page)
	await page.goto(`${BASE}/`)

	await page.getByLabel('Website address').fill('not a valid url')
	await page.getByRole('button', { name: 'Show steps' }).click()
	await expect(page.getByRole('alert')).toContainText('Enter a valid website address')
	expect(page.url()).toBe(`${BASE}/`)

	await page.getByLabel('Website address').fill('youtube.com')
	await page.getByRole('button', { name: 'Show steps' }).click()
	await page.waitForURL('**/from/youtube.com')
})

test('robots.txt, favicon.ico, manifest.webmanifest and sitemap.xml are served', async ({ page, request }) => {
	const robots = await request.get(`${BASE}/robots.txt`)
	expect(robots.status()).toBe(200)
	const robotsText = await robots.text()
	expect(robotsText).toContain('User-agent: *')
	expect(robotsText).toContain('Allow: /')
	expect(robotsText).toContain('Sitemap: https://www.installpwa.com/sitemap.xml')
	// One shared group: a crawler with its own group would ignore the rules under `*`.
	const robotsGroups = robotsText.split(/\n\s*\n/).filter((group) => /^User-agent:/im.test(group))
	expect(robotsGroups).toHaveLength(1)
	for (const agent of [
		'Googlebot',
		'Google-Extended',
		'Bingbot',
		'OAI-SearchBot',
		'ChatGPT-User',
		'PerplexityBot',
		'Perplexity-User',
		'Claude-SearchBot',
		'Claude-User',
		'*'
	]) {
		expect(robotsGroups[0].split('\n')).toContain(`User-agent: ${agent}`)
	}
	expect(robotsGroups[0]).toContain('Disallow: /api/\nAllow: /')

	const favicon = await request.get(`${BASE}/favicon.ico`)
	expect(favicon.status()).toBe(200)
	expect((await favicon.body()).length).toBeGreaterThan(100)

	const manifest = await request.get(`${BASE}/manifest.webmanifest`)
	expect(manifest.status()).toBe(200)
	const manifestJson = JSON.parse(await manifest.text())
	expect(manifestJson).toMatchObject({ name: 'Install PWA', start_url: '/', display: 'standalone' })
	expect(manifestJson.icons.length).toBeGreaterThan(0)

	const sitemap = await request.get(`${BASE}/sitemap.xml`)
	expect(sitemap.status()).toBe(200)
	const sitemapXml = await sitemap.text()
	const parserError = await page.evaluate((xml) => {
		const doc = new DOMParser().parseFromString(xml, 'application/xml')
		return doc.querySelector('parsererror')?.textContent ?? null
	}, sitemapXml)
	expect(parserError).toBeNull()
	const locations = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1])
	expect(locations).toContain('https://www.installpwa.com/')
	expect(locations).toContain('https://www.installpwa.com/from/youtube.com')
	expect(locations).toContain('https://www.installpwa.com/from/r34.app')
	expect(locations).toContain('https://www.installpwa.com/from/hentaiporn.app')
	expect(sitemapXml).not.toMatch(/pornhub|xvideos|xnxx|xhamster|rule34|sankaku|kurosearch|r-34/i)
	expect(sitemapXml).not.toMatch(/twitter\.com|debenhams\.com/i)
	const lastmods = [...sitemapXml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((match) => match[1])
	expect(lastmods.length).toBe(locations.length)
	for (const date of lastmods) {
		expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
	}
	expect(new Set(lastmods)).toEqual(new Set(['2026-12-20', '2026-12-22', '2026-12-28', '2026-12-30']))
})

test('invalid domain returns HTTP 400 with no-store and a friendly message', async ({ page, request }) => {
	const response = await request.get(`${BASE}/from/invalid:domain:test`)
	expect(response.status()).toBe(400)
	expect(response.headers()['cache-control']).toContain('no-store')

	const pageResponse = await page.goto(`${BASE}/from/invalid:domain:test`)
	expect(pageResponse?.status()).toBe(400)
	await expect(page.getByText('Invalid website domain')).toBeVisible()

	const embedResponse = await request.get(`${BASE}/from/invalid:domain:test/embed`)
	expect(embedResponse.status()).toBe(400)
})

test('SSR HTML defaults to Android guidance and normalized canonical metadata', async ({ request }) => {
	const guideResponse = await request.get(`${BASE}/from/youtube.com`, {
		headers: { 'user-agent': ANDROID_CHROME }
	})
	expect(guideResponse.status()).toBe(200)
	expect(guideResponse.headers()['cache-control']).toContain('max-age=3600')
	const guideHtml = await guideResponse.text()
	for (const words of ['Install and create shortcut', 'Add to Home Screen', 'Add to Dock']) {
		expect(guideHtml).toContain(words)
	}
	expect(guideHtml, 'website pictures load in the browser, for one device only').not.toContain('/v1/capture?width=360')
	expect(guideHtml).toContain('id="guide-tab-android"')
	expect(guideHtml).toContain('dataset.device')
	expect(guideHtml).toContain(`href="${SITE_ORIGIN}/from/youtube.com" rel="canonical"`)
	expect(guideHtml).toContain(`content="${SITE_ORIGIN}/from/youtube.com" property="og:url"`)

	const iphoneGuideResponse = await request.get(`${BASE}/from/youtube.com`, {
		headers: { 'user-agent': IPHONE_SAFARI_26 }
	})
	expect(iphoneGuideResponse.status()).toBe(200)
	expect(await iphoneGuideResponse.text()).toBe(guideHtml)

	const embedResponse = await request.get(`${BASE}/from/r34.app/embed`, {
		headers: { 'user-agent': ANDROID_CHROME }
	})
	expect(embedResponse.status()).toBe(200)
	expect(embedResponse.headers()['cache-control']).toContain('max-age=3600')
	const embedHtml = await embedResponse.text()
	expect(embedHtml).toContain('Install and create shortcut')
	expect(embedHtml).toContain('Add to Home Screen')
	expect(embedHtml).toContain('id="guide-tab-android"')
	expect(embedHtml).toContain('dataset.device')
})

test('non-canonical domain URLs redirect 301 to normalized lowercase paths', async ({ request }) => {
	const upper = await request.get(`${BASE}/from/EXAMPLE.COM`, { maxRedirects: 0 })
	expect(upper.status()).toBe(301)
	expect(upper.headers()['location']).toBe('/from/example.com')

	const trailingDot = await request.get(`${BASE}/from/youtube.com.`, { maxRedirects: 0 })
	expect(trailingDot.status()).toBe(301)
	expect(trailingDot.headers()['location']).toBe('/from/youtube.com')

	const upperEmbed = await request.get(`${BASE}/from/EXAMPLE.COM/embed`, { maxRedirects: 0 })
	expect(upperEmbed.status()).toBe(301)
	expect(upperEmbed.headers()['location']).toBe('/from/example.com/embed')

	const trailingDotEmbed = await request.get(`${BASE}/from/youtube.com./embed`, { maxRedirects: 0 })
	expect(trailingDotEmbed.status()).toBe(301)
	expect(trailingDotEmbed.headers()['location']).toBe('/from/youtube.com/embed')
})

test('without JavaScript the words do the job and no picture space is left open', async ({ browser }) => {
	for (const { path, viewport } of [
		{ path: '/from/youtube.com', viewport: { width: 390, height: 844 } },
		{ path: '/from/youtube.com/embed', viewport: { width: 390, height: 844 } },
		{ path: '/from/youtube.com', viewport: { width: 1280, height: 800 } }
	]) {
		const context = await browser.newContext({ userAgent: ANDROID_CHROME, viewport, javaScriptEnabled: false })
		const page = await context.newPage()
		/** @type {string[]} */
		const captures = []
		page.on('request', (request) => {
			if (request.url().includes('/v1/capture')) captures.push(request.url())
		})
		await stubExternal(page)

		const response = await page.goto(`${BASE}${path}`)
		expect(response?.status()).toBe(200)
		const visibleSteps = page.locator('.step:visible')
		await expect(visibleSteps).toHaveCount(4)
		await expect(visibleSteps.nth(1)).toContainText('Install and create shortcut')
		await expect(page.locator('.picture')).toBeHidden()
		expect(await page.locator('.steps-pane').innerText()).not.toContain('Add to Home Screen')
		await expect(page.locator('.credit a')).toBeVisible()
		expect(captures).toEqual([])

		await context.close()
	}
})

for (const visitor of ALL_VISITORS) {
	test(`${visitor.key} visitor gets their own steps, picture and low CLS`, async ({ browser }) => {
		const isPhone = ['iphone', 'iphone-26', 'iphone-18', 'android'].includes(visitor.key)
		const context = await visitorContext(browser, visitor, {
			viewport: isPhone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
			isMobile: isPhone,
			hasTouch: visitor.maxTouchPoints > 0
		})
		const page = await context.newPage()
		/** @type {string[]} */
		const errors = []
		page.on('pageerror', (error) => errors.push(error.message))
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/youtube.com`)
		expect(response?.status()).toBe(200)
		await expect(page.locator('h1')).toHaveText('Install youtube.com')
		await expect(page.locator('.open-first:visible')).toHaveText(
			new RegExp(`First, open\\s+youtube\\.com\\s+in ${visitor.browser}`)
		)
		await expect(page.locator('.open-first:visible a')).toHaveAttribute('href', 'https://youtube.com/')
		await assertStepsOf(page, visitor)
		await assertCaptureVisible(page)
		await expect(page.locator('.website-capture')).toHaveAttribute(
			'src',
			`https://screenshot.akbal.dev/v1/capture?${isPhone ? 'width=360&height=780' : 'width=1024&height=715'}&scale=2&url=https://youtube.com/`
		)
		await expect(page).toHaveTitle('Install the youtube.com web app – Install PWA')
		const expectedDescription =
			'How to install youtube.com as an app on iPhone, iPad, Android and computer. Follow the moving picture step by step. No app store and no file to download.'
		await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', expectedDescription)
		await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', expectedDescription)
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/from/youtube.com`)
		await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE_ORIGIN}/from/youtube.com`)
		expect(await page.locator('canvas').count()).toBe(0)
		expect(await page.content()).not.toContain('sveltekit-prerender')

		expect(await readSettledCls(page)).toBeLessThan(0.05)
		expect(errors).toEqual([])
		await context.close()
	})
}

test('a visitor keeps their own variant after a look at another tab', async ({ browser }) => {
	for (const { visitor, other } of [
		{ visitor: VISITORS['mac-safari'], other: VISITORS.android },
		{ visitor: VISITORS['iphone-26'], other: VISITORS.desktop },
		{ visitor: VISITORS['iphone-18'], other: VISITORS.desktop },
		{ visitor: VISITORS['ipad-18'], other: VISITORS.android }
	]) {
		for (const path of ['/from/youtube.com', '/from/r34.app/embed']) {
			const context = await visitorContext(browser, visitor, { viewport: { width: 800, height: 600 } })
			const page = await context.newPage()
			await stubExternal(page)
			await page.goto(`${BASE}${path}`)
			await assertStepsOf(page, visitor)
			await page.getByRole('tab', { name: other.tab }).click()
			await assertStepsOf(page, other)
			await assertCaptureVisible(page)
			await page.getByRole('tab', { name: visitor.tab }).click()
			await assertStepsOf(page, visitor)
			await assertCaptureVisible(page)
			await context.close()
		}
	}
})

test('the embed shows only the guide and one quiet credit link', async ({ browser }) => {
	const context = await visitorContext(browser, VISITORS.desktop, { viewport: { width: 900, height: 800 } })
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/r34.app/embed`)
	expect(response?.status()).toBe(200)
	expect(response?.headers()['cache-control']).toContain('max-age=3600')
	await expect(page.locator('h1')).toHaveText('Install r34.app')
	await assertStepsOf(page, VISITORS.desktop)
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
	for (const absent of ['header', 'footer', 'nav', 'canvas', '.open-first', '.guide-footer']) {
		await expect(page.locator(absent), absent).toHaveCount(0)
	}

	const links = page.locator('a')
	await expect(links).toHaveCount(1)
	await expect(links).toHaveText(/Add this to your site/)
	await expect(links).toHaveAttribute('href', 'https://www.installpwa.com/embed?ref=embed')
	await expect(links).toHaveAttribute('target', '_blank')
	await expect(links).toHaveAttribute('rel', 'noopener nofollow')

	await assertCaptureVisible(page)
	expect(await readSettledCls(page)).toBeLessThan(0.05)
	await context.close()
})

test('a failed website picture leaves a grey page and a missing icon becomes a letter', async ({ page }) => {
	await stubExternal(page, 'abort', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })
	await page.goto(`${BASE}/from/youtube.com/embed`)
	await expect(page.locator('.website-placeholder')).toBeVisible()
	await expect(page.locator('.website-capture')).toHaveCount(0)
	await expect(page.locator('.head > span')).toHaveText('Y')
	await expect(page.locator('.head img')).toHaveCount(0)
	expect(await readSettledCls(page)).toBeLessThan(0.05)
})

test('copy URL gives feedback and Share falls back to clipboard', async ({ page }) => {
	await stubExternal(page)
	await stubClipboard(page)
	/** @type {string[]} */
	const errors = []
	page.on('pageerror', (error) => errors.push(error.message))

	await page.goto(`${BASE}/from/youtube.com`)
	await page.getByRole('button', { name: 'Copy link' }).click()
	await expect(page.getByRole('status').filter({ hasText: 'URL copied to clipboard' })).toBeVisible()
	expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(page.url())

	await page.evaluate(() => {
		const w = /** @type {any} */ (window)
		w.__copiedText = undefined
	})
	await page.getByRole('button', { name: 'Share', exact: true }).click()
	await expect(page.getByRole('status').filter({ hasText: 'Sharing is unavailable here' })).toBeVisible()
	expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(page.url())
	expect(errors).toEqual([])
})

test('in-app WebView shows copy-link banner and fits one viewport', async ({ browser }) => {
	const viewports = [
		{ width: 393, height: 852 },
		{ width: 375, height: 667 },
		{ width: 320, height: 480 }
	]

	for (const viewport of viewports) {
		const context = await browser.newContext({
			userAgent: INSTAGRAM_IOS,
			viewport,
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await stubClipboard(page)
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })
		/** @type {string[]} */
		const errors = []
		page.on('pageerror', (error) => errors.push(error.message))

		await page.goto(`${BASE}/from/youtube.com`)
		await expect(page.getByText('Open in Safari to install youtube.com')).toBeVisible()
		await expect(page.getByRole('link', { name: 'Open in Safari' })).toHaveAttribute('href', /^x-safari-https?:\/\//)
		await expect(page.getByRole('tab', { name: 'iPhone' })).toHaveAttribute('aria-selected', 'true')
		await page.locator('.webview-banner').getByRole('button', { name: 'Copy link' }).click()
		await expect(page.getByText('Link copied to clipboard')).toBeVisible()
		expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(page.url())
		await assertGuideFits(page, {
			mode: 'full',
			banner: true,
			picture: viewport.height >= 568,
			steps: VISITORS['iphone-18'].steps.length
		})
		for (const visitor of [VISITORS['iphone-18'], VISITORS.android, VISITORS.desktop]) {
			await page.getByRole('tab', { name: visitor.tab }).click()
			await assertStepsOf(page, visitor)
			await assertGuideFits(page, {
				mode: 'full',
				banner: true,
				picture: viewport.height >= 568,
				steps: visitor.steps.length
			})
		}
		expect(errors).toEqual([])

		await context.close()
	}
})

/** @typedef {{ width: number, height: number }} Size */

/**
 * Open one page as every visitor and check that the guide fits.
 * @param {import('@playwright/test').Browser} browser
 * @param {string} path
 * @param {Size} viewport
 */
async function assertFitsForAllVisitors(browser, path, viewport) {
	test.setTimeout(60000)
	const mode = path.endsWith('/embed') ? 'embed' : 'full'
	for (const visitor of ALL_VISITORS) {
		const isMobile = viewport.width < 768
		const context = await visitorContext(browser, visitor, { viewport, isMobile, hasTouch: isMobile })
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })
		const response = await page.goto(`${BASE}${path}`)
		expect(response?.status()).toBe(200)
		await assertStepsOf(page, visitor)
		await assertGuideFits(page, {
			mode,
			picture: showsPicture(viewport, mode),
			steps: visitor.steps.length
		})
		expect(await readSettledCls(page), visitor.key).toBeLessThan(0.05)
		await context.close()
	}
}

/** @type {[number, number][]} */
const EMBED_SIZES = [
	[300, 180],
	[300, 440],
	[375, 320],
	[375, 439],
	[375, 667],
	[400, 500],
	[480, 180],
	[480, 250],
	[480, 360],
	[599, 520],
	[600, 180],
	[600, 300],
	[640, 300],
	[640, 560],
	[728, 300],
	[768, 221],
	[800, 600],
	[1280, 720]
]

/** @type {[number, number][]} */
const FULL_SIZES = [
	// Phones and computers
	[320, 568],
	[360, 640],
	[375, 667],
	[393, 852],
	[1280, 720],
	[1280, 800],
	// Phones on their side
	[480, 320],
	[568, 320],
	[600, 320],
	[667, 320],
	[667, 340],
	[667, 375],
	[800, 300],
	[800, 340],
	[844, 390],
	// Around the points where the layout changes
	[320, 320],
	[340, 320],
	[599, 439],
	[599, 440],
	[599, 520],
	[600, 360],
	[620, 700],
	[768, 521],
	[768, 660],
	[1024, 521],
	[1280, 540]
]

// The longest name is the hardest to fit. guide-picture.spec.js repeats this with short names.
for (const [width, height] of EMBED_SIZES) {
	test(`the embed fits ${width}x${height} for every visitor`, async ({ browser }) => {
		await assertFitsForAllVisitors(browser, `/from/${LONG_DOMAIN}/embed`, { width, height })
	})
}
for (const [width, height] of FULL_SIZES) {
	test(`the page fits ${width}x${height} for every visitor`, async ({ browser }) => {
		await assertFitsForAllVisitors(browser, `/from/${LONG_DOMAIN}`, { width, height })
	})
}

for (const { width, height, domain, picture } of [
	{ width: 393, height: 852, domain: 'youtube.com', picture: true },
	{ width: 375, height: 667, domain: 'youtube.com', picture: true },
	{ width: 390, height: 664, domain: 'chromewebstore.google.com', picture: true },
	{ width: 360, height: 740, domain: LONG_DOMAIN, picture: true },
	{ width: 360, height: 640, domain: 'xn--mnchen-3ya.de', picture: true },
	{ width: 320, height: 568, domain: LONG_DOMAIN, picture: true },
	{ width: 768, height: 660, domain: LONG_DOMAIN, picture: true },
	{ width: 540, height: 300, domain: LONG_DOMAIN, picture: false },
	{ width: 480, height: 300, domain: LONG_DOMAIN, picture: false },
	{ width: 320, height: 320, domain: LONG_DOMAIN, picture: false },
	{ width: 320, height: 300, domain: LONG_DOMAIN, picture: false }
]) {
	test(`in-app WebView banner fits ${width}x${height} without layout shift`, async ({ browser }) => {
		for (const { ua, visitor } of [
			{ ua: INSTAGRAM_IOS, visitor: VISITORS['iphone-18'] },
			{ ua: ANDROID_WEBVIEW, visitor: VISITORS.android },
			{ ua: INSTAGRAM_ANDROID, visitor: VISITORS.android }
		]) {
			const context = await browser.newContext({
				userAgent: ua,
				viewport: { width, height },
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/${domain}`)
			expect(response?.status()).toBe(200)
			await assertStepsOf(page, visitor)
			await assertGuideFits(page, { mode: 'full', banner: true, picture, steps: visitor.steps.length })
			expect(await readSettledCls(page)).toBeLessThan(0.05)
			await context.close()
		}
	})
}

test('paint gate holds hydration scripts past slow document delivery until SSR paint completes', async ({
	browser
}) => {
	const context = await browser.newContext({
		userAgent: INSTAGRAM_IOS,
		viewport: { width: 375, height: 667 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true, documentDelayMs: 700 })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/youtube.com`)
	expect(response?.status()).toBe(200)
	await expect(page.locator('.webview-banner')).toBeVisible()
	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	const gate = paintGateStates.get(page)
	expect(gate?.paintObserved).toBe(true)
	expect(gate?.jsReleasedBeforePaint).toBe(false)
	expect(gate?.jsRequestCount ?? 0).toBeGreaterThan(0)

	await context.close()
})

test('keyboard focus inside steps pane survives non-Android hydration', async ({ browser }) => {
	for (const { ua, expectedTab } of [
		{ ua: IPHONE_SAFARI_26, expectedTab: 'iPhone' },
		{ ua: CHROME_WINDOWS, expectedTab: 'Computer' }
	]) {
		const context = await browser.newContext({
			userAgent: ua,
			viewport: { width: 1280, height: 800 }
		})
		const page = await context.newPage()

		/** @type {() => void} */
		let releaseScripts = () => {}
		const scriptsHeld = new Promise((resolve) => {
			releaseScripts = () => resolve(undefined)
		})

		await page.route('**/*', async (route) => {
			const url = route.request().url()
			if (url.startsWith(BASE)) {
				if (new URL(url).pathname.endsWith('.js')) {
					await scriptsHeld
					if (page.isClosed()) return
				}
				return route.continue()
			}
			if (url.startsWith('https://screenshot.akbal.dev/')) {
				return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
			}
			return route.abort()
		})

		const navigation = page.goto(`${BASE}/from/youtube.com`, { waitUntil: 'domcontentloaded' })
		const stepLink = page.locator('.steps-pane a:visible')
		await expect(stepLink).toBeVisible()
		await stepLink.focus()
		expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('youtube.com')

		releaseScripts()
		await navigation
		await expect(page.getByRole('tab', { name: expectedTab })).toHaveAttribute('aria-selected', 'true')
		expect(
			await page.evaluate(() => ({
				tag: document.activeElement?.tagName,
				text: document.activeElement?.textContent?.trim(),
				inSteps: document.activeElement?.closest('.steps-pane') != null
			}))
		).toEqual({ tag: 'A', text: 'youtube.com', inSteps: true })

		await context.close()
	}
})

test('homepage to guide shows in-app WebView banner for Instagram on iPhone and Android', async ({ browser }) => {
	const cases = [
		{
			name: 'Instagram iPhone',
			ua: INSTAGRAM_IOS,
			expectedTab: 'iPhone',
			expectedStep: 'Add to Home Screen',
			expectedCaptureWidth: '360',
			expectedDevice: 'iphone'
		},
		{
			name: 'Instagram Android',
			ua: INSTAGRAM_ANDROID,
			expectedTab: 'Android',
			expectedStep: 'Install and create shortcut',
			expectedCaptureWidth: '360',
			expectedDevice: 'android'
		}
	]

	for (const c of cases) {
		const context = await browser.newContext({
			userAgent: c.ua,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page)
		await stubClipboard(page)

		await page.goto(`${BASE}/`)
		await page.getByLabel('Website address').fill('youtube.com')
		await page.getByRole('button', { name: 'Show steps' }).click()
		await page.waitForURL('**/from/youtube.com')

		const banner = page.locator('.webview-banner')
		await expect(banner, `${c.name}: banner visible after home -> guide`).toBeVisible()
		await expect(banner).toContainText(
			c.expectedTab === 'iPhone' ? 'Open in Safari to install youtube.com' : 'Open in Chrome to install youtube.com'
		)
		await expect(page.getByRole('tab', { name: c.expectedTab })).toHaveAttribute('aria-selected', 'true')
		await expect(page.locator('.steps-pane')).toContainText(c.expectedStep)
		await expect(page.locator('.website-capture')).toHaveAttribute('width', c.expectedCaptureWidth)

		await banner.getByRole('button', { name: 'Copy link' }).click()
		await expect(page.getByText('Link copied to clipboard')).toBeVisible()

		// Guide -> another guide via SvelteKit client navigation
		await page.evaluate(() => {
			const a = document.createElement('a')
			a.id = 'test-spa-guide-link'
			a.href = '/from/paste.photos'
			a.textContent = 'paste.photos'
			a.style.cssText = 'position:fixed;top:0;left:0;z-index:9999'
			document.body.appendChild(a)
		})
		await page.locator('#test-spa-guide-link').click()
		await page.waitForURL('**/from/paste.photos')
		await expect(page.locator('h1')).toHaveText('Install paste.photos')
		await expect(banner, `${c.name}: banner visible after guide -> guide`).toBeVisible()
		await expect(banner).toContainText(
			c.expectedTab === 'iPhone' ? 'Open in Safari to install paste.photos' : 'Open in Chrome to install paste.photos'
		)
		await expect(page.getByText('Link copied to clipboard')).toHaveCount(0)

		// Back -> Forward -> Reload
		await page.goBack()
		await page.waitForURL('**/from/youtube.com')
		await expect(page.locator('h1')).toHaveText('Install youtube.com')
		await expect(banner, `${c.name}: banner visible after back`).toBeVisible()
		await expect(banner).toContainText('youtube.com')

		await page.goForward()
		await page.waitForURL('**/from/paste.photos')
		await expect(page.locator('h1')).toHaveText('Install paste.photos')
		await expect(banner, `${c.name}: banner visible after forward`).toBeVisible()
		await expect(banner).toContainText('paste.photos')

		await page.reload()
		await expect(page.locator('h1')).toHaveText('Install paste.photos')
		await expect(banner, `${c.name}: banner visible after reload`).toBeVisible()
		await expect(banner).toContainText('paste.photos')
		await expect(page.getByRole('tab', { name: c.expectedTab })).toHaveAttribute('aria-selected', 'true')

		await context.close()
	}
})

test('navigation paths preserve guide, tabs, preview, and banner state across iPhone, Android, and Windows', async ({
	browser
}) => {
	const profiles = [
		{
			name: 'iPhone',
			ua: IPHONE_SAFARI_26,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			hasTouch: true,
			expectedTab: 'iPhone',
			expectedStep: 'Add to Home Screen',
			expectedCaptureWidth: '360',
			expectedDevice: 'iphone-26'
		},
		{
			name: 'Android',
			ua: ANDROID_CHROME,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			hasTouch: true,
			expectedTab: 'Android',
			expectedStep: 'Install and create shortcut',
			expectedCaptureWidth: '360',
			expectedDevice: 'android'
		},
		{
			name: 'Windows',
			ua: CHROME_WINDOWS,
			viewport: { width: 1280, height: 800 },
			isMobile: false,
			hasTouch: false,
			expectedTab: 'Computer',
			expectedStep: 'Install icon',
			expectedCaptureWidth: '1024',
			expectedDevice: 'desktop'
		}
	]

	for (const p of profiles) {
		/**
		 * @param {import('@playwright/test').Page} page
		 * @param {string} domain
		 * @param {string} stage
		 */
		const assertGuideState = async (page, domain, stage) => {
			await expect(page.locator('h1'), `${p.name} ${stage}: h1`).toHaveText(`Install ${domain}`)
			await expect(page.locator('.open-first a'), `${p.name} ${stage}: website link`).toHaveAttribute(
				'href',
				`https://${domain}/`
			)
			await expect(page.getByRole('tab', { name: p.expectedTab }), `${p.name} ${stage}: active tab`).toHaveAttribute(
				'aria-selected',
				'true'
			)
			await expect(page.locator('.steps-pane'), `${p.name} ${stage}: step text`).toContainText(p.expectedStep)
			await expect(page.locator('.website-capture'), `${p.name} ${stage}: preview width`).toHaveAttribute(
				'width',
				p.expectedCaptureWidth
			)
			await expect(page.locator('.website-capture'), `${p.name} ${stage}: preview domain`).toHaveAttribute(
				'src',
				new RegExp(`url=https://${domain.replace(/\./g, '\\.')}/`)
			)
			await assertCaptureVisible(page)
			await expect(page.locator('.webview-banner'), `${p.name} ${stage}: no banner`).toHaveCount(0)
			const attrs = await page.evaluate(() => ({
				device: document.documentElement.dataset.device,
				webview: document.documentElement.dataset.webview ?? null,
				hydrated: document.documentElement.dataset.hydrated
			}))
			expect(attrs, `${p.name} ${stage}: html dataset`).toEqual({
				device: p.expectedDevice,
				webview: null,
				hydrated: '1'
			})
		}

		// 1. Direct load
		const directCtx = await browser.newContext({
			userAgent: p.ua,
			viewport: p.viewport,
			isMobile: p.isMobile,
			hasTouch: p.hasTouch
		})
		const directPage = await directCtx.newPage()
		await stubExternal(directPage)
		await directPage.goto(`${BASE}/from/youtube.com`)
		await assertGuideState(directPage, 'youtube.com', 'direct')
		await directCtx.close()

		// 2. Homepage -> guide -> another guide -> back -> forward -> back to home -> forward -> reload
		const navCtx = await browser.newContext({
			userAgent: p.ua,
			viewport: p.viewport,
			isMobile: p.isMobile,
			hasTouch: p.hasTouch
		})
		const page = await navCtx.newPage()
		await stubExternal(page)

		await page.goto(`${BASE}/`)
		await page.getByLabel('Website address').fill('youtube.com')
		await page.getByRole('button', { name: 'Show steps' }).click()
		await page.waitForURL('**/from/youtube.com')
		await assertGuideState(page, 'youtube.com', 'home->guide')

		// Guide -> another guide via client navigation
		await page.evaluate(() => {
			const a = document.createElement('a')
			a.id = 'test-spa-guide-link'
			a.href = '/from/paste.photos'
			a.textContent = 'paste.photos'
			a.style.cssText = 'position:fixed;top:0;left:0;z-index:9999'
			document.body.appendChild(a)
		})
		await page.locator('#test-spa-guide-link').click()
		await page.waitForURL('**/from/paste.photos')
		await assertGuideState(page, 'paste.photos', 'guide->guide')

		// Back to first guide
		await page.goBack()
		await page.waitForURL('**/from/youtube.com')
		await assertGuideState(page, 'youtube.com', 'back-to-guide')

		// Forward to second guide
		await page.goForward()
		await page.waitForURL('**/from/paste.photos')
		await assertGuideState(page, 'paste.photos', 'forward-to-guide')

		// Back twice to homepage, then forward to guide
		await page.goBack()
		await page.waitForURL('**/from/youtube.com')
		await page.goBack()
		await page.waitForURL(`${BASE}/`)
		await expect(page.locator('h1')).toContainText('Turn any website into an app')

		await page.goForward()
		await page.waitForURL('**/from/youtube.com')
		await assertGuideState(page, 'youtube.com', 'forward-from-home')

		// Reload
		await page.reload()
		await assertGuideState(page, 'youtube.com', 'reload')

		await navCtx.close()
	}
})

test('tabs still switch when external JS bundles fail to load', async ({ browser }) => {
	const cases = [
		{
			name: 'iPhone',
			ua: IPHONE_SAFARI_26,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			initial: 'Add to Home Screen'
		},
		{
			name: 'Windows',
			ua: CHROME_WINDOWS,
			viewport: { width: 1280, height: 800 },
			isMobile: false,
			initial: 'Install icon'
		},
		{
			name: 'Mac Safari',
			ua: MAC_SAFARI,
			viewport: { width: 1280, height: 800 },
			isMobile: false,
			initial: 'Add to Dock'
		}
	]

	for (const c of cases) {
		const context = await browser.newContext({
			userAgent: c.ua,
			viewport: c.viewport,
			isMobile: c.isMobile,
			hasTouch: c.isMobile
		})
		const page = await context.newPage()
		await page.route('**/*', (route) => {
			const url = route.request().url()
			if (url.startsWith(BASE)) {
				if (new URL(url).pathname.endsWith('.js')) return route.abort()
				return route.continue()
			}
			if (url.startsWith('https://screenshot.akbal.dev/')) {
				return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
			}
			return route.abort()
		})

		await page.goto(`${BASE}/from/youtube.com`, { waitUntil: 'domcontentloaded' })
		const visibleSteps = () =>
			page.evaluate(() => {
				const pane = document.querySelector('.steps-pane')
				return pane instanceof HTMLElement ? pane.innerText : ''
			})

		expect(await visibleSteps(), `${c.name}: initial`).toContain(c.initial)

		for (const [label, words] of [
			['Android', 'Install and create shortcut'],
			['iPad', 'Add to Home Screen'],
			['iPhone', c.name === 'iPhone' ? 'More' : 'Page Menu'],
			['Computer', c.name === 'Mac Safari' ? 'Add to Dock' : 'Install icon']
		]) {
			await page.locator('.guide-nojs-tablist label', { hasText: label }).click()
			expect(await visibleSteps(), `${c.name}: switch to ${label}`).toContain(words)
			await expect(page.locator('[data-for]:visible'), `${c.name}: only ${label} is visible`).toHaveCount(1)
		}

		await context.close()
	}
})

test('pre-hydration radio selection and keyboard focus transfer cleanly on hydration', async ({ browser }) => {
	const context = await browser.newContext({
		userAgent: IPHONE_SAFARI_26,
		viewport: { width: 393, height: 852 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()

	/** @type {() => void} */
	let releaseScripts = () => {}
	const scriptsHeld = new Promise((resolve) => {
		releaseScripts = () => resolve(undefined)
	})

	await page.route('**/*', async (route) => {
		const url = route.request().url()
		if (url.startsWith(BASE)) {
			if (new URL(url).pathname.endsWith('.js')) {
				await scriptsHeld
				if (page.isClosed()) return
			}
			return route.continue()
		}
		if (url.startsWith('https://screenshot.akbal.dev/')) {
			return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		return route.abort()
	})

	const navigation = page.goto(`${BASE}/from/youtube.com`, { waitUntil: 'load' })
	await page.waitForSelector('.guide-nojs-tablist label')

	// Select Android before JS bundles hydrate and keep focus on the Android radio input.
	await page.locator('.guide-nojs-tablist label', { hasText: 'Android' }).click()
	await page.locator('#guide-tab-android').focus()

	releaseScripts()
	await navigation

	const androidTab = page.getByRole('tab', { name: 'Android' })
	await expect(androidTab).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('.steps-pane')).toContainText('Install and create shortcut')
	expect(
		await page.evaluate(() => ({
			role: document.activeElement?.getAttribute('role'),
			text: document.activeElement?.textContent?.trim()
		}))
	).toEqual({ role: 'tab', text: 'Android' })

	await context.close()
})

test('Inter var loads and paints on fast visits, is rejected when blocked, and late arrival never shifts desktop or 360px phone layout', async ({
	browser
}) => {
	/** @param {import('@playwright/test').Page} page */
	const hasLoadedInterVar = (page) =>
		page.evaluate(() =>
			Array.from(document.fonts).some(
				(f) =>
					f.family
						.replace(/^['"]|['"]$/g, '')
						.trim()
						.toLowerCase() === 'inter var' && f.status === 'loaded'
			)
		)

	/** @param {import('@playwright/test').CDPSession} cdp */
	const readPaintedFonts = async (cdp) => {
		const { root } = await cdp.send('DOM.getDocument', { depth: 0 })
		const families = new Set()
		for (const selector of ['h1', '.step-text']) {
			const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
			if (!nodeId) continue
			const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
			for (const font of fonts) families.add(font.familyName)
		}
		return Array.from(families)
	}

	// 1. Fast visit: real Inter var loads and paints; blocking .woff2 must fail the exact family check.
	{
		const context = await browser.newContext({
			userAgent: ANDROID_CHROME,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		const cdp = await context.newCDPSession(page)
		await cdp.send('DOM.enable')
		await cdp.send('CSS.enable')
		await stubExternal(page)

		await page.goto(`${BASE}/from/chromewebstore.google.com`, { waitUntil: 'networkidle' })
		await page.evaluate(() => document.fonts.ready)
		expect(await hasLoadedInterVar(page), 'Inter var should load on fast visit').toBe(true)
		const fastFonts = await readPaintedFonts(cdp)
		expect(
			fastFonts.some((name) => name.toLowerCase().includes('inter')),
			`expected Inter platform font on fast visit, got ${JSON.stringify(fastFonts)}`
		).toBe(true)
		await context.close()
	}

	{
		const context = await browser.newContext({
			userAgent: ANDROID_CHROME,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		const cdp = await context.newCDPSession(page)
		await cdp.send('DOM.enable')
		await cdp.send('CSS.enable')
		await page.route('**/*', (route) => {
			const url = route.request().url()
			if (url.startsWith(BASE)) {
				if (new URL(url).pathname.endsWith('.woff2')) return route.abort()
				return route.continue()
			}
			if (url.startsWith('https://screenshot.akbal.dev/')) {
				return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
			}
			return route.abort()
		})

		await page.goto(`${BASE}/from/chromewebstore.google.com`, { waitUntil: 'networkidle' })
		await page.evaluate(() => document.fonts.ready)
		expect(await hasLoadedInterVar(page), 'Inter Fallback must not satisfy Inter var check').toBe(false)
		const blockedFonts = await readPaintedFonts(cdp)
		expect(
			blockedFonts.some((name) => name.toLowerCase().includes('inter')),
			`blocked .woff2 must not paint Inter, got ${JSON.stringify(blockedFonts)}`
		).toBe(false)
		await context.close()
	}

	// 2. Late Inter arrival: measure tabs, preview, steps, and buttons across desktop and 360x640 phone cases.
	const lateCases = [
		{
			label: 'Desktop 768 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 768, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Computer'
		},
		{
			label: 'Desktop 840 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 840, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Computer'
		},
		{
			label: 'Desktop 900 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 900, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Computer'
		},
		{
			label: 'Desktop 1000 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 1000, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Computer'
		},
		{
			label: 'Android 360x640 chromewebstore.google.com',
			ua: ANDROID_CHROME,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true,
			domain: 'chromewebstore.google.com',
			tab: 'Android'
		},
		{
			label: 'Android 360x640 long domain',
			ua: ANDROID_CHROME,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true,
			domain: 'a-very-long-domain-name-for-testing.example.com',
			tab: 'Android'
		},
		{
			label: 'Instagram iPhone 360x640 chromewebstore.google.com',
			ua: INSTAGRAM_IOS,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true,
			domain: 'chromewebstore.google.com',
			tab: 'iPhone'
		},
		{
			label: 'Instagram iPhone 360x640 long domain',
			ua: INSTAGRAM_IOS,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true,
			domain: 'a-very-long-domain-name-for-testing.example.com',
			tab: 'iPhone'
		}
	]

	for (const c of lateCases) {
		const context = await browser.newContext({
			userAgent: c.ua,
			viewport: c.viewport,
			isMobile: c.isMobile,
			hasTouch: c.hasTouch
		})
		const page = await context.newPage()

		/** @type {() => void} */
		let releaseFont = () => {}
		const fontGate = new Promise((resolve) => {
			releaseFont = () => resolve(undefined)
		})
		let fontStatus = 0
		/** @type {() => void} */
		let markFontDone = () => {}
		const fontDone = new Promise((resolve) => {
			markFontDone = () => resolve(undefined)
		})

		page.on('response', (res) => {
			if (res.url().startsWith(BASE) && new URL(res.url()).pathname.endsWith('.woff2')) {
				fontStatus = res.status()
				res.finished().then(markFontDone, markFontDone)
			}
		})

		await page.route('**/*', async (route) => {
			const url = route.request().url()
			if (url.startsWith(BASE)) {
				if (new URL(url).pathname.endsWith('.woff2')) {
					await fontGate
					if (page.isClosed()) return
				}
				return route.continue()
			}
			if (url.startsWith('https://screenshot.akbal.dev/')) {
				return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
			}
			return route.abort()
		})

		await page.goto(`${BASE}/from/${c.domain}`, { waitUntil: 'domcontentloaded' })
		await expect(page.getByRole('tab', { name: c.tab })).toHaveAttribute('aria-selected', 'true')
		await page.waitForTimeout(150)
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

		const readTrackedRects = () =>
			page.evaluate(() => {
				/** @param {Element | null} el */
				const box = (el) => {
					if (!el) return null
					const r = el.getBoundingClientRect()
					if (r.width <= 0 || r.height <= 0) return null
					return { top: r.top, left: r.left, width: r.width, height: r.height }
				}
				/** @type {Record<string, { top: number, left: number, width: number, height: number }>} */
				const out = {}
				document.querySelectorAll('.device-tab').forEach((el, i) => {
					const r = box(el)
					if (r) out[`tab-${i}`] = r
				})
				const previewBox = box(document.querySelector('.picture'))
				if (previewBox) out.preview = previewBox
				document.querySelectorAll('ol > li').forEach((el, i) => {
					const r = box(el)
					if (r) out[`step-${i + 1}`] = r
				})
				Array.from(document.querySelectorAll('main button, .credit a, .guide-footer button'))
					.filter((el) => el.getAttribute('role') !== 'tab')
					.forEach((el, i) => {
						const r = box(el)
						if (r) out[`button-${i}`] = r
					})
				return out
			})

		const before = await readTrackedRects()
		expect(Object.keys(before)).toContain('preview')
		expect(Object.keys(before)).toContain('tab-0')
		expect(Object.keys(before)).toContain('step-1')
		expect(Object.keys(before)).toContain('button-0')

		releaseFont()
		await Promise.race([fontDone, page.waitForTimeout(5000)])
		await page.evaluate(() => document.fonts.ready)
		await page.waitForTimeout(100)
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

		const after = await readTrackedRects()
		expect(fontStatus, `${c.label}: Inter .woff2 request should complete with HTTP 200`).toBe(200)
		expect(Object.keys(after)).toEqual(Object.keys(before))

		let maxDelta = 0
		let worstDetail = ''
		for (const [key, b] of Object.entries(before)) {
			const a = after[key]
			const d = Math.max(
				Math.abs(b.top - a.top),
				Math.abs(b.left - a.left),
				Math.abs(b.width - a.width),
				Math.abs(b.height - a.height)
			)
			if (d > maxDelta) {
				maxDelta = d
				worstDetail = `${key}: top ${b.top.toFixed(1)}->${a.top.toFixed(1)} h ${b.height.toFixed(1)}->${a.height.toFixed(1)} left ${b.left.toFixed(1)}->${a.left.toFixed(1)} w ${b.width.toFixed(1)}->${a.width.toFixed(1)}`
			}
		}
		expect(maxDelta, `${c.label} shifted on late Inter arrival (${worstDetail})`).toBeLessThanOrEqual(2)

		await context.close()
	}
})

test('320x568 Instagram Android long domain shows both copy failures without cutting them', async ({ browser }) => {
	const context = await browser.newContext({
		userAgent: INSTAGRAM_ANDROID,
		viewport: { width: 320, height: 568 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'abort', { waitForPaint: true })
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {
				writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
			}
		})
	})

	const response = await page.goto(`${BASE}/from/a-very-long-domain-name-for-testing.example.com`)
	expect(response?.status()).toBe(200)
	await page.locator('html[data-hydrated="1"]').waitFor()
	await page.locator('.webview-banner').getByRole('button', { name: 'Copy link' }).click()
	await page.locator('.guide-footer').getByRole('button', { name: 'Copy link' }).click()
	await expect(page.locator('.webview-banner-feedback')).toContainText('Could not copy the link')
	await expect(page.locator('.guide-footer-feedback')).toContainText('Could not copy URL')

	await expect(page.locator('.website-placeholder')).toBeAttached()
	const clipped = await page
		.locator('.webview-banner-feedback, .guide-footer-feedback')
		.evaluateAll((lines) => lines.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
	expect(clipped).toEqual([])
	expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

	await context.close()
})

test('pending copy operations started before domain navigation do not show stale feedback on the new guide', async ({
	browser
}) => {
	const context = await browser.newContext({
		userAgent: INSTAGRAM_IOS,
		viewport: { width: 393, height: 852 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page)
	await page.addInitScript(() => {
		const w = /** @type {any} */ (window)
		w.__pendingResolvers = []
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: {
				writeText: () =>
					new Promise((resolve) => {
						w.__pendingResolvers.push(resolve)
					})
			}
		})
		Object.defineProperty(navigator, 'share', {
			configurable: true,
			value: undefined
		})
	})

	await page.goto(`${BASE}/from/youtube.com`)
	await expect(page.locator('h1')).toHaveText('Install youtube.com')

	// Start pending copies from footer Copy link, Share fallback, and WebView banner Copy link.
	await page.locator('.guide-footer').getByRole('button', { name: 'Copy link' }).click()
	await page.getByRole('button', { name: 'Share', exact: true }).click()
	await page.locator('.webview-banner').getByRole('button', { name: 'Copy link' }).click()
	expect(await page.evaluate(() => /** @type {any} */ (window).__pendingResolvers.length)).toBe(3)

	// Navigate to another guide via SvelteKit client navigation before the clipboard promises resolve.
	await page.evaluate(() => {
		const a = document.createElement('a')
		a.id = 'test-spa-stale-copy-link'
		a.href = '/from/paste.photos'
		a.textContent = 'paste.photos'
		document.querySelector('main')?.appendChild(a)
	})
	await page.locator('#test-spa-stale-copy-link').click()
	await page.waitForURL('**/from/paste.photos')
	await expect(page.locator('h1')).toHaveText('Install paste.photos')
	// Prove SPA navigation occurred without destroying the pending promises from youtube.com.
	expect(await page.evaluate(() => /** @type {any} */ (window).__pendingResolvers.length)).toBe(3)

	// Resolve all stale clipboard writes from youtube.com and verify paste.photos stays clean.
	await page.evaluate(async () => {
		const w = /** @type {any} */ (window)
		for (const resolve of w.__pendingResolvers) resolve()
		await new Promise((r) => setTimeout(r, 50))
	})

	expect(await page.locator('.guide-footer-feedback').count()).toBe(0)
	expect(await page.locator('.webview-banner-feedback').count()).toBe(0)

	await context.close()
})

test('Brave on iOS shows Safari switch banner, upgrades links to x-safari-https, and falls back to clipboard if blocked', async ({
	browser
}) => {
	const BRAVE_IOS =
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1 Brave'
	const context = await browser.newContext({
		userAgent: BRAVE_IOS,
		viewport: { width: 393, height: 852 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await stubClipboard(page)
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	await page.goto(`${BASE}/from/youtube.com`)
	expect(await page.evaluate(() => document.documentElement.dataset.switchBrowser)).toBe('1')
	const banner = page.locator('.webview-banner')
	await expect(banner).toBeVisible()
	await expect(banner).toContainText('Open in Safari to install youtube.com')
	await expect(banner).toContainText("Brave on iPhone can't add web apps")

	const switchCta = banner.getByRole('link', { name: 'Open in Safari' })
	await expect(switchCta).toHaveAttribute('href', /^x-safari-https?:\/\/.*\/from\/youtube\.com$/)
	await expect(page.locator('.open-first:visible a')).toHaveAttribute('href', 'x-safari-https://youtube.com/')
	await expect(page.locator('.open-first:visible a')).not.toHaveAttribute('target', '_blank')

	// Viewing another OS tab keeps a normal https link instead of emitting an Android intent on iPhone.
	await page.getByRole('tab', { name: 'Android' }).click()
	await expect(page.locator('.open-first:visible a')).toHaveAttribute('href', 'https://youtube.com/')
	await page.getByRole('tab', { name: 'iPhone' }).click()

	// Exercise blocked-switch fallback: suppress native navigation, click Open in Safari, verify clipboard copy + feedback.
	await switchCta.evaluate((el) => el.addEventListener('click', (e) => e.preventDefault(), { once: true }))
	await switchCta.click()
	await expect(page.locator('.webview-banner-feedback')).toContainText("Didn't open Safari? Link copied", {
		timeout: 4000
	})
	expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(`${BASE}/from/youtube.com`)

	// Control: leaving the page (blur) before the timer fires cancels the fallback and skips clipboard write.
	await page.evaluate(() => {
		const w = /** @type {any} */ (window)
		w.__copiedText = undefined
	})
	await page.goto(`${BASE}/from/paste.photos`)
	const pasteCta = page.locator('.webview-banner').getByRole('link', { name: 'Open in Safari' })
	await pasteCta.evaluate((el) => el.addEventListener('click', (e) => e.preventDefault(), { once: true }))
	await pasteCta.click()
	await page.evaluate(() => window.dispatchEvent(new Event('blur')))
	await page.waitForTimeout(2100)
	expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBeUndefined()
	await expect(page.locator('.webview-banner-feedback')).toHaveCount(0)

	// Embed inside Brave iOS: compact 180px and 240px presets stay uncut (banner hidden); 360px shows compact switch CTA.
	await page.setViewportSize({ width: 300, height: 180 })
	await page.goto(`${BASE}/from/r34.app/embed`)
	await expect(page.locator('.webview-banner')).toBeHidden()
	expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)

	await page.setViewportSize({ width: 360, height: 240 })
	await page.goto(`${BASE}/from/r34.app/embed`)
	await expect(page.locator('.webview-banner')).toBeHidden()
	expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true)

	await page.setViewportSize({ width: 393, height: 360 })
	await page.goto(`${BASE}/from/r34.app/embed`)
	const embedBanner = page.locator('.webview-banner')
	await expect(embedBanner).toBeVisible()
	const embedCta = embedBanner.getByRole('link', { name: 'Open in Safari' })
	await expect(embedCta).toHaveAttribute('href', 'x-safari-https://r34.app/')
	await expect(embedCta).toHaveAttribute('target', '_top')

	await context.close()
})
