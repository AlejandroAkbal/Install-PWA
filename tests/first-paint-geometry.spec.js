import { expect, test } from '@playwright/test'
import { detectDevice } from '../src/lib/device.js'

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const TINY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'

const DEVICES = [
	{
		name: 'Android',
		ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'Linux armv81',
		expectedTab: 'Android',
		expectedDevice: 'android',
		expectedCapture: 'width=360&height=780',
		expectedCutout: 'android-360x780.png',
		forbiddenImages: ['width=1024', 'width=1920', 'ios-1024x715.png', 'desktop-1920x1080.png']
	},
	{
		name: 'iPhone',
		ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'iPhone',
		expectedTab: 'iOS / iPadOS',
		expectedDevice: 'ios',
		expectedCapture: 'width=1024&height=715',
		expectedCutout: 'ios-1024x715.png',
		forbiddenImages: ['width=360', 'width=1920', 'android-360x780.png', 'desktop-1920x1080.png']
	},
	{
		name: 'iPad',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
		isMobile: false,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'MacIntel',
		expectedTab: 'iOS / iPadOS',
		expectedDevice: 'ios',
		expectedCapture: 'width=1024&height=715',
		expectedCutout: 'ios-1024x715.png',
		forbiddenImages: ['width=360', 'width=1920', 'android-360x780.png', 'desktop-1920x1080.png']
	},
	{
		name: 'Windows Chrome',
		ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'Win32',
		expectedTab: 'Desktop',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1920&height=1080',
		expectedCutout: 'desktop-1920x1080.png',
		forbiddenImages: ['width=360', 'width=1024', 'android-360x780.png', 'ios-1024x715.png']
	},
	{
		name: 'Edge',
		ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'Win32',
		expectedTab: 'Desktop',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1920&height=1080',
		expectedCutout: 'desktop-1920x1080.png',
		forbiddenImages: ['width=360', 'width=1024', 'android-360x780.png', 'ios-1024x715.png']
	},
	{
		name: 'Mac Safari',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'MacIntel',
		expectedTab: 'Desktop',
		expectedDevice: 'mac-safari',
		expectedCapture: 'width=1920&height=1080',
		expectedCutout: null,
		forbiddenImages: ['width=360', 'width=1024', 'android-360x780.png', 'ios-1024x715.png', 'desktop-1920x1080.png']
	},
	{
		name: 'Mac Chrome',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'MacIntel',
		expectedTab: 'Desktop',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1920&height=1080',
		expectedCutout: 'desktop-1920x1080.png',
		forbiddenImages: ['width=360', 'width=1024', 'android-360x780.png', 'ios-1024x715.png']
	}
]

const CASES = [
	{ route: '/from/youtube.com', width: 393, height: 852 },
	{ route: '/from/youtube.com', width: 375, height: 667 },
	{ route: '/from/youtube.com', width: 667, height: 375 },
	{ route: '/from/youtube.com', width: 852, height: 393 },
	{ route: '/from/youtube.com', width: 768, height: 1024 },
	{ route: '/from/youtube.com', width: 1280, height: 800 },
	{ route: '/from/youtube.com', width: 1440, height: 900 },
	{ route: '/from/r34.app/embed', width: 393, height: 852 },
	{ route: '/from/r34.app/embed', width: 375, height: 667 },
	{ route: '/from/r34.app/embed', width: 800, height: 340 }
]

/**
 * Compute max position/size delta (px) between two DOMRect snapshots.
 * @param {{ top: number, left: number, width: number, height: number } | null} a
 * @param {{ top: number, left: number, width: number, height: number } | null} b
 */
function rectDelta(a, b) {
	if (!a && !b) return 0
	if (!a || !b) return Math.max(a?.width ?? 0, a?.height ?? 0, b?.width ?? 0, b?.height ?? 0) || 999
	return Math.max(
		Math.abs(a.top - b.top),
		Math.abs(a.left - b.left),
		Math.abs(a.width - b.width),
		Math.abs(a.height - b.height)
	)
}

/**
 * Measure visible preview, step rows, tabs, action buttons, and duplicate IDs in the page.
 * @param {import('@playwright/test').Page} page
 */
