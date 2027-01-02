import { expect, test } from '@playwright/test'
import { detectDevice, deviceKey } from '../src/lib/device.js'
import { BASE, stubExternal, TINY_SVG } from './helpers/paint-gate.js'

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
		expectedCapture: 'width=360&height=780'
	},
	{
		name: 'iPhone',
		ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'iPhone',
		expectedTab: 'iPhone',
		expectedDevice: 'iphone-26',
		expectedCapture: 'width=360&height=780'
	},
	{
		name: 'iPhone (iOS 18)',
		ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'iPhone',
		expectedTab: 'iPhone',
		expectedDevice: 'iphone-18',
		expectedCapture: 'width=360&height=780'
	},
	{
		name: 'iPad (iPadOS 26)',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
		isMobile: false,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'MacIntel',
		expectedTab: 'iPad',
		expectedDevice: 'ipad',
		expectedCapture: 'width=1024&height=715'
	},
	{
		name: 'iPad (iPadOS 18)',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
		isMobile: false,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'MacIntel',
		expectedTab: 'iPad',
		expectedDevice: 'ipad-18',
		expectedCapture: 'width=1024&height=715'
	},
	{
		name: 'Windows Chrome',
		ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'Win32',
		expectedTab: 'Computer',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1024&height=715'
	},
	{
		name: 'Edge',
		ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'Win32',
		expectedTab: 'Computer',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1024&height=715'
	},
	{
		name: 'Mac Safari',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'MacIntel',
		expectedTab: 'Computer',
		expectedDevice: 'mac-safari',
		expectedCapture: 'width=1024&height=715'
	},
	{
		name: 'Mac Chrome',
		ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'MacIntel',
		expectedTab: 'Computer',
		expectedDevice: 'desktop',
		expectedCapture: 'width=1024&height=715'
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
 * Measure the space of the picture, step rows, tabs, action buttons, and duplicate IDs in the page.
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

		const steps = Array.from(document.querySelectorAll('ol > li'))
			.map((el) => ({
				rect: toRect(el),
				text: (el instanceof HTMLElement ? el.innerText : (el.textContent ?? '')).replace(/\s+/g, ' ').trim()
			}))
			.filter(({ rect }) => rect !== null)

		const tabs = Array.from(document.querySelectorAll('.device-tab')).map((el) => ({
			rect: toRect(el),
			text: (el.textContent ?? '').trim(),
			look: ['color', 'borderBottomColor', 'fontWeight']
				.map((name) => getComputedStyle(el)[/** @type {any} */ (name)])
				.join()
		}))

		const buttons = Array.from(document.querySelectorAll('.webview-banner button, .credit a, .guide-footer button'))
			.map((el) => ({
				rect: toRect(el),
				text: (el.textContent ?? '').replace(/\s+/g, ' ').trim()
			}))
			.filter((item) => item.rect !== null)

		const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id)
		const duplicateIds = ids.length - new Set(ids).size

		return {
			preview: toRect(document.querySelector('.picture')),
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
	for (const item of CASES) {
		const view = `${device.name} ${item.route} ${item.width}x${item.height}`
		test(`first-paint to settled geometry stays within 2px: ${view}`, async ({ browser }) => {
			/** @type {string[]} */
			const failures = []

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
					w.__geoFrames.push({
						preview: toRect(document.querySelector('.picture')),
						steps: Array.from(document.querySelectorAll('ol > li'))
							.map((el) => ({ rect: toRect(el), text: '' }))
							.filter(({ rect }) => rect !== null),
						tabs: Array.from(document.querySelectorAll('.device-tab')).map((el) => ({
							rect: toRect(el),
							text: '',
							look: ''
						})),
						buttons: Array.from(document.querySelectorAll('.webview-banner button, .credit a, .guide-footer button'))
							.map((el) => ({ rect: toRect(el), text: '' }))
							.filter((entry) => entry.rect !== null),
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

			await expect
				.poll(() => imageRequests.length, `${device.name} ${item.width}x${item.height}: website picture`)
				.toBe(1)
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
			const unwantedImages = imageRequests.filter((req) => !req.includes(device.expectedCapture))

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
			if (process.env.REPORT_GEOMETRY) console.log(`GEOMETRY_ROW:${JSON.stringify(row)}`)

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
			const fpTabLooks = firstPaint.tabs.map((t) => t.look)
			const stTabLooks = settled.tabs.map((t) => t.look)
			if (JSON.stringify(fpTabLooks) !== JSON.stringify(stTabLooks)) {
				failures.push(
					`${row.device} ${row.route} ${row.viewport}: first-paint tab highlight changed (${JSON.stringify(fpTabLooks)} -> ${JSON.stringify(stTabLooks)})`
				)
			}

			await context.close()
			expect(failures, failures.join('\n')).toEqual([])
		})
	}
}

test('without JavaScript the steps of every tab can be reached', async ({ browser }) => {
	const guides = [
		{ tab: 'Android', words: 'Install and create shortcut' },
		{ tab: 'iPhone', words: 'Page Menu' },
		{ tab: 'iPad', words: 'View More' },
		{ tab: 'Computer', words: 'Install icon' }
	]
	for (const { route, viewport } of [
		{ route: '/from/youtube.com', viewport: { width: 393, height: 852 } },
		{ route: '/from/r34.app/embed', viewport: { width: 393, height: 852 } },
		{ route: '/from/r34.app/embed', viewport: { width: 300, height: 180 } }
	]) {
		const context = await browser.newContext({
			userAgent: DEVICES[0].ua,
			viewport,
			isMobile: true,
			hasTouch: true,
			javaScriptEnabled: false
		})
		const page = await context.newPage()
		await page.route('**/*', (routeObj) =>
			routeObj.request().url().startsWith(BASE) ? routeObj.continue() : routeObj.abort()
		)
		const response = await page.goto(`${BASE}${route}`)
		expect(response?.status()).toBe(200)

		// Android is open first. Then every tab is opened with a click and again with the keyboard.
		await expect(page.locator('.steps-pane li:visible')).toHaveCount(4)
		for (const { tab, words } of [...guides.slice(1), guides[0]]) {
			await page.locator('label', { hasText: tab }).click()
			await expect(page.locator('[data-for]:visible'), tab).toHaveCount(1)
			await expect(page.locator('[data-for]:visible'), tab).toContainText(words)
		}
		for (const { key, words } of [
			{ key: 'ArrowRight', words: guides[2].words },
			{ key: 'ArrowRight', words: guides[3].words },
			{ key: 'ArrowRight', words: guides[1].words }
		]) {
			await page.keyboard.press(key)
			await expect(page.locator('[data-for]:visible')).toHaveCount(1)
			await expect(page.locator('[data-for]:visible')).toContainText(words)
		}
		const ids = await page.locator('[id]').evaluateAll((all) => all.map((el) => el.id))
		expect(new Set(ids).size).toBe(ids.length)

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
	await stubExternal(page)

	await page.goto(`${BASE}/from/youtube.com`)
	/** @param {string} name */
	const tab = (name) => page.getByRole('tab', { name })
	const pane = page.getByRole('tabpanel')
	/** @param {string} selected */
	const expectSelected = async (selected) => {
		for (const name of ['iPhone', 'Android', 'iPad', 'Computer']) {
			await expect(tab(name)).toHaveAttribute('aria-selected', String(name === selected))
			await expect(tab(name)).toHaveAttribute('tabindex', name === selected ? '0' : '-1')
		}
	}
	await expectSelected('iPhone')

	// Only the active guide is in the page, so a screen reader cannot announce the others.
	await expect(page.locator('[data-for]')).toHaveCount(1)
	await expect(pane).toContainText('Add to Home Screen')
	await expect(pane).not.toContainText('Install and create shortcut')
	await expect(pane).not.toContainText('Add to Dock')
	expect(await page.evaluate(() => document.documentElement.dataset.device)).toBe('iphone-26')
	const ids = await page.locator('[id]').evaluateAll((all) => all.map((el) => el.id))
	expect(new Set(ids).size).toBe(ids.length)

	await tab('iPhone').focus()
	for (const { key, name, words } of [
		{ key: 'ArrowRight', name: 'Android', words: 'Install and create shortcut' },
		{ key: 'ArrowLeft', name: 'iPhone', words: 'Add to Home Screen' },
		{ key: 'ArrowLeft', name: 'Computer', words: 'Install icon' },
		{ key: 'ArrowRight', name: 'iPhone', words: 'Add to Home Screen' },
		{ key: 'End', name: 'Computer', words: 'Install icon' },
		{ key: 'Home', name: 'iPhone', words: 'Add to Home Screen' }
	]) {
		await page.keyboard.press(key)
		await expectSelected(name)
		await expect(tab(name)).toBeFocused()
		await expect(pane).toContainText(words)
	}

	await context.close()

	// Verify detectDevice + deviceKey match expected device keys for all 7 devices
	for (const d of DEVICES) {
		const info = detectDevice({ userAgent: d.ua, maxTouchPoints: d.maxTouchPoints, platform: d.platform })
		expect(deviceKey(info), d.name).toBe(d.expectedDevice)
	}
})
