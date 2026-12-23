import { expect } from '@playwright/test'

export const BASE = process.env.BASE_URL ?? `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT ?? 4173}`
export const TINY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'

/**
 * @typedef {{
 *   waitForPaint: boolean,
 *   paintObserved: boolean,
 *   jsReleasedBeforePaint: boolean,
 *   jsRequestCount: number,
 *   painted: Promise<void>
 * }} PaintGateState
 */

/** @type {WeakMap<import('@playwright/test').Page, PaintGateState>} */
export const paintGateStates = new WeakMap()

/** @typedef {{ status: number, headers: Record<string, string>, body: Buffer }} CachedResponse */

/** @type {Map<string, Promise<CachedResponse>>} */
const immutableAssetCache = new Map()

const HOP_BY_HOP_HEADERS = new Set([
	'connection',
	'content-encoding',
	'content-length',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade'
])

/**
 * Fetch a URL directly in Node and buffer its bytes so Chromium never holds live
 * localhost sockets open across the paint gate (preventing net::ERR_NETWORK_CHANGED).
 * @param {string} url
 * @param {{ method?: string, headers?: Record<string, string>, body?: BodyInit }} [init]
 * @returns {Promise<CachedResponse>}
 */
async function fetchBuffered(url, init = {}) {
	const response = await fetch(url, {
		method: init.method ?? 'GET',
		headers: init.headers,
		body: init.body,
		redirect: 'manual'
	})

	/** @type {Record<string, string>} */
	const headers = {}
	response.headers.forEach((value, key) => {
		if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) headers[key] = value
	})

	const body = Buffer.from(await response.arrayBuffer())
	return { status: response.status, headers, body }
}

/**
 * Fetch a local asset or document in Node, caching content-hashed `/_app/immutable/`
 * GET responses in worker memory so gated `.js` requests fulfill directly from RAM.
 * @param {import('@playwright/test').Request} request
 * @returns {Promise<CachedResponse>}
 */
function fetchLocalResponse(request) {
	const url = request.url()
	const method = request.method()
	const pathname = new URL(url).pathname

	if (method === 'GET' && pathname.startsWith('/_app/immutable/')) {
		let pending = immutableAssetCache.get(url)
		if (!pending) {
			pending = fetchBuffered(url).catch((err) => {
				immutableAssetCache.delete(url)
				throw err
			})
			immutableAssetCache.set(url, pending)
		}
		return pending
	}

	const reqHeaders = request.headers()
	/** @type {Record<string, string>} */
	const forwardHeaders = {}
	for (const [key, value] of Object.entries(reqHeaders)) {
		const lower = key.toLowerCase()
		if (lower === 'host' || lower === 'accept-encoding' || HOP_BY_HOP_HEADERS.has(lower)) continue
		forwardHeaders[key] = value
	}

	const postData = method === 'GET' || method === 'HEAD' ? null : request.postDataBuffer()
	return fetchBuffered(url, {
		method,
		headers: forwardHeaders,
		body: postData ? new Uint8Array(postData) : undefined
	})
}

/**
 * Fulfill a route from memory, ignoring only teardown races after the page has closed.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Route} route
 * @param {CachedResponse} fetched
 */
async function fulfillLocal(page, route, fetched) {
	if (page.isClosed()) return
	try {
		await route.fulfill(fetched)
	} catch (err) {
		if (page.isClosed()) return
		throw err
	}
}

/**
 * Keep tests deterministic: fulfill local requests from memory, stub screenshot/favicon
 * requests, and block other third parties. When `waitForPaint` is set, fetch local `.js`
 * bytes in Node first and fulfill them from memory only after the browser paints the
 * server-rendered HTML (FCP + two animation frames), so hydration-driven layout shifts
 * are always recorded without holding live sockets open.
 * @param {import('@playwright/test').Page} page
 * @param {'fulfill' | 'abort'} [screenshot]
 * @param {{ waitForPaint?: boolean, documentDelayMs?: number }} [options]
 */
export async function stubExternal(page, screenshot = 'fulfill', { waitForPaint = false, documentDelayMs = 0 } = {}) {
	/** @type {PaintGateState} */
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
				const fetched = await fetchLocalResponse(route.request())
				if (documentDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, documentDelayMs))
				return fulfillLocal(page, route, fetched)
			}
			if (waitForPaint && new URL(url).pathname.endsWith('.js')) {
				state.jsRequestCount += 1
				const fetched = await fetchLocalResponse(route.request())
				await state.painted
				if (page.isClosed()) return
				if (!state.paintObserved) state.jsReleasedBeforePaint = true
				return fulfillLocal(page, route, fetched)
			}
			const fetched = await fetchLocalResponse(route.request())
			return fulfillLocal(page, route, fetched)
		}
		if (url.startsWith('https://screenshot.akbal.dev/')) {
			if (screenshot === 'abort') return route.abort()
			return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		if (url.startsWith('https://www.google.com/s2/favicons')) {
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
export async function installClsObserver(page, { ignoreSyntheticMobileInput = false } = {}) {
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
export async function readSettledCls(page) {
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
