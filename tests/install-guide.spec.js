import { expect, test } from '@playwright/test'
import { detectDevice, previewDevices } from '../src/lib/device.js'
import { domainFromUrlInput, normalizeDomain, SITE_ORIGIN } from '../src/lib/domain.js'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const TINY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'

/** @type {WeakMap<import('@playwright/test').Page, { waitForPaint: boolean, paintObserved: boolean, jsReleasedBeforePaint: boolean, jsRequestCount: number, painted: Promise<void> }>} */
const paintGateStates = new WeakMap()

const ANDROID_CHROME =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
const CHROME_WINDOWS =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const IPHONE_SAFARI_26 =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const MAC_SAFARI =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const INSTAGRAM_IOS =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
const INSTAGRAM_ANDROID =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0'

/**
 * Keep tests deterministic: fulfill screenshot requests and block other third parties.
 * When `waitForPaint` is set, hold local script responses until the browser paints
 * the server-rendered HTML (FCP + two animation frames), so hydration-driven
 * layout shifts are always recorded instead of racing first paint.
 * @param {import('@playwright/test').Page} page
 * @param {'fulfill' | 'abort'} [screenshot]
 * @param {{ waitForPaint?: boolean, documentDelayMs?: number }} [options]
 */
async function stubExternal(page, screenshot = 'fulfill', { waitForPaint = false, documentDelayMs = 0 } = {}) {
	const state = {
		waitForPaint,
		paintObserved: false,
		jsReleasedBeforePaint: false,
		jsRequestCount: 0,
		painted: Promise.resolve()
	}
	paintGateStates.set(page, state)

	/** @type {() => void} */
	let resolvePainted = () => {}

	function armPaintGate() {
		state.paintObserved = false
		state.jsReleasedBeforePaint = false
		state.jsRequestCount = 0
		state.painted = new Promise((resolve) => {
			resolvePainted = resolve
		})
	}

	if (waitForPaint) {
		armPaintGate()
		page.once('close', () => resolvePainted())
		await page.exposeFunction('__onSsrPainted', () => {
			state.paintObserved = true
			resolvePainted()
		})
		await page.addInitScript(() => {
			new PerformanceObserver((list) => {
				if (list.getEntriesByName('first-contentful-paint').length > 0) {
					requestAnimationFrame(() => requestAnimationFrame(() => /** @type {any} */ (window).__onSsrPainted?.()))
				}
			}).observe({ type: 'paint', buffered: true })
		})
	}

	await page.route('**/*', async (route) => {
		const url = route.request().url()
		if (url.startsWith(BASE)) {
			if (waitForPaint && route.request().resourceType() === 'document') {
				armPaintGate()
				if (documentDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, documentDelayMs))
			} else if (waitForPaint && new URL(url).pathname.endsWith('.js')) {
				state.jsRequestCount += 1
				await state.painted
				if (page.isClosed()) return
				if (!state.paintObserved) state.jsReleasedBeforePaint = true
			}
			return route.continue()
		}
		if (url.startsWith('https://screenshot.akbal.dev/')) {
			if (screenshot === 'abort') return route.abort()
			return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		return route.abort()
	})
}

/**
 * Record layout shifts. When `ignoreSyntheticMobileInput` is set, exclude only
 * shifts within 500ms of real DOM user input so Playwright's `isMobile`
 * emulation (which sets a synthetic `lastInputTime` during navigation) cannot
 * hide hydration-driven layout shifts within the first 500ms.
 * @param {import('@playwright/test').Page} page
 * @param {{ ignoreSyntheticMobileInput?: boolean }} [options]
 */
async function installClsObserver(page, { ignoreSyntheticMobileInput = false } = {}) {
	await page.addInitScript((useRealInputWindow) => {
		const w = /** @type {any} */ (window)
		w.__cls = 0
		let lastUserInputAt = -Infinity
		if (useRealInputWindow) {
			for (const type of ['pointerdown', 'keydown', 'mousedown', 'touchstart']) {
				window.addEventListener(
					type,
					(event) => {
						lastUserInputAt = event.timeStamp
					},
					{ capture: true, passive: true }
				)
			}
		}
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				const shift = /** @type {any} */ (entry)
				const excluded = useRealInputWindow ? shift.startTime - lastUserInputAt <= 500 : shift.hadRecentInput
				if (!excluded) w.__cls += shift.value
			}
		}).observe({ type: 'layout-shift', buffered: true })
	}, ignoreSyntheticMobileInput)
}

/**
 * Wait until hydration-triggered layout shifts have been recorded, then return
 * the accumulated CLS. Five equal frames after load prove the observer drained.
 * @param {import('@playwright/test').Page} page
 */
async function readSettledCls(page) {
	const gate = paintGateStates.get(page)
	expect(gate?.waitForPaint, 'CLS tests must enable waitForPaint in stubExternal').toBe(true)
	if (gate) await gate.painted
	expect(gate?.paintObserved, 'SSR first-contentful-paint must complete before releasing hydration scripts').toBe(true)
	expect(gate?.jsReleasedBeforePaint, 'hydration scripts must not be released before SSR paint').toBe(false)
	expect(gate?.jsRequestCount ?? 0, 'hydration scripts must be gated on SSR paint').toBeGreaterThan(0)
	return page.evaluate(
		() =>
			new Promise((resolve) => {
				const w = /** @type {any} */ (window)
				let previous = -1
				let stable = 0
				let frames = 0
				const tick = () => {
					frames += 1
					if (document.readyState === 'complete' && w.__cls === previous) stable += 1
					else {
						stable = 0
						previous = w.__cls
					}
					if (stable >= 5 || frames >= 120) return resolve(w.__cls)
					requestAnimationFrame(tick)
				}
				requestAnimationFrame(tick)
			})
	)
}

/**
 * Assert the SSR/client preview capture is visible and opaque, with no loading
 * pulse or skeleton overlay covering it.
 * @param {import('@playwright/test').Page} page
 */