async function readSnapshot(page) {
	return page.evaluate(() => {
		/** @param {Element | null} el */
		const toRect = (el) => {
			if (!el) return null
			const r = el.getBoundingClientRect()
			if (r.width <= 0 || r.height <= 0) return null
			return { top: r.top, left: r.left, width: r.width, height: r.height }
		}

		const visibleFigures = Array.from(document.querySelectorAll('figure'))
			.map((el) => toRect(el))
			.filter(Boolean)

		const steps = Array.from(document.querySelectorAll('ol > li')).map((el) => ({
			rect: toRect(el),
			text: (el instanceof HTMLElement ? el.innerText : (el.textContent ?? '')).replace(/\s+/g, ' ').trim()
		}))

		const tabs = Array.from(document.querySelectorAll('.tabs .tab')).map((el) => ({
			rect: toRect(el),
			text: (el.textContent ?? '').trim(),
			bg: getComputedStyle(el).backgroundColor
		}))

		const buttons = Array.from(document.querySelectorAll('main button'))
			.filter((el) => el.getAttribute('role') !== 'tab')
			.map((el) => ({
				rect: toRect(el),
				text: (el.textContent ?? '').replace(/\s+/g, ' ').trim()
			}))
			.filter((item) => item.rect !== null)

		const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
		const duplicateIds = ids.length - new Set(ids).size

		return {
			preview: visibleFigures[0] ?? null,
			visibleFigureCount: visibleFigures.length,
			steps,
			tabs,
			buttons,
			duplicateIds,
			datasetDevice: document.documentElement.dataset.device ?? null
		}
	})
}

/**
 * Compare a baseline snapshot against a candidate snapshot and return per-group pixel deltas.
 * @param {Awaited<ReturnType<typeof readSnapshot>>} base
 * @param {Awaited<ReturnType<typeof readSnapshot>>} next
 */
function compareSnapshots(base, next) {
	const previewPx = rectDelta(base.preview, next.preview)

	let stepsPx = 0
	const stepCount = Math.max(base.steps.length, next.steps.length)
	for (let i = 0; i < stepCount; i += 1) {
		stepsPx = Math.max(stepsPx, rectDelta(base.steps[i]?.rect ?? null, next.steps[i]?.rect ?? null))
	}

	let tabsPx = 0
	const tabCount = Math.max(base.tabs.length, next.tabs.length)
	for (let i = 0; i < tabCount; i += 1) {
		tabsPx = Math.max(tabsPx, rectDelta(base.tabs[i]?.rect ?? null, next.tabs[i]?.rect ?? null))
	}

	let buttonsPx = 0
	const buttonCount = Math.max(base.buttons.length, next.buttons.length)
	for (let i = 0; i < buttonCount; i += 1) {
		buttonsPx = Math.max(buttonsPx, rectDelta(base.buttons[i]?.rect ?? null, next.buttons[i]?.rect ?? null))
	}

	return {
		previewPx: Number(previewPx.toFixed(1)),
		stepsPx: Number(stepsPx.toFixed(1)),
		tabsPx: Number(tabsPx.toFixed(1)),
		buttonsPx: Number(buttonsPx.toFixed(1)),
		maxPx: Number(Math.max(previewPx, stepsPx, tabsPx, buttonsPx).toFixed(1))
	}
}