async function assertPreviewImageVisible(page) {
	const image = page.locator('figure img').first()
	await expect(image).toHaveJSProperty('complete', true)
	const metrics = await image.evaluate((element) => {
		const img = /** @type {HTMLImageElement} */ (element)
		const rect = img.getBoundingClientRect()
		const style = getComputedStyle(img)
		const figure = img.closest('figure')
		const frame = figure?.getBoundingClientRect()
		const visible = frame
			? {
					left: Math.max(rect.left, frame.left),
					right: Math.min(rect.right, frame.right),
					top: Math.max(rect.top, frame.top),
					bottom: Math.min(rect.bottom, frame.bottom)
				}
			: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
		const layers = document.elementsFromPoint((visible.left + visible.right) / 2, (visible.top + visible.bottom) / 2)
		const imageIndex = layers.indexOf(img)
		const aboveImage = imageIndex === -1 ? [] : layers.slice(0, imageIndex)
		return {
			complete: img.complete,
			naturalWidth: img.naturalWidth,
			opacity: style.opacity,
			visibility: style.visibility,
			display: style.display,
			width: visible.right - visible.left,
			height: visible.bottom - visible.top,
			loadingOverlays: figure ? figure.querySelectorAll('.animate-pulse, .skeleton, [aria-busy="true"]').length : 0,
			imageInStack: imageIndex !== -1,
			nonDecorativeAboveImage: aboveImage.filter((element) => {
				const layerStyle = getComputedStyle(element)
				return layerStyle.pointerEvents !== 'none' || element.matches('.animate-pulse, .skeleton, [aria-busy="true"]')
			}).length
		}
	})

	expect(metrics.complete, 'preview image should finish loading').toBe(true)
	expect(metrics.naturalWidth, 'preview image should decode with a non-zero width').toBeGreaterThan(0)
	expect(metrics.opacity).toBe('1')
	expect(metrics.visibility).toBe('visible')
	expect(metrics.display).not.toBe('none')
	expect(metrics.width).toBeGreaterThan(0)
	expect(metrics.height).toBeGreaterThan(0)
	expect(metrics.loadingOverlays).toBe(0)
	expect(metrics.imageInStack).toBe(true)
	expect(metrics.nonDecorativeAboveImage).toBe(0)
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
	expect(detectDevice()).toEqual({ os: 'other', browser: 'other', isWebView: false, tab: 0 })
	expect(detectDevice({})).toEqual({ os: 'other', browser: 'other', isWebView: false, tab: 0 })

	expect(detectDevice({ userAgent: ANDROID_CHROME })).toMatchObject({
		os: 'android',
		browser: 'chrome',
		isWebView: false,
		tab: 0
	})

	expect(detectDevice({ userAgent: CHROME_WINDOWS }).tab).toBe(2)
	expect(detectDevice({ userAgent: CHROME_WINDOWS })).toMatchObject({
		os: 'windows',
		browser: 'chrome',
		isWebView: false
	})

	const edge =
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'
	expect(detectDevice({ userAgent: edge })).toMatchObject({ browser: 'edge', tab: 2 })

	const opera =
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/125.0.0.0'
	expect(detectDevice({ userAgent: opera })).toMatchObject({ os: 'macos', browser: 'opera', tab: 2 })

	expect(detectDevice({ userAgent: MAC_SAFARI })).toMatchObject({
		os: 'macos',
		browser: 'safari',
		tab: 2
	})

	expect(detectDevice({ userAgent: IPHONE_SAFARI_26 })).toMatchObject({
		os: 'ios',
		browser: 'safari',
		tab: 1
	})

	expect(detectDevice({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toMatchObject({
		os: 'ios',
		tab: 1
	})

	const samsung =
		'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36'
	expect(detectDevice({ userAgent: samsung })).toMatchObject({
		os: 'android',
		browser: 'samsung',
		tab: 0
	})

	const androidWebView =
		'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'
	expect(detectDevice({ userAgent: androidWebView })).toMatchObject({
		os: 'android',
		isWebView: true
	})

	expect(detectDevice({ userAgent: INSTAGRAM_IOS })).toMatchObject({
		os: 'ios',
		isWebView: true,
		tab: 1
	})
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
	await expect(page.locator('h1')).toContainText('Teach how to')

	const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content')
	expect(ogImage).toMatch(/^https:\/\/screenshot\.akbal\.dev\//)
	expect(ogImage).toContain(SITE_ORIGIN)
	expect(ogImage).not.toContain('sveltekit-prerender')

	const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content')
	expect(ogUrl).toBe(`${SITE_ORIGIN}/`)

	const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
	expect(canonical).toBe(`${SITE_ORIGIN}/`)

	const jsonLd = await page.locator('script[type="application/ld+json"]').textContent()
	expect(JSON.parse(jsonLd ?? '')).toMatchObject({ '@type': 'WebApplication', name: 'Install PWA' })
})

test('homepage form validates input and accepts bare domains', async ({ page }) => {
	await stubExternal(page)
	await page.goto(`${BASE}/`)

	await page.getByLabel('Website URL').fill('not a valid url')
	await page.getByRole('button', { name: 'Create install page' }).click()
	await expect(page.getByRole('alert')).toContainText('Enter a valid website URL')
	expect(page.url()).toBe(`${BASE}/`)

	await page.getByLabel('Website URL').fill('youtube.com')
	await page.getByRole('button', { name: 'Create install page' }).click()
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
	expect(sitemapXml).not.toMatch(/pornhub|xvideos|xnxx|xhamster|r34|rule34|sankaku|kurosearch|r-34/i)
	expect(sitemapXml).not.toMatch(/twitter\.com|debenhams\.com/i)
	const lastmods = [...sitemapXml.matchAll(/<lastmod>(.*?)<\/lastmod>/g)].map((match) => match[1])
	expect(lastmods.length).toBe(locations.length)
	expect(new Set(lastmods)).toEqual(new Set(['2026-12-20']))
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
	expect(guideHtml).toContain('Install App')
	expect(guideHtml).toContain('android-360x780.png')
	expect(guideHtml).toContain('Home Screen')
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
	expect(embedHtml).toContain('Install App')
	expect(embedHtml).toContain('android-360x780.png')
	expect(embedHtml).toContain('Home Screen')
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

test('Android Chrome without JS still renders Android guidance and preview', async ({ browser }) => {
	const context = await browser.newContext({
		userAgent: ANDROID_CHROME,
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
		javaScriptEnabled: false
	})
	const page = await context.newPage()
	await stubExternal(page)

	const guideResponse = await page.goto(`${BASE}/from/youtube.com`)
	expect(guideResponse?.status()).toBe(200)
	await expect(page.locator('li', { hasText: 'Step 1' })).toContainText('in Google Chrome')
	await expect(page.locator('li', { hasText: 'Step 2' })).toContainText('More')
	await expect(page.locator('li', { hasText: 'Step 3' })).toContainText('Install App')
	await expect(page.locator('li', { hasText: 'Done!' })).toContainText('Home Screen')
	await expect(page.locator('figure img').first()).toHaveAttribute('width', '360')
	await expect(page.locator('figure img').first()).toHaveAttribute('height', '780')
	await assertPreviewImageVisible(page)
	await expect(page.getByText('from your Desktop')).toBeHidden()
	expect(await page.locator('.steps-pane').innerText()).not.toContain('from your Desktop')

	const embedResponse = await page.goto(`${BASE}/from/youtube.com/embed`)
	expect(embedResponse?.status()).toBe(200)
	await expect(page.locator('li', { hasText: 'Step 1' })).toContainText('More')
	await expect(page.locator('li', { hasText: 'Step 2' })).toContainText('Install App')
	await expect(page.locator('li', { hasText: 'Done!' })).toContainText('Home Screen')
	await expect(page.locator('figure img').first()).toHaveAttribute('width', '360')
	await expect(page.locator('figure img').first()).toHaveAttribute('height', '780')
	await assertPreviewImageVisible(page)

	await context.close()
})

test('no-JS aborted screenshot shows clean CSS fallback without broken icon or clipped alt text', async ({
	browser
}) => {
	const cases = [
		{ url: `${BASE}/from/youtube.com`, viewport: { width: 390, height: 844 } },
		{ url: `${BASE}/from/youtube.com/embed`, viewport: { width: 600, height: 300 } }
	]

	for (const { url, viewport } of cases) {
		const context = await browser.newContext({
			userAgent: ANDROID_CHROME,
			viewport,
			isMobile: viewport.width < 600,
			hasTouch: viewport.width < 600,
			javaScriptEnabled: false
		})
		const page = await context.newPage()
		await stubExternal(page, 'abort')

		const response = await page.goto(url)
		expect(response?.status()).toBe(200)

		const fallback = await page
			.locator('figure img.preview-capture')
			.first()
			.evaluate((element) => {
				const img = /** @type {HTMLImageElement} */ (element)
				const figure = img.closest('figure')
				const device = img.closest('.preview-device')
				const figRect = figure?.getBoundingClientRect()
				const deviceRect = device?.getBoundingClientRect()
				const imgStyle = getComputedStyle(img)
				const before = getComputedStyle(img, '::before')
				return {
					complete: img.complete,
					naturalWidth: img.naturalWidth,
					imgPosition: imgStyle.position,
					imgPaddingTop: imgStyle.paddingTop,
					imgColor: imgStyle.color,
					beforeContent: before.content,
					beforeTop: before.top,
					beforeWidth: parseFloat(before.width),
					beforeHeight: parseFloat(before.height),
					beforeZIndex: parseInt(before.zIndex, 10),
					figureWidth: figRect ? figRect.width : 0,
					figureHeight: figRect ? figRect.height : 0,
					deviceHeight: deviceRect ? deviceRect.height : 0
				}
			})

		expect(fallback.complete).toBe(true)
		expect(fallback.naturalWidth).toBe(0)
		expect(fallback.imgPosition).toBe('static')
		expect(fallback.imgPaddingTop).toBe('0px')
		expect(fallback.imgColor).toBe('rgba(0, 0, 0, 0)')
		expect(fallback.beforeContent).toContain('Preview unavailable')
		expect(fallback.beforeContent).toContain('youtube.com')
		expect(fallback.beforeWidth).toBeGreaterThanOrEqual(fallback.figureWidth - 2)
		expect(fallback.beforeHeight).toBeGreaterThanOrEqual(fallback.figureHeight - 2)
		if (viewport.height > 420) {
			expect(fallback.beforeTop).toBe('0px')
			expect(fallback.deviceHeight).toBeLessThanOrEqual(fallback.figureHeight + 2)
		}
		expect(fallback.beforeZIndex).toBeGreaterThanOrEqual(10)

		await context.close()
	}
})

test('Android Chrome hydrated gets Android instructions and low CLS', async ({ browser }) => {
	const context = await browser.newContext({
		userAgent: ANDROID_CHROME,
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/youtube.com`)
	expect(response?.status()).toBe(200)
	await expect(page.getByRole('tab', { name: 'Android' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('li', { hasText: 'Step 1' })).toContainText('in Google Chrome')
	await expect(page.locator('li', { hasText: 'Step 2' })).toContainText('More')
	await expect(page.locator('li', { hasText: 'Step 3' })).toContainText('Install App')
	await expect(page.locator('li', { hasText: 'Done!' })).toContainText('Home Screen')
	expect(await page.locator('canvas').count()).toBe(0)
	await assertPreviewImageVisible(page)

	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	await context.close()
})

test('desktop Chrome gets desktop instructions and no canvas', async ({ browser }) => {
	const context = await browser.newContext({ userAgent: CHROME_WINDOWS, viewport: { width: 1280, height: 800 } })
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/youtube.com`)
	expect(response?.status()).toBe(200)
	await expect(page.getByRole('tab', { name: 'Desktop' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.getByText(/Find the.*Install.*button/)).toBeVisible()
	await expect(page.locator('li', { hasText: 'Step 3' })).toContainText('Click Install')
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/from/youtube.com`)
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE_ORIGIN}/from/youtube.com`)
	expect(await page.locator('canvas').count()).toBe(0)
	expect(await page.locator('figure img').count()).toBe(2)
	await assertPreviewImageVisible(page)
	expect(await page.content()).not.toContain('sveltekit-prerender')

	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	await context.close()
})

test('mobile Safari 26 UA gets iOS instructions and low CLS', async ({ browser }) => {
	const context = await browser.newContext({
		userAgent: IPHONE_SAFARI_26,
		viewport: { width: 390, height: 844 },
		deviceScaleFactor: 3,
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/youtube.com`)
	expect(response?.status()).toBe(200)
	await expect(page.getByRole('tab', { name: 'iOS / iPadOS' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('li', { hasText: 'Step 2' })).toContainText('Share')
	await expect(page.locator('li', { hasText: 'Step 3' })).toContainText('Add to Home Screen')
	await expect(page.locator('li', { hasText: 'Done!' })).toContainText('Home Screen')
	await assertPreviewImageVisible(page)

	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	await context.close()
})

test('macOS Safari gets Add to Dock instructions and low CLS', async ({ browser }) => {
	const context = await browser.newContext({ userAgent: MAC_SAFARI, viewport: { width: 1280, height: 800 } })
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	await page.goto(`${BASE}/from/youtube.com`)
	await expect(page.getByRole('tab', { name: 'Desktop' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('li', { hasText: 'Step 3' })).toContainText('Add to Dock')
	await expect(page.locator('li', { hasText: 'Done!' })).toContainText('Applications')
	await assertPreviewImageVisible(page)

	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	await context.close()
})

test('macOS Safari omits Chrome install dialog cutout on full guide and embed previews', async ({ browser }) => {
	const chromeDesktop = previewDevices('https://youtube.com/', detectDevice({ userAgent: CHROME_WINDOWS }))[2]
	expect(chromeDesktop.cutout).toBe('/media/img/desktop-1920x1080.png')
	expect(chromeDesktop.cutoutMarginTop).toBe(83)

	const safariDesktop = previewDevices('https://youtube.com/', detectDevice({ userAgent: MAC_SAFARI }))[2]
	expect(safariDesktop.cutout).toBeNull()
	expect(safariDesktop.cutoutMarginTop).toBe(0)

	for (const { url, viewport } of [
		{ url: `${BASE}/from/youtube.com`, viewport: { width: 1280, height: 800 } },
		{ url: `${BASE}/from/r34.app/embed`, viewport: { width: 800, height: 500 } }
	]) {
		const context = await browser.newContext({ userAgent: MAC_SAFARI, viewport })
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(url)
		expect(response?.status()).toBe(200)
		await expect(page.getByRole('tab', { name: 'Desktop' })).toHaveAttribute('aria-selected', 'true')
		await expect(page.locator('ol')).toContainText('Add to Dock')
		await assertPreviewImageVisible(page)
		expect(await page.locator('figure img').count()).toBe(1)
		expect(await page.locator('figure img[src*="desktop-1920x1080.png"]').count()).toBe(0)
		expect(await page.locator('figure img.preview-capture').evaluate((el) => getComputedStyle(el).marginTop)).toBe(
			'0px'
		)

		await page.getByRole('tab', { name: 'Android' }).click()
		await expect(page.locator('figure img[src*="android-360x780.png"]')).toHaveCount(1)
		await page.getByRole('tab', { name: 'Desktop' }).click()
		await expect(page.locator('figure img')).toHaveCount(1)
		expect(await page.locator('figure img[src*="desktop-1920x1080.png"]').count()).toBe(0)

		const cls = await readSettledCls(page)
		expect(cls).toBeLessThan(0.05)

		await context.close()
	}
})

test('/from/r34.app/embed keeps its compact steps with low CLS and no canvas', async ({ browser }) => {
	const context = await browser.newContext({ userAgent: CHROME_WINDOWS, viewport: { width: 900, height: 800 } })
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/r34.app/embed`)
	expect(response?.status()).toBe(200)
	expect(response?.headers()['cache-control']).toContain('max-age=3600')
	await expect(page.getByRole('tab', { name: 'Desktop' })).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('h1')).toContainText('Install the r34.app app in 2 simple steps')
	expect(await page.locator('canvas').count()).toBe(0)
	expect(await page.locator('h3').allTextContents()).toEqual(['Step 1', 'Step 2', 'Done! ✨'])
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
	expect(await page.locator('header').count()).toBe(0)
	expect(await page.locator('footer').count()).toBe(0)

	await assertPreviewImageVisible(page)
	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)

	await context.close()
})

test('preview falls back gracefully when screenshot fails', async ({ page }) => {
	await stubExternal(page, 'abort', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })
	await page.goto(`${BASE}/from/youtube.com/embed`)
	await expect(page.getByText('Preview unavailable')).toBeVisible()
	await expect(page.getByText(/still install youtube.com/)).toBeVisible()
	const cls = await readSettledCls(page)
	expect(cls).toBeLessThan(0.05)
})

test('copy URL gives feedback and Share falls back to clipboard', async ({ page }) => {
	await stubExternal(page)
	await stubClipboard(page)
	/** @type {string[]} */
	const errors = []
	page.on('pageerror', (error) => errors.push(error.message))

	await page.goto(`${BASE}/from/youtube.com`)
	await page.getByRole('button', { name: 'Copy URL' }).click()
	await expect(page.getByRole('status').filter({ hasText: 'URL copied to clipboard' })).toBeVisible()
	expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(page.url())

	await page.evaluate(() => {
		const w = /** @type {any} */ (window)
		w.__copiedText = undefined
	})
	await page.getByRole('button', { name: 'Share' }).click()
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
		await expect(page.getByText('Open this page in your browser to install youtube.com')).toBeVisible()
		await expect(page.getByRole('tab', { name: 'iOS / iPadOS' })).toHaveAttribute('aria-selected', 'true')
		await page.getByRole('button', { name: 'Copy link' }).click()
		await expect(page.getByText('Link copied to clipboard')).toBeVisible()
		expect(await page.evaluate(() => /** @type {any} */ (window).__copiedText)).toBe(page.url())
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
		await assertSingleViewportFit(page, {
			minStepFontPx: 14,
			expectedRatio: 1024 / 715,
			lastSelector: 'footer',
			footerSelector: 'main > section:last-of-type'
		})
		if (viewport.width === 320 && viewport.height === 480) {
			for (const tab of GUIDE_TABS) {
				await page.getByRole('tab', { name: tab.name }).click()
				await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
				await assertSingleViewportFit(page, {
					minStepFontPx: 14,
					expectedRatio: tab.expectedRatio,
					lastSelector: 'footer',
					footerSelector: 'main > section:last-of-type'
				})
			}
		}
		expect(errors).toEqual([])

		await context.close()
	}
})

const GUIDE_TABS = [
	{ name: 'Android', ua: ANDROID_CHROME, expectedRatio: 360 / 780 },
	{ name: 'iOS / iPadOS', ua: IPHONE_SAFARI_26, expectedRatio: 1024 / 715 },
	{ name: 'Desktop', ua: CHROME_WINDOWS, expectedRatio: 1920 / 1080 }
]

/**
 * Count rendered text lines inside an element, including wrapped inline children.
 * @param {import('@playwright/test').Page} page
 * @param {string} selector
 */
async function countRenderedLines(page, selector) {
	return page
		.locator(selector)
		.first()
		.evaluate((el) => {
			/** @type {{ cy: number, height: number }[]} */
			const lines = []
			/** @param {Node} node */
			const walk = (node) => {
				if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
					const range = document.createRange()
					range.selectNodeContents(node)
					for (const rect of range.getClientRects()) {
						if (rect.width <= 0 || rect.height <= 0) continue
						const cy = (rect.top + rect.bottom) / 2
						const existing = lines.find((line) => Math.abs(line.cy - cy) < Math.max(line.height, rect.height) * 0.5)
						if (existing) existing.height = Math.max(existing.height, rect.height)
						else lines.push({ cy, height: rect.height })
					}
				} else if (node.nodeType === Node.ELEMENT_NODE) {
					for (const child of node.childNodes) walk(child)
				}
			}
			walk(el)
			return lines.length
		})
}

/**
 * Assert vertical bounding boxes of major page bands do not overlap:
 * header, optional banner, title section, tablist, preview/steps/Done,
 * optional guide footer, and optional site footer.
 * @param {import('@playwright/test').Page} page
 * @param {{ sideBySide?: boolean }} [opts]
 */
async function assertNoVerticalCollisions(page, { sideBySide = false } = {}) {
	const check = await page.evaluate(
		({ sideBySide }) => {
			/** @param {Element | null} el */
			const box = (el) => {
				if (!el) return null
				const r = el.getBoundingClientRect()
				if (r.width <= 0 || r.height <= 0) return null
				return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
			}

			const header = box(document.querySelector('header'))
			const banner = box(document.querySelector('.alert-warning'))
			const title = box(document.querySelector('main > section:first-of-type'))
			const tabs = box(document.querySelector('[role="tablist"]'))
			const figure = box(document.querySelector('figure'))
			const stepsSection = box(document.querySelector('section[aria-label="Installation steps"]'))
			const stepItems = Array.from(document.querySelectorAll('ol li')).map(box).filter(Boolean)
			const firstStep = stepItems[0] ?? null
			const lastStep = stepItems[stepItems.length - 1] ?? null
			const guideFooter = box(document.querySelector('section.guide-footer'))
			const pageFooter = box(document.querySelector('footer'))

			/** @type {Array<{ pair: string, overlap: number }>} */
			const pairs = []
			/**
			 * @param {string} pair
			 * @param {{ bottom: number } | null} upper
			 * @param {{ top: number } | null} lower
			 */
			const checkPair = (pair, upper, lower) => {
				if (!upper || !lower) return
				const overlap = upper.bottom - lower.top
				if (overlap > 1) pairs.push({ pair, overlap: Number(overlap.toFixed(2)) })
			}

			checkPair('header->title', header, title)
			checkPair('title->tabs', title, tabs)
			checkPair('tabs->banner', tabs, banner)
			checkPair('tabs->steps', tabs, stepsSection)
			checkPair('tabs->firstStep', tabs, firstStep)
			if (banner) {
				checkPair('banner->guideFooter', banner, guideFooter)
				checkPair('banner->pageFooter', banner, pageFooter)
				if (!sideBySide) {
					checkPair('banner->steps', banner, stepsSection)
					checkPair('banner->firstStep', banner, firstStep)
				}
			}
			if (figure) {
				checkPair('tabs->figure', tabs, figure)
				checkPair('banner->figure', banner, figure)
				if (!sideBySide) {
					checkPair('figure->steps', figure, stepsSection)
					checkPair('figure->firstStep', figure, firstStep)
				}
				checkPair('figure->guideFooter', figure, guideFooter)
				checkPair('figure->pageFooter', figure, pageFooter)
			}
			checkPair('steps->guideFooter', stepsSection, guideFooter)
			checkPair('lastStep->guideFooter', lastStep, guideFooter)
			checkPair('steps->pageFooter', stepsSection, pageFooter)
			checkPair('lastStep->pageFooter', lastStep, pageFooter)
			checkPair('guideFooter->pageFooter', guideFooter, pageFooter)

			return { collisions: pairs }
		},
		{ sideBySide }
	)

	expect(check.collisions, `Vertical collisions: ${JSON.stringify(check.collisions)}`).toEqual([])
}

/**
 * Assert that the rendered page fits within a single viewport without vertical or
 * horizontal overflow, keeps step text legible, and preserves preview proportions.
 * @param {import('@playwright/test').Page} page
 * @param {{
 *   minStepFontPx: number,
 *   expectedRatio: number,
 *   lastSelector: string,
 *   footerSelector?: string,
 *   minFigureWidth?: number,
 *   minFigureHeight?: number,
 *   sideBySide?: boolean,
 *   requireHint?: boolean,
 *   minContentSpanRatio?: number
 * }} opts
 */
async function assertSingleViewportFit(
	page,
	{
		minStepFontPx,
		expectedRatio,
		lastSelector,
		footerSelector,
		minFigureWidth = 80,
		minFigureHeight = 80,
		sideBySide = false,
		requireHint = false,
		minContentSpanRatio
	}
) {
	await assertPreviewImageVisible(page)
	await readSettledCls(page)

	const metrics = await page.evaluate(
		({ lastSelector, footerSelector }) => {
			const doc = document.documentElement
			const lastEl = document.querySelector(lastSelector)
			const footerEl = footerSelector ? document.querySelector(footerSelector) : null
			const lastStep = document.querySelector('ol li:last-child')
			const stepsSection = document.querySelector('section[aria-label="Installation steps"]')
			const figure = document.querySelector('figure')
			const previewDevice = figure?.querySelector('.preview-device')
			const link = document.querySelector('ol a')
			const stepItems = Array.from(document.querySelectorAll('ol li'))
			const stepHint = document.querySelector('ol button')
			const minFontPx = Math.min(
				...stepItems.map((el) => parseFloat(getComputedStyle(el).fontSize)),
				...(stepHint ? [parseFloat(getComputedStyle(stepHint).fontSize)] : [])
			)
			const figRect = figure ? figure.getBoundingClientRect() : null
			const deviceRect = previewDevice ? previewDevice.getBoundingClientRect() : null
			const stepsRect = stepsSection ? stepsSection.getBoundingClientRect() : null
			const hintRect = stepHint ? stepHint.getBoundingClientRect() : null
			return {
				innerWidth: window.innerWidth,
				innerHeight: window.innerHeight,
				scrollWidth: doc.scrollWidth,
				scrollHeight: doc.scrollHeight,
				lastBottom: lastEl ? lastEl.getBoundingClientRect().bottom : Infinity,
				footerBottom: footerEl ? footerEl.getBoundingClientRect().bottom : null,
				lastStepBottom: lastStep ? lastStep.getBoundingClientRect().bottom : Infinity,
				figureWidth: figRect ? figRect.width : 0,
				figureHeight: figRect ? figRect.height : 0,
				figureRight: figRect ? figRect.right : -Infinity,
				figureTop: figRect ? figRect.top : Infinity,
				figureBottom: figRect ? figRect.bottom : Infinity,
				deviceWidth: deviceRect ? deviceRect.width : 0,
				deviceHeight: deviceRect ? deviceRect.height : 0,
				stepsLeft: stepsRect ? stepsRect.left : Infinity,
				stepsTop: stepsRect ? stepsRect.top : Infinity,
				stepsBottom: stepsRect ? stepsRect.bottom : -Infinity,
				hasLink: Boolean(link),
				hintVisible: Boolean(
					hintRect &&
					hintRect.width > 0 &&
					hintRect.height > 0 &&
					hintRect.top >= -0.5 &&
					hintRect.bottom <= window.innerHeight + 0.5
				),
				minFontPx,
				cls: /** @type {any} */ (window).__cls ?? 0
			}
		},
		{ lastSelector, footerSelector }
	)

	expect(
		metrics.scrollHeight,
		`scrollHeight ${metrics.scrollHeight} > innerHeight ${metrics.innerHeight}`
	).toBeLessThanOrEqual(metrics.innerHeight)
	expect(
		metrics.scrollWidth,
		`scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth}`
	).toBeLessThanOrEqual(metrics.innerWidth)
	expect(metrics.lastBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	if (footerSelector) {
		expect(metrics.footerBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	}
	expect(metrics.lastStepBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	expect(metrics.figureWidth).toBeGreaterThanOrEqual(minFigureWidth)
	expect(metrics.figureHeight).toBeGreaterThanOrEqual(minFigureHeight)
	expect(metrics.figureTop).toBeGreaterThanOrEqual(-0.5)
	expect(metrics.figureBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	expect(metrics.minFontPx).toBeGreaterThanOrEqual(minStepFontPx)
	expect(await countRenderedLines(page, 'ol li:last-child h3')).toBe(1)
	if (metrics.hasLink) expect(await countRenderedLines(page, 'ol a')).toBe(1)
	if (requireHint) expect(metrics.hintVisible).toBe(true)
	if (sideBySide) {
		expect(metrics.figureRight).toBeLessThanOrEqual(metrics.stepsLeft + 0.5)
	}
	if (minContentSpanRatio !== undefined) {
		const contentTop = Math.min(metrics.figureTop, metrics.stepsTop)
		const contentBottom = Math.max(metrics.figureBottom, metrics.stepsBottom)
		expect(contentBottom - contentTop).toBeGreaterThanOrEqual(minContentSpanRatio * metrics.innerHeight)
	}

	// The underlying capture keeps its source aspect ratio. The frame either matches
	// it exactly or crops a portrait capture at full stage width without stretching.
	const frameRatio = metrics.figureWidth / metrics.figureHeight
	const deviceRatio = metrics.deviceWidth / metrics.deviceHeight
	expect(Math.abs(deviceRatio - expectedRatio)).toBeLessThan(0.02)
	const frameMatchesRatio = Math.abs(frameRatio - expectedRatio) < 0.05
	const croppedFullWidth =
		metrics.deviceHeight > metrics.figureHeight + 0.5 && Math.abs(metrics.deviceWidth - metrics.figureWidth) <= 0.5
	expect(frameMatchesRatio || croppedFullWidth, `frame ratio ${frameRatio}`).toBe(true)
	expect(metrics.cls).toBeLessThan(0.05)
	await assertNoVerticalCollisions(page, { sideBySide })
}

/**
 * Assert the compact embed fallback in short, narrow iframes where the preview
 * hides first: steps, hint, and Done stay visible without scrolling.
 * @param {import('@playwright/test').Page} page
 * @param {{ minStepFontPx: number, expectHint: boolean }} opts
 */
async function assertCompactEmbedWithoutPreview(page, { minStepFontPx, expectHint }) {
	await readSettledCls(page)
	const metrics = await page.evaluate(() => {
		const doc = document.documentElement
		const steps = Array.from(document.querySelectorAll('ol li'))
		const hint = document.querySelector('ol button')
		const stage = document.querySelector('.preview-stage')
		const figure = document.querySelector('figure')
		const stepRects = steps.map((el) => el.getBoundingClientRect())
		const hintRect = hint ? hint.getBoundingClientRect() : null
		const stepFonts = steps.map((el) => parseFloat(getComputedStyle(el).fontSize))
		const hintFont = hint ? parseFloat(getComputedStyle(hint).fontSize) : null
		return {
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
			scrollWidth: doc.scrollWidth,
			scrollHeight: doc.scrollHeight,
			stepTexts: steps.map((el) => el.textContent ?? ''),
			stepTop: Math.min(...stepRects.map((rect) => rect.top)),
			stepBottom: Math.max(...stepRects.map((rect) => rect.bottom)),
			hintVisible: hintRect
				? hintRect.width > 0 && hintRect.height > 0 && hintRect.bottom <= window.innerHeight + 0.5
				: false,
			hintText: hint?.textContent ?? '',
			minFontPx: Math.min(...stepFonts, ...(hintFont === null ? [] : [hintFont])),
			stageHidden: !stage || getComputedStyle(stage).display === 'none',
			figureVisible: Boolean(figure && figure.getBoundingClientRect().width > 0),
			cls: /** @type {any} */ (window).__cls ?? 0
		}
	})

	expect(
		metrics.scrollHeight,
		`scrollHeight ${metrics.scrollHeight} > innerHeight ${metrics.innerHeight}`
	).toBeLessThanOrEqual(metrics.innerHeight)
	expect(
		metrics.scrollWidth,
		`scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth}`
	).toBeLessThanOrEqual(metrics.innerWidth)
	expect(metrics.stepTop).toBeGreaterThanOrEqual(-0.5)
	expect(metrics.stepBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	expect(metrics.stepTexts).toHaveLength(3)
	expect(await countRenderedLines(page, 'h1')).toBe(1)
	expect(await countRenderedLines(page, 'ol li:last-child h3')).toBe(1)
	expect(metrics.minFontPx).toBeGreaterThanOrEqual(minStepFontPx)
	expect(metrics.stageHidden).toBe(true)
	expect(metrics.figureVisible).toBe(false)
	if (expectHint) {
		expect(metrics.hintVisible).toBe(true)
		expect(metrics.hintText).toContain('Add to Home Screen')
	}
	expect(metrics.cls).toBeLessThan(0.05)
	await assertNoVerticalCollisions(page)
}

/**
 * Assert a short full guide without preview keeps the header, optional WebView
 * banner, tabs, steps, and footer visible inside one viewport without overlap.
 * @param {import('@playwright/test').Page} page
 * @param {{ minStepFontPx: number, expectBanner?: boolean }} opts
 */
async function assertCompactGuideWithoutPreview(page, { minStepFontPx, expectBanner = true }) {
	await readSettledCls(page)
	const metrics = await page.evaluate(() => {
		const doc = document.documentElement
		const steps = Array.from(document.querySelectorAll('ol li'))
		const stage = document.querySelector('.preview-stage')
		const figure = document.querySelector('figure')
		const banner = document.querySelector('.alert-warning')
		const tabs = document.querySelector('[role="tablist"]')
		const footer = document.querySelector('footer')
		const guideFooter = document.querySelector('section.guide-footer')
		const stepRects = steps.map((el) => el.getBoundingClientRect())
		const stepFonts = steps.map((el) => parseFloat(getComputedStyle(el).fontSize))
		/** @param {Element | null} el */
		const visibleInViewport = (el) => {
			if (!el) return false
			const rect = el.getBoundingClientRect()
			return (
				rect.width > 0 &&
				rect.height > 0 &&
				rect.top >= -0.5 &&
				rect.bottom <= window.innerHeight + 0.5 &&
				rect.left >= -0.5 &&
				rect.right <= window.innerWidth + 0.5
			)
		}
		return {
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
			scrollWidth: doc.scrollWidth,
			scrollHeight: doc.scrollHeight,
			stepCount: steps.length,
			stepTop: stepRects.length ? Math.min(...stepRects.map((rect) => rect.top)) : Infinity,
			stepBottom: stepRects.length ? Math.max(...stepRects.map((rect) => rect.bottom)) : -Infinity,
			minFontPx: Math.min(...stepFonts),
			stageHidden: !stage || getComputedStyle(stage).display === 'none',
			figureVisible: Boolean(figure && figure.getBoundingClientRect().width > 0),
			bannerVisible: visibleInViewport(banner),
			tabsVisible: visibleInViewport(tabs),
			guideFooterVisible: visibleInViewport(guideFooter),
			footerVisible: visibleInViewport(footer),
			cls: /** @type {any} */ (window).__cls ?? 0
		}
	})

	expect(
		metrics.scrollHeight,
		`scrollHeight ${metrics.scrollHeight} > innerHeight ${metrics.innerHeight}`
	).toBeLessThanOrEqual(metrics.innerHeight)
	expect(
		metrics.scrollWidth,
		`scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth}`
	).toBeLessThanOrEqual(metrics.innerWidth)
	expect(metrics.stepCount).toBe(4)
	expect(metrics.stepTop).toBeGreaterThanOrEqual(-0.5)
	expect(metrics.stepBottom).toBeLessThanOrEqual(metrics.innerHeight + 0.5)
	expect(metrics.minFontPx).toBeGreaterThanOrEqual(minStepFontPx)
	expect(metrics.stageHidden).toBe(true)
	expect(metrics.figureVisible).toBe(false)
	if (expectBanner) expect(metrics.bannerVisible).toBe(true)
	expect(metrics.tabsVisible).toBe(true)
	expect(metrics.guideFooterVisible).toBe(true)
	expect(metrics.footerVisible).toBe(true)
	expect(await countRenderedLines(page, 'ol li:last-child h3')).toBe(1)
	expect(await countRenderedLines(page, 'ol a')).toBe(1)
	expect(metrics.cls).toBeLessThan(0.05)
	await assertNoVerticalCollisions(page)
}

const EMBED_VIEWPORTS = [
	{ width: 600, height: 300 },
	{ width: 480, height: 360 },
	{ width: 480, height: 250 },
	{ width: 480, height: 180 },
	{ width: 600, height: 180 },
	{ width: 375, height: 320 },
	{ width: 300, height: 180 },
	{ width: 375, height: 667 },
	{ width: 640, height: 560 },
	{ width: 800, height: 600 },
	{ width: 1280, height: 720 }
]

for (const viewport of EMBED_VIEWPORTS) {
	test(`/from/r34.app/embed fits cleanly in one viewport at ${viewport.width}x${viewport.height}`, async ({
		browser
	}) => {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: viewport.width < 640,
				hasTouch: viewport.width < 640
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/r34.app/embed`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			expect(await page.locator('h3').allTextContents()).toEqual(['Step 1', 'Step 2', 'Done! ✨'])

			const hidesPreview = viewport.height <= 299 || (viewport.width <= 479 && viewport.height <= 359)
			if (hidesPreview) {
				await assertCompactEmbedWithoutPreview(page, {
					minStepFontPx: 13,
					expectHint: tab.name === 'Android'
				})
			} else {
				const isShortEmbed = viewport.width === 600 && viewport.height === 300
				const minPreviewSize = viewport.height < 400 ? 150 : 80
				await assertSingleViewportFit(page, {
					minStepFontPx: 13,
					expectedRatio: tab.expectedRatio,
					lastSelector: 'ol li:last-child',
					minFigureWidth: minPreviewSize,
					minFigureHeight: minPreviewSize,
					sideBySide: viewport.width >= 480,
					requireHint: tab.name === 'Android',
					minContentSpanRatio: isShortEmbed ? 0.6 : undefined
				})
			}

			if (viewport.width === 640 && tab.name === 'Android') {
				for (const target of GUIDE_TABS.slice(1)) {
					await page.getByRole('tab', { name: target.name }).click()
					await expect(page.getByRole('tab', { name: target.name })).toHaveAttribute('aria-selected', 'true')
					await assertSingleViewportFit(page, {
						minStepFontPx: 13,
						expectedRatio: target.expectedRatio,
						lastSelector: 'ol li:last-child',
						sideBySide: true
					})
				}
			}

			await context.close()
		}
	})
}

test('compact 300x180 embeds truncate long domains without overflow or collisions', async ({ browser }) => {
	const domains = ['store.steampowered.com', 'accounts.google.com', 'a-very-long-domain-name-for-testing.example.com']

	for (const domain of domains) {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport: { width: 300, height: 180 },
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/${domain}/embed`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await expect(page.locator('h1 output')).toHaveAttribute('title', domain)
			await expect(page.locator('ol li:last-child code')).toHaveAttribute('title', domain)

			await assertCompactEmbedWithoutPreview(page, {
				minStepFontPx: 13,
				expectHint: tab.name === 'Android'
			})

			await context.close()
		}
	}
})

const MOBILE_DESKTOP_VIEWPORTS = [
	{ width: 320, height: 568 },
	{ width: 360, height: 640 },
	{ width: 375, height: 667 },
	{ width: 393, height: 852 },
	{ width: 1280, height: 720 },
	{ width: 1280, height: 800 }
]

for (const viewport of MOBILE_DESKTOP_VIEWPORTS) {
	test(`/from/youtube.com fits cleanly in one viewport at ${viewport.width}x${viewport.height}`, async ({
		browser
	}) => {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: viewport.width < 768,
				hasTouch: viewport.width < 768
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/youtube.com`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await assertSingleViewportFit(page, {
				minStepFontPx: 14,
				expectedRatio: tab.expectedRatio,
				lastSelector: 'footer',
				footerSelector: 'main > section:last-of-type',
				minFigureWidth:
					viewport.width === 375 && viewport.height === 667
						? 230
						: viewport.width === 320 && viewport.height === 568
							? 200
							: 80,
				sideBySide: viewport.width >= 768
			})

			await context.close()
		}
	})
}

test('/from/youtube.com fits landscape phones without overlap', async ({ browser }) => {
	const sideBySideViewports = [
		{ width: 667, height: 375 },
		{ width: 844, height: 390 }
	]

	for (const viewport of sideBySideViewports) {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/youtube.com`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await assertSingleViewportFit(page, {
				minStepFontPx: 14,
				expectedRatio: tab.expectedRatio,
				lastSelector: 'footer',
				footerSelector: 'main > section:last-of-type',
				minFigureWidth: 150,
				minFigureHeight: 120,
				sideBySide: true
			})

			await context.close()
		}
	}
})

const SHORT_LANDSCAPE_VIEWPORTS = [
	{ width: 480, height: 320 },
	{ width: 568, height: 320 },
	{ width: 600, height: 320 },
	{ width: 667, height: 320 },
	{ width: 667, height: 340 },
	{ width: 800, height: 300 },
	{ width: 800, height: 320 },
	{ width: 800, height: 340 }
]

for (const viewport of SHORT_LANDSCAPE_VIEWPORTS) {
	test(`/from/youtube.com fits short landscape ${viewport.width}x${viewport.height} without overlap`, async ({
		browser
	}) => {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/youtube.com`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await assertCompactGuideWithoutPreview(page, {
				minStepFontPx: 14,
				expectBanner: false
			})

			await context.close()
		}
	})
}

const BOUNDARY_VIEWPORTS = [
	{ width: 600, height: 360 },
	{ width: 768, height: 521 },
	{ width: 1024, height: 521 },
	{ width: 1280, height: 540 },
	{ width: 768, height: 600 },
	{ width: 768, height: 660 }
]

for (const domain of ['youtube.com', 'a-very-long-domain-name-for-testing.example.com']) {
	for (const viewport of BOUNDARY_VIEWPORTS) {
		test(`/from/${domain} fits ${viewport.width}x${viewport.height} without overflow or collisions`, async ({
			browser
		}) => {
			for (const tab of GUIDE_TABS) {
				const context = await browser.newContext({
					userAgent: tab.ua,
					viewport,
					isMobile: viewport.width < 768,
					hasTouch: viewport.width < 768
				})
				const page = await context.newPage()
				await stubExternal(page, 'fulfill', { waitForPaint: true })
				await installClsObserver(page, { ignoreSyntheticMobileInput: true })

				const response = await page.goto(`${BASE}/from/${domain}`)
				expect(response?.status()).toBe(200)
				await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
				await expect(page.locator('.guide-head h2')).toHaveAttribute('title', domain)
				if (viewport.height <= 659) {
					expect(await countRenderedLines(page, '.guide-head h2')).toBe(1)
				}
				await assertSingleViewportFit(page, {
					minStepFontPx: 14,
					expectedRatio: tab.expectedRatio,
					lastSelector: 'footer',
					footerSelector: 'main > section:last-of-type',
					minFigureWidth: 150,
					minFigureHeight: 120,
					sideBySide: true
				})

				await context.close()
			}
		})
	}
}

const ALL_BROWSERS = [...GUIDE_TABS, { name: 'Desktop', ua: MAC_SAFARI, expectedRatio: 1920 / 1080 }]

const SHORT_WIDE_EMBEDS = [
	{ domain: 'accounts.google.com', viewport: { width: 640, height: 300 } },
	{ domain: 'store.steampowered.com', viewport: { width: 728, height: 300 } },
	{ domain: 'a-very-long-domain-name-for-testing.example.com', viewport: { width: 728, height: 300 } },
	{ domain: 'a-very-long-domain-name-for-testing.example.com', viewport: { width: 900, height: 300 } }
]

for (const { domain, viewport } of SHORT_WIDE_EMBEDS) {
	test(`short wide embed ${viewport.width}x${viewport.height} fits ${domain} across all browsers`, async ({
		browser
	}) => {
		for (const tab of ALL_BROWSERS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: viewport.width < 640,
				hasTouch: viewport.width < 640
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/${domain}/embed`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await expect(page.locator('ol li:last-child code')).toHaveAttribute('title', domain)
			await assertSingleViewportFit(page, {
				minStepFontPx: 13,
				expectedRatio: tab.expectedRatio,
				lastSelector: 'ol li:last-child',
				minFigureWidth: 150,
				minFigureHeight: 150,
				sideBySide: true,
				requireHint: tab.name === 'Android'
			})

			await context.close()
		}
	})
}

test('embed boundary sizes (480x300 CLS and 768x221 no-preview) fit without overflow or layout shift', async ({
	browser
}) => {
	const longDomain = 'a-very-long-domain-name-for-testing.example.com'

	// 480x300 side-by-side on Windows/macOS Safari: guards hydration CLS < 0.05
	for (const ua of [CHROME_WINDOWS, MAC_SAFARI]) {
		const context = await browser.newContext({
			userAgent: ua,
			viewport: { width: 480, height: 300 },
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/${longDomain}/embed`)
		expect(response?.status()).toBe(200)
		await expect(page.getByRole('tab', { name: 'Desktop' })).toHaveAttribute('aria-selected', 'true')
		await assertSingleViewportFit(page, {
			minStepFontPx: 13,
			expectedRatio: 1920 / 1080,
			lastSelector: 'ol li:last-child',
			minFigureWidth: 150,
			minFigureHeight: 120,
			sideBySide: true
		})

		await context.close()
	}

	// 768x221 no-preview wide short embed: guards against width-only sm:/md: padding overflow
	const context = await browser.newContext({
		userAgent: ANDROID_CHROME,
		viewport: { width: 768, height: 221 }
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/${longDomain}/embed`)
	expect(response?.status()).toBe(200)
	await expect(page.getByRole('tab', { name: 'Android' })).toHaveAttribute('aria-selected', 'true')
	await assertCompactEmbedWithoutPreview(page, { minStepFontPx: 13, expectHint: true })

	await context.close()
})

test('full guide stays below 0.05 CLS at mid-width boundaries (599x459, 599x460, 599x520, 620x700)', async ({
	browser
}) => {
	const cases = [
		{ viewport: { width: 599, height: 459 }, hidesPreview: true },
		{ viewport: { width: 599, height: 460 }, hidesPreview: false },
		{ viewport: { width: 599, height: 520 }, hidesPreview: false },
		{ viewport: { width: 620, height: 700 }, hidesPreview: false }
	]

	for (const { viewport, hidesPreview } of cases) {
		for (const tab of ALL_BROWSERS.slice(1)) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/youtube.com`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			if (hidesPreview) {
				await assertCompactGuideWithoutPreview(page, { minStepFontPx: 14, expectBanner: false })
			} else {
				await assertSingleViewportFit(page, {
					minStepFontPx: 14,
					expectedRatio: tab.expectedRatio,
					lastSelector: 'footer',
					footerSelector: 'main > section:last-of-type',
					sideBySide: false
				})
			}

			await context.close()
		}
	}
})

test('full guide narrow short and WebView boundaries (340x320, 320x320, 768x660) fit without overflow', async ({
	browser
}) => {
	// 340x320 non-WebView: guards footer heading wrap and narrow short overflow
	for (const tab of [GUIDE_TABS[0], ALL_BROWSERS[3]]) {
		const context = await browser.newContext({
			userAgent: tab.ua,
			viewport: { width: 340, height: 320 },
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/store.steampowered.com`)
		expect(response?.status()).toBe(200)
		await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
		await assertCompactGuideWithoutPreview(page, { minStepFontPx: 12, expectBanner: false })

		await context.close()
	}

	// WebView 320x320 (no preview) and 768x660 (desktop with banner) with long domain
	const longDomain = 'a-very-long-domain-name-for-testing.example.com'
	for (const { viewport, hidesPreview } of [
		{ viewport: { width: 320, height: 320 }, hidesPreview: true },
		{ viewport: { width: 768, height: 660 }, hidesPreview: false }
	]) {
		const context = await browser.newContext({
			userAgent: INSTAGRAM_IOS,
			viewport,
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/${longDomain}`)
		expect(response?.status()).toBe(200)
		await expect(page.getByRole('tab', { name: 'iOS / iPadOS' })).toHaveAttribute('aria-selected', 'true')
		if (hidesPreview) {
			await assertCompactGuideWithoutPreview(page, { minStepFontPx: 12, expectBanner: true })
		} else {
			await assertSingleViewportFit(page, {
				minStepFontPx: 14,
				expectedRatio: 1024 / 715,
				lastSelector: 'footer',
				footerSelector: 'main > section:last-of-type',
				sideBySide: true
			})
		}

		await context.close()
	}
})

test('narrow embeds keep preview from 360px height up and hide cleanly at 359px', async ({ browser }) => {
	const visibleCases = [
		{ viewport: { width: 300, height: 360 }, domain: 'r34.app', minHeight: 140 },
		{ viewport: { width: 375, height: 360 }, domain: 'r34.app', minHeight: 150 },
		{ viewport: { width: 400, height: 500 }, domain: 'youtube.com', minHeight: 200 },
		{ viewport: { width: 479, height: 520 }, domain: 'r34.app', minHeight: 240 }
	]

	for (const { viewport, domain, minHeight } of visibleCases) {
		for (const tab of GUIDE_TABS) {
			const context = await browser.newContext({
				userAgent: tab.ua,
				viewport,
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/${domain}/embed`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tab.name })).toHaveAttribute('aria-selected', 'true')
			await assertSingleViewportFit(page, {
				minStepFontPx: 13,
				expectedRatio: tab.expectedRatio,
				lastSelector: 'ol li:last-child',
				minFigureWidth: 180,
				minFigureHeight: minHeight,
				sideBySide: false,
				requireHint: tab.name === 'Android'
			})

			await context.close()
		}
	}

	const context = await browser.newContext({
		userAgent: ANDROID_CHROME,
		viewport: { width: 375, height: 359 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page, 'fulfill', { waitForPaint: true })
	await installClsObserver(page, { ignoreSyntheticMobileInput: true })

	const response = await page.goto(`${BASE}/from/r34.app/embed`)
	expect(response?.status()).toBe(200)
	await assertCompactEmbedWithoutPreview(page, { minStepFontPx: 13, expectHint: true })
	await context.close()
})

test('in-app WebView banner renders without layout shift across mobile viewports', async ({ browser }) => {
	const androidWebView =
		'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'
	const viewports = [
		{ width: 393, height: 852 },
		{ width: 375, height: 667 },
		{ width: 390, height: 664 },
		{ width: 412, height: 780 },
		{ width: 320, height: 480 }
	]

	for (const { ua, tabName, expectedRatio } of [
		{ ua: INSTAGRAM_IOS, tabName: 'iOS / iPadOS', expectedRatio: 1024 / 715 },
		{ ua: androidWebView, tabName: 'Android', expectedRatio: 360 / 780 }
	]) {
		for (const viewport of viewports) {
			const context = await browser.newContext({
				userAgent: ua,
				viewport,
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/youtube.com`)
			expect(response?.status()).toBe(200)
			await expect(page.locator('.webview-banner')).toBeVisible()
			await expect(page.getByRole('tab', { name: tabName })).toHaveAttribute('aria-selected', 'true')
			await assertSingleViewportFit(page, {
				minStepFontPx: 14,
				expectedRatio,
				lastSelector: 'footer',
				footerSelector: 'main > section:last-of-type'
			})

			await context.close()
		}
	}
})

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
		{ ua: IPHONE_SAFARI_26, expectedTab: 'iOS / iPadOS' },
		{ ua: CHROME_WINDOWS, expectedTab: 'Desktop' }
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
		const stepLink = page.locator('.steps-pane a').first()
		await expect(stepLink).toBeVisible()
		await stepLink.focus()
		expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Open the website')

		releaseScripts()
		await navigation
		await expect(page.getByRole('tab', { name: expectedTab })).toHaveAttribute('aria-selected', 'true')
		expect(
			await page.evaluate(() => ({
				tag: document.activeElement?.tagName,
				text: document.activeElement?.textContent?.trim(),
				inSteps: document.activeElement?.closest('.steps-pane') != null
			}))
		).toEqual({ tag: 'A', text: 'Open the website', inSteps: true })

		await context.close()
	}
})

test('in-app WebView fits 320x300, 480x300, and 540x300 with a very long domain without overflow', async ({
	browser
}) => {
	const androidWebView =
		'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'
	const longDomain = 'a-very-long-domain-name-for-testing.example.com'
	const cases = [
		{ width: 320, height: 300, minStepFontPx: 12 },
		{ width: 480, height: 300, minStepFontPx: 14 },
		{ width: 540, height: 300, minStepFontPx: 14 }
	]

	for (const { ua, tabName } of [
		{ ua: INSTAGRAM_IOS, tabName: 'iOS / iPadOS' },
		{ ua: androidWebView, tabName: 'Android' }
	]) {
		for (const { width, height, minStepFontPx } of cases) {
			const context = await browser.newContext({
				userAgent: ua,
				viewport: { width, height },
				isMobile: true,
				hasTouch: true
			})
			const page = await context.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			const response = await page.goto(`${BASE}/from/${longDomain}`)
			expect(response?.status()).toBe(200)
			await expect(page.getByRole('tab', { name: tabName })).toHaveAttribute('aria-selected', 'true')
			await assertCompactGuideWithoutPreview(page, { minStepFontPx, expectBanner: true })

			await context.close()
		}
	}
})

test('homepage to guide shows in-app WebView banner for Instagram on iPhone and Android', async ({ browser }) => {
	const cases = [
		{
			name: 'Instagram iPhone',
			ua: INSTAGRAM_IOS,
			expectedTab: 'iOS / iPadOS',
			expectedStep: 'Add to Home Screen',
			expectedCaptureWidth: '1024',
			expectedDevice: 'ios'
		},
		{
			name: 'Instagram Android',
			ua: INSTAGRAM_ANDROID,
			expectedTab: 'Android',
			expectedStep: 'Install App',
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
		await page.getByLabel('Website URL').fill('youtube.com')
		await page.getByRole('button', { name: 'Create install page' }).click()
		await page.waitForURL('**/from/youtube.com')

		const banner = page.locator('.webview-banner')
		await expect(banner, `${c.name}: banner visible after home -> guide`).toBeVisible()
		await expect(banner).toContainText('Open this page in your browser to install youtube.com')
		await expect(page.getByRole('tab', { name: c.expectedTab })).toHaveAttribute('aria-selected', 'true')
		await expect(page.locator('.steps-pane')).toContainText(c.expectedStep)
		await expect(page.locator('figure img').first()).toHaveAttribute('width', c.expectedCaptureWidth)

		await page.getByRole('button', { name: 'Copy link' }).click()
		await expect(page.getByText('Link copied to clipboard')).toBeVisible()

		// Guide -> another guide via SvelteKit client navigation
		await page.evaluate(() => {
			const a = document.createElement('a')
			a.id = 'test-spa-guide-link'
			a.href = '/from/paste.photos'
			a.textContent = 'paste.photos'
			document.body.appendChild(a)
		})
		await page.locator('#test-spa-guide-link').click()
		await page.waitForURL('**/from/paste.photos')
		await expect(page.locator('h1')).toHaveText('paste.photos')
		await expect(banner, `${c.name}: banner visible after guide -> guide`).toBeVisible()
		await expect(banner).toContainText('Open this page in your browser to install paste.photos')
		await expect(page.getByText('Link copied to clipboard')).toHaveCount(0)

		// Back -> Forward -> Reload
		await page.goBack()
		await page.waitForURL('**/from/youtube.com')
		await expect(page.locator('h1')).toHaveText('youtube.com')
		await expect(banner, `${c.name}: banner visible after back`).toBeVisible()
		await expect(banner).toContainText('youtube.com')

		await page.goForward()
		await page.waitForURL('**/from/paste.photos')
		await expect(page.locator('h1')).toHaveText('paste.photos')
		await expect(banner, `${c.name}: banner visible after forward`).toBeVisible()
		await expect(banner).toContainText('paste.photos')

		await page.reload()
		await expect(page.locator('h1')).toHaveText('paste.photos')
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
			expectedTab: 'iOS / iPadOS',
			expectedStep: 'Add to Home Screen',
			expectedCaptureWidth: '1024',
			expectedDevice: 'ios'
		},
		{
			name: 'Android',
			ua: ANDROID_CHROME,
			viewport: { width: 393, height: 852 },
			isMobile: true,
			hasTouch: true,
			expectedTab: 'Android',
			expectedStep: 'Install App',
			expectedCaptureWidth: '360',
			expectedDevice: 'android'
		},
		{
			name: 'Windows',
			ua: CHROME_WINDOWS,
			viewport: { width: 1280, height: 800 },
			isMobile: false,
			hasTouch: false,
			expectedTab: 'Desktop',
			expectedStep: 'Find the Install button',
			expectedCaptureWidth: '1920',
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
			await expect(page.locator('h1'), `${p.name} ${stage}: h1`).toHaveText(domain)
			await expect(page.locator('ol li:last-child code'), `${p.name} ${stage}: done domain`).toHaveText(domain)
			await expect(page.locator('ol a').first(), `${p.name} ${stage}: website link`).toHaveAttribute(
				'href',
				`https://${domain}/`
			)
			await expect(page.getByRole('tab', { name: p.expectedTab }), `${p.name} ${stage}: active tab`).toHaveAttribute(
				'aria-selected',
				'true'
			)
			await expect(page.locator('.steps-pane'), `${p.name} ${stage}: step text`).toContainText(p.expectedStep)
			await expect(
				page.locator('figure img.preview-capture').first(),
				`${p.name} ${stage}: preview width`
			).toHaveAttribute('width', p.expectedCaptureWidth)
			await expect(
				page.locator('figure img.preview-capture').first(),
				`${p.name} ${stage}: preview domain`
			).toHaveAttribute('src', new RegExp(`url=https://${domain.replace(/\./g, '\\.')}/`))
			await assertPreviewImageVisible(page)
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
		await page.getByLabel('Website URL').fill('youtube.com')
		await page.getByRole('button', { name: 'Create install page' }).click()
		await page.waitForURL('**/from/youtube.com')
		await assertGuideState(page, 'youtube.com', 'home->guide')

		// Guide -> another guide via client navigation
		await page.evaluate(() => {
			const a = document.createElement('a')
			a.id = 'test-spa-guide-link'
			a.href = '/from/paste.photos'
			a.textContent = 'paste.photos'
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
		await expect(page.locator('h1')).toContainText('Teach how to')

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
			initial: 'Find the Install button'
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

		await page.locator('.guide-nojs-tablist label', { hasText: 'Android' }).click()
		expect(await visibleSteps(), `${c.name}: switch to Android`).toContain('Install App')
		expect(await visibleSteps()).not.toContain('Click Add to Home Screen')

		await page.locator('.guide-nojs-tablist label', { hasText: 'iOS / iPadOS' }).click()
		expect(await visibleSteps(), `${c.name}: switch to iOS`).toContain('Click Add to Home Screen')
		expect(await visibleSteps()).not.toContain('Install App')

		await page.locator('.guide-nojs-tablist label', { hasText: 'Desktop' }).click()
		const desktopText = await visibleSteps()
		if (c.name === 'Mac Safari') {
			expect(desktopText, `${c.name}: switch to Desktop`).toContain('Add to Dock')
			expect(
				await page.locator('figure img[src*="desktop-1920x1080.png"]').evaluate((el) => getComputedStyle(el).display)
			).toBe('none')
		} else {
			expect(desktopText, `${c.name}: switch to Desktop`).toContain('Find the Install button')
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
	await expect(page.locator('.steps-pane')).toContainText('Install App')
	expect(
		await page.evaluate(() => ({
			role: document.activeElement?.getAttribute('role'),
			text: document.activeElement?.textContent?.trim()
		}))
	).toEqual({ role: 'tab', text: 'Android' })

	await context.close()
})

test('Instagram iPhone keeps full-size preview and unclipped error text at 320x568, 375x667, and 390x664', async ({
	browser
}) => {
	const cases = [
		{ viewport: { width: 320, height: 568 }, domain: 'youtube.com', minW: 240, minH: 165 },
		{ viewport: { width: 320, height: 568 }, domain: 'chromewebstore.google.com', minW: 240, minH: 165 },
		{ viewport: { width: 375, height: 667 }, domain: 'youtube.com', minW: 315, minH: 220 },
		{ viewport: { width: 390, height: 664 }, domain: 'youtube.com', minW: 320, minH: 220 }
	]

	for (const c of cases) {
		const context = await browser.newContext({
			userAgent: INSTAGRAM_IOS,
			viewport: c.viewport,
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'abort', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/${c.domain}`)
		expect(response?.status()).toBe(200)
		await expect(page.getByText('Preview unavailable')).toBeVisible()
		await readSettledCls(page)

		const metrics = await page.evaluate(() => {
			const fig = document.querySelector('figure')
			const status = fig?.querySelector('[role="status"]')
			const figRect = fig ? fig.getBoundingClientRect() : null
			const spans = status ? Array.from(status.querySelectorAll('span')).map((el) => el.getBoundingClientRect()) : []
			const gf = document.querySelector('.guide-footer')?.getBoundingClientRect()
			const sf = document.querySelector('footer')?.getBoundingClientRect()
			return {
				overflowY: document.documentElement.scrollHeight - window.innerHeight,
				overflowX: document.documentElement.scrollWidth - window.innerWidth,
				figW: figRect ? figRect.width : 0,
				figH: figRect ? figRect.height : 0,
				maxSpill:
					figRect && spans.length
						? Math.max(
								0,
								...spans.flatMap((r) => [
									figRect.top - r.top,
									r.bottom - figRect.bottom,
									figRect.left - r.left,
									r.right - figRect.right
								])
							)
						: 999,
				tailGap: gf && sf ? sf.top - gf.bottom : 999
			}
		})

		const tag = `${c.viewport.width}x${c.viewport.height} ${c.domain}`
		expect(metrics.overflowY, `${tag}: vertical overflow`).toBeLessThanOrEqual(0)
		expect(metrics.overflowX, `${tag}: horizontal overflow`).toBeLessThanOrEqual(0)
		expect(metrics.figW, `${tag}: preview width`).toBeGreaterThanOrEqual(c.minW)
		expect(metrics.figH, `${tag}: preview height`).toBeGreaterThanOrEqual(c.minH)
		expect(metrics.maxSpill, `${tag}: failed preview text spill`).toBeLessThanOrEqual(1)
		expect(metrics.tailGap, `${tag}: unused gap above footer`).toBeLessThanOrEqual(24)

		await context.close()
	}
})

test('360px Android phones fit long and internationalized domains in Chrome and Instagram WebView', async ({
	browser
}) => {
	const cases = [
		{
			ua: ANDROID_CHROME,
			name: 'Android Chrome',
			viewport: { width: 360, height: 600 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: ANDROID_CHROME,
			name: 'Android Chrome',
			viewport: { width: 360, height: 640 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: ANDROID_CHROME,
			name: 'Android Chrome',
			viewport: { width: 360, height: 740 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: INSTAGRAM_ANDROID,
			name: 'Instagram Android',
			viewport: { width: 360, height: 600 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: INSTAGRAM_ANDROID,
			name: 'Instagram Android',
			viewport: { width: 360, height: 640 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: INSTAGRAM_ANDROID,
			name: 'Instagram Android',
			viewport: { width: 360, height: 740 },
			domain: 'a-very-long-domain-name-for-testing.example.com'
		},
		{
			ua: INSTAGRAM_ANDROID,
			name: 'Instagram Android',
			viewport: { width: 360, height: 740 },
			domain: 'chromewebstore.google.com'
		},
		{
			ua: INSTAGRAM_ANDROID,
			name: 'Instagram Android',
			viewport: { width: 360, height: 640 },
			domain: 'xn--mnchen-3ya.de'
		}
	]

	for (const c of cases) {
		const context = await browser.newContext({
			userAgent: c.ua,
			viewport: c.viewport,
			isMobile: true,
			hasTouch: true
		})
		const page = await context.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		const response = await page.goto(`${BASE}/from/${c.domain}`)
		expect(response?.status()).toBe(200)
		await expect(page.getByRole('tab', { name: 'Android' })).toHaveAttribute('aria-selected', 'true')
		await assertSingleViewportFit(page, {
			minStepFontPx: 14,
			expectedRatio: 360 / 780,
			lastSelector: 'footer',
			footerSelector: 'main > section:last-of-type',
			requireHint: true
		})

		await context.close()
	}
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
		for (const selector of ['h1', 'ol > li']) {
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
			tab: 'Desktop'
		},
		{
			label: 'Desktop 840 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 840, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Desktop'
		},
		{
			label: 'Desktop 900 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 900, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Desktop'
		},
		{
			label: 'Desktop 1000 youtube.com',
			ua: CHROME_WINDOWS,
			viewport: { width: 1000, height: 720 },
			isMobile: false,
			hasTouch: false,
			domain: 'youtube.com',
			tab: 'Desktop'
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
			tab: 'iOS / iPadOS'
		},
		{
			label: 'Instagram iPhone 360x640 long domain',
			ua: INSTAGRAM_IOS,
			viewport: { width: 360, height: 640 },
			isMobile: true,
			hasTouch: true,
			domain: 'a-very-long-domain-name-for-testing.example.com',
			tab: 'iOS / iPadOS'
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
				document.querySelectorAll('.tabs .tab').forEach((el, i) => {
					const r = box(el)
					if (r) out[`tab-${i}`] = r
				})
				const preview = Array.from(document.querySelectorAll('figure')).find((el) => box(el) !== null) ?? null
				const previewBox = box(preview)
				if (previewBox) out.preview = previewBox
				document.querySelectorAll('ol > li').forEach((el, i) => {
					const r = box(el)
					if (r) out[`step-${i + 1}`] = r
				})
				Array.from(document.querySelectorAll('main button'))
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

test('320x568 Instagram Android long domain keeps failed preview message unclipped after both copy buttons fail', async ({
	browser
}) => {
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
	await expect(page.getByText('Preview unavailable')).toBeVisible()

	await page.getByRole('button', { name: 'Copy link' }).click()
	await page.getByRole('button', { name: 'Copy URL' }).click()
	await expect(page.locator('.webview-banner-feedback')).toContainText('Could not copy the link')
	await expect(page.locator('.guide-footer-feedback')).toContainText('Could not copy URL')

	const metrics = await page.evaluate(() => {
		const fig = document.querySelector('figure')
		const status = fig?.querySelector('[role="status"]')
		const figRect = fig ? fig.getBoundingClientRect() : null
		/** @type {DOMRect[]} */
		const textRects = []
		if (status) {
			const walker = document.createTreeWalker(status, NodeFilter.SHOW_TEXT)
			let node
			while ((node = walker.nextNode())) {
				if (!node.textContent?.trim()) continue
				const parent = node.parentElement
				if (!parent || getComputedStyle(parent).display === 'none') continue
				const range = document.createRange()
				range.selectNodeContents(node)
				for (const rect of Array.from(range.getClientRects())) {
					if (rect.width > 0 && rect.height > 0) textRects.push(rect)
				}
			}
		}
		const minClearance =
			figRect && textRects.length > 0
				? Math.min(
						...textRects.flatMap((r) => [
							r.top - figRect.top,
							figRect.bottom - r.bottom,
							r.left - figRect.left,
							figRect.right - r.right
						])
					)
				: -999
		return {
			overflowY: document.documentElement.scrollHeight - window.innerHeight,
			overflowX: document.documentElement.scrollWidth - window.innerWidth,
			figH: figRect ? figRect.height : 0,
			textRectCount: textRects.length,
			minClearance
		}
	})

	expect(metrics.overflowY, 'vertical overflow').toBeLessThanOrEqual(0)
	expect(metrics.overflowX, 'horizontal overflow').toBeLessThanOrEqual(0)
	expect(metrics.textRectCount, 'visible failed-preview text rects').toBeGreaterThan(0)
	expect(
		metrics.minClearance,
		`failed-preview text must stay inside the ${metrics.figH.toFixed(1)}px preview without touching edges`
	).toBeGreaterThanOrEqual(4)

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
	await expect(page.locator('h1')).toHaveText('youtube.com')

	// Start pending copies from footer Copy URL, Share fallback, and WebView banner Copy link.
	await page.getByRole('button', { name: 'Copy URL' }).click()
	await page.getByRole('button', { name: 'Share' }).click()
	await page.getByRole('button', { name: 'Copy link' }).click()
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
	await expect(page.locator('h1')).toHaveText('paste.photos')
	// Prove SPA navigation occurred without destroying the pending promises from youtube.com.
	expect(await page.evaluate(() => /** @type {any} */ (window).__pendingResolvers.length)).toBe(3)

	// Resolve all stale clipboard writes from youtube.com and verify paste.photos stays clean.
	await page.evaluate(async () => {
		const w = /** @type {any} */ (window)
		for (const resolve of w.__pendingResolvers) resolve()
		await new Promise((r) => setTimeout(r, 50))
	})

	expect((await page.locator('.guide-footer-feedback').textContent())?.trim()).toBe('')
	expect(await page.locator('.webview-banner-feedback').count()).toBe(0)

	await context.close()
})