for (const device of DEVICES) {
	test(`first-paint to settled geometry stays within 2px for ${device.name}`, async ({ browser }) => {
		test.setTimeout(90000)

		/** @type {Array<{ device: string, route: string, viewport: string, previewPx: number, stepsPx: number, tabsPx: number, buttonsPx: number, maxPx: number, unwantedImages: string[] }>} */
		const rows = []
		/** @type {string[]} */
		const failures = []

		for (const item of CASES) {
			const context = await browser.newContext({
				userAgent: device.ua,
				viewport: { width: item.width, height: item.height },
				isMobile: device.isMobile,
				hasTouch: device.hasTouch
			})
			await context.addInitScript(
				({ maxTouchPoints, platform }) => {
					Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => maxTouchPoints })
					Object.defineProperty(navigator, 'platform', { configurable: true, get: () => platform })
				},
				{ maxTouchPoints: device.maxTouchPoints, platform: device.platform }
			)

			const page = await context.newPage()

			/** @type {() => void} */
			let releaseScripts = () => {}
			const scriptsGate = new Promise((resolve) => {
				releaseScripts = () => resolve(undefined)
			})
			/** @type {() => void} */
			let resolvePainted = () => {}
			const painted = new Promise((resolve) => {
				resolvePainted = () => resolve(undefined)
			})

			let jsRequests = 0
			/** @type {string[]} */
			const imageRequests = []

			await page.exposeFunction('__onFirstPaint', () => resolvePainted())
			await page.addInitScript(() => {
				new PerformanceObserver((list) => {
					if (list.getEntriesByName('first-contentful-paint').length > 0) {
						requestAnimationFrame(() => requestAnimationFrame(() => /** @type {any} */ (window).__onFirstPaint?.()))
					}
				}).observe({ type: 'paint', buffered: true })
			})

			await page.route('**/*', async (route) => {
				const url = route.request().url()
				if (url.startsWith(BASE)) {
					const pathname = new URL(url).pathname
					if (pathname.endsWith('.js')) {
						jsRequests += 1
						await scriptsGate
						if (page.isClosed()) return
					}
					if (pathname.startsWith('/media/img/')) {
						imageRequests.push(url)
					}
					return route.continue()
				}
				if (url.startsWith('https://screenshot.akbal.dev/')) {
					imageRequests.push(url)
					return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
				}
				return route.abort()
			})

			const navPromise = page.goto(`${BASE}${item.route}`, { waitUntil: 'load' })
			await painted

			// Capture pure first-paint geometry while module scripts are still held.
			const firstPaint = await readSnapshot(page)

			// Record every animation frame while hydration runs so transient unmounts/jumps are caught.
			await page.evaluate(() => {
				const w = /** @type {any} */ (window)
				w.__geoFrames = []
				w.__geoRunning = true
				/** @param {Element | null} el */
				const toRect = (el) => {
					if (!el) return null
					const r = el.getBoundingClientRect()
					if (r.width <= 0 || r.height <= 0) return null
					return { top: r.top, left: r.left, width: r.width, height: r.height }
				}
				const sample = () => {
					const visibleFigures = Array.from(document.querySelectorAll('figure'))
						.map((el) => toRect(el))
						.filter(Boolean)
					w.__geoFrames.push({
						preview: visibleFigures[0] ?? null,
						steps: Array.from(document.querySelectorAll('ol > li')).map((el) => ({ rect: toRect(el), text: '' })),
						tabs: Array.from(document.querySelectorAll('.tabs .tab')).map((el) => ({
							rect: toRect(el),
							text: '',
							bg: ''
						})),
						buttons: Array.from(document.querySelectorAll('main button'))
							.filter((el) => el.getAttribute('role') !== 'tab')
							.map((el) => ({ rect: toRect(el), text: '' }))
							.filter((entry) => entry.rect !== null),
						visibleFigureCount: visibleFigures.length,
						duplicateIds: 0,
						datasetDevice: null
					})
					if (w.__geoRunning) requestAnimationFrame(sample)
				}
				requestAnimationFrame(sample)
			})

			releaseScripts()
			await navPromise
			await expect(page.getByRole('tab', { name: device.expectedTab })).toHaveAttribute('aria-selected', 'true')

			await page.evaluate(
				() =>
					new Promise((resolve) => {
						let n = 0
						const tick = () => {
							n += 1
							if (n >= 5) {
								const w = /** @type {any} */ (window)
								w.__geoRunning = false
								resolve(undefined)
								return
							}
							requestAnimationFrame(tick)
						}
						requestAnimationFrame(tick)
					})
			)

			const settled = await readSnapshot(page)
			/** @type {Array<Awaited<ReturnType<typeof readSnapshot>>>} */
			const frames = await page.evaluate(() => /** @type {any} */ (window).__geoFrames ?? [])

			const settledDelta = compareSnapshots(firstPaint, settled)
			let maxPreviewPx = settledDelta.previewPx
			let maxStepsPx = settledDelta.stepsPx
			let maxTabsPx = settledDelta.tabsPx
			let maxButtonsPx = settledDelta.buttonsPx

			for (const frame of frames) {
				const d = compareSnapshots(firstPaint, frame)
				maxPreviewPx = Math.max(maxPreviewPx, d.previewPx)
				maxStepsPx = Math.max(maxStepsPx, d.stepsPx)
				maxTabsPx = Math.max(maxTabsPx, d.tabsPx)
				maxButtonsPx = Math.max(maxButtonsPx, d.buttonsPx)
			}

			const maxPx = Number(Math.max(maxPreviewPx, maxStepsPx, maxTabsPx, maxButtonsPx).toFixed(1))
			const unwantedImages = imageRequests.filter((req) => device.forbiddenImages.some((bad) => req.includes(bad)))

			const row = {
				device: device.name,
				route: item.route,
				viewport: `${item.width}x${item.height}`,
				previewPx: Number(maxPreviewPx.toFixed(1)),
				stepsPx: Number(maxStepsPx.toFixed(1)),
				tabsPx: Number(maxTabsPx.toFixed(1)),
				buttonsPx: Number(maxButtonsPx.toFixed(1)),
				maxPx,
				unwantedImages
			}
			rows.push(row)

			if (jsRequests === 0) {
				failures.push(`${row.device} ${row.route} ${row.viewport}: scripts were not gated`)
			}
			if (maxPx > 2) {
				failures.push(
					`${row.device} ${row.route} ${row.viewport}: max=${maxPx}px (preview=${row.previewPx}, steps=${row.stepsPx}, tabs=${row.tabsPx}, buttons=${row.buttonsPx})`
				)
			}
			if (firstPaint.duplicateIds > 0 || settled.duplicateIds > 0) {
				failures.push(
					`${row.device} ${row.route} ${row.viewport}: duplicate IDs (fp=${firstPaint.duplicateIds}, settled=${settled.duplicateIds})`
				)
			}
			if (unwantedImages.length > 0) {
				failures.push(`${row.device} ${row.route} ${row.viewport}: unwanted images ${unwantedImages.join(', ')}`)
			}
			const fpStepTexts = firstPaint.steps.map((s) => s.text)
			const stStepTexts = settled.steps.map((s) => s.text)
			if (JSON.stringify(fpStepTexts) !== JSON.stringify(stStepTexts)) {
				failures.push(
					`${row.device} ${row.route} ${row.viewport}: first-paint steps changed (${JSON.stringify(fpStepTexts)} -> ${JSON.stringify(stStepTexts)})`
				)
			}
			const fpTabBgs = firstPaint.tabs.map((t) => t.bg)
			const stTabBgs = settled.tabs.map((t) => t.bg)
			if (JSON.stringify(fpTabBgs) !== JSON.stringify(stTabBgs)) {
				failures.push(
					`${row.device} ${row.route} ${row.viewport}: first-paint tab highlight changed (${JSON.stringify(fpTabBgs)} -> ${JSON.stringify(stTabBgs)})`
				)
			}

			await context.close()
		}

		if (process.env.REPORT_GEOMETRY) {
			console.log(`GEOMETRY_ROWS:${JSON.stringify(rows)}`)
		}

		expect(failures, failures.join('\n')).toEqual([])
	})
}

test('without JavaScript every tab content and preview can be reached', async ({ browser }) => {
	for (const { route, viewport, expectPreview } of [
		{ route: '/from/youtube.com', viewport: { width: 393, height: 852 }, expectPreview: true },
		{ route: '/from/r34.app/embed', viewport: { width: 393, height: 852 }, expectPreview: true },
		{ route: '/from/r34.app/embed', viewport: { width: 300, height: 180 }, expectPreview: false }
	]) {
		const context = await browser.newContext({
			userAgent: DEVICES[0].ua,
			viewport,
			isMobile: true,
			hasTouch: true,
			javaScriptEnabled: false
		})
		const page = await context.newPage()
		await page.route('**/*', (routeObj) => {
			const url = routeObj.request().url()
			if (url.startsWith(BASE)) return routeObj.continue()
			if (url.startsWith('https://screenshot.akbal.dev/')) {
				return routeObj.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
			}
			return routeObj.abort()
		})

		const response = await page.goto(`${BASE}${route}`)
		expect(response?.status()).toBe(200)

		const readVisibleSteps = () =>
			page.evaluate(() => {
				const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
				const visibleFigures = Array.from(document.querySelectorAll('figure'))
					.filter((el) => el.getBoundingClientRect().width > 0)
					.map((el) => ({
						width: el.querySelector('img')?.getAttribute('width'),
						height: el.querySelector('img')?.getAttribute('height')
					}))
				const pane = document.querySelector('.steps-pane')
				return {
					text: pane instanceof HTMLElement ? pane.innerText : '',
					visibleFigures,
					duplicateIds: ids.length - new Set(ids).size
				}
			})

		// Default: Android visible, other tabs hidden
		const androidState = await readVisibleSteps()
		expect(androidState.text).toContain('Install App')
		expect(androidState.text).toContain('More')
		expect(androidState.text).not.toContain('Find the Install button')
		expect(androidState.text).not.toContain('Add to Dock')
		expect(androidState.duplicateIds).toBe(0)
		if (expectPreview) expect(androidState.visibleFigures).toEqual([{ width: '360', height: '780' }])

		// Switch to iOS / iPadOS without JS
		await page.locator('label', { hasText: 'iOS / iPadOS' }).click()
		const iosState = await readVisibleSteps()
		expect(iosState.text).toContain('Share')
		expect(iosState.text).toContain('Add to Home Screen')
		expect(iosState.text).not.toContain('Install App')
		if (expectPreview) expect(iosState.visibleFigures).toEqual([{ width: '1024', height: '715' }])

		// Switch to Desktop without JS
		await page.locator('label', { hasText: 'Desktop' }).click()
		const desktopState = await readVisibleSteps()
		expect(desktopState.text).toContain('Find the Install button')
		expect(desktopState.text).toContain('from your Desktop')
		expect(desktopState.text).not.toContain('Install App')
		expect(desktopState.text).not.toContain('Add to Home Screen')
		if (expectPreview) expect(desktopState.visibleFigures).toEqual([{ width: '1920', height: '1080' }])

		await context.close()
	}
})

test('tabs keyboard navigation, ARIA state, screen-reader isolation, and boot script agreement', async ({
	browser
}) => {
	const context = await browser.newContext({
		userAgent: DEVICES[1].ua,
		viewport: { width: 393, height: 852 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await page.route('**/*', (routeObj) => {
		const url = routeObj.request().url()
		if (url.startsWith(BASE)) return routeObj.continue()
		if (url.startsWith('https://screenshot.akbal.dev/')) {
			return routeObj.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		return routeObj.abort()
	})

	await page.goto(`${BASE}/from/youtube.com`)
	const iosTab = page.getByRole('tab', { name: 'iOS / iPadOS' })
	const desktopTab = page.getByRole('tab', { name: 'Desktop' })
	const androidTab = page.getByRole('tab', { name: 'Android' })

	await expect(iosTab).toHaveAttribute('aria-selected', 'true')
	await expect(androidTab).toHaveAttribute('aria-selected', 'false')
	await expect(desktopTab).toHaveAttribute('aria-selected', 'false')

	// Only active device guide exists in DOM (hidden guides cannot be announced)
	const iosDom = await page.evaluate(() => ({
		figures: document.querySelectorAll('figure').length,
		stepsText: document.querySelector('.steps-pane')?.textContent ?? '',
		ids: (() => {
			const list = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
			return list.length - new Set(list).size
		})(),
		datasetDevice: document.documentElement.dataset.device
	}))
	expect(iosDom.figures).toBe(1)
	expect(iosDom.ids).toBe(0)
	expect(iosDom.datasetDevice).toBe('ios')
	expect(iosDom.stepsText).toContain('Add to Home Screen')
	expect(iosDom.stepsText).not.toContain('Install App')
	expect(iosDom.stepsText).not.toContain('Add to Dock')

	// Keyboard navigation across tabs
	await iosTab.focus()
	await page.keyboard.press('ArrowRight')
	await expect(desktopTab).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('.steps-pane')).toContainText('from your Desktop')
	expect(await page.locator('.steps-pane').textContent()).not.toContain('Add to Home Screen')

	await page.keyboard.press('Home')
	await expect(androidTab).toHaveAttribute('aria-selected', 'true')
	await expect(page.locator('.steps-pane')).toContainText('Install App')

	await page.keyboard.press('End')
	await expect(desktopTab).toHaveAttribute('aria-selected', 'true')

	await context.close()

	// Verify detectDevice matches expected device keys for all 7 devices
	for (const d of DEVICES) {
		const info = detectDevice({ userAgent: d.ua, maxTouchPoints: d.maxTouchPoints, platform: d.platform })
		const key =
			info.tab === 1
				? 'ios'
				: info.tab === 2
					? info.os === 'macos' && info.browser === 'safari'
						? 'mac-safari'
						: 'desktop'
					: 'android'
		expect(key, d.name).toBe(d.expectedDevice)
	}
})
