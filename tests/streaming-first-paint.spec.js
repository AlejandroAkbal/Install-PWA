import { expect, test } from '@playwright/test'

const UTF8_ENCODER = new TextEncoder()

const BASE = process.env.BASE_URL ?? 'http://localhost:4173'
const TINY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'

const PROFILES = [
	{
		name: 'iPhone',
		ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'iPhone'
	},
	{
		name: 'Android',
		ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
		isMobile: true,
		hasTouch: true,
		maxTouchPoints: 5,
		platform: 'Linux armv81'
	},
	{
		name: 'Windows',
		ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
		isMobile: false,
		hasTouch: false,
		maxTouchPoints: 0,
		platform: 'Win32'
	}
]

const INSTAGRAM_IPHONE = {
	name: 'iPhone WebView',
	ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0',
	isMobile: true,
	hasTouch: true,
	maxTouchPoints: 5,
	platform: 'iPhone'
}

const GUIDE_VIEWPORTS = [
	{ width: 393, height: 852 },
	{ width: 375, height: 667 },
	{ width: 667, height: 375 },
	{ width: 1280, height: 800 }
]

const EMBED_VIEWPORTS = [
	{ width: 393, height: 852 },
	{ width: 800, height: 340 }
]

/**
 * Find byte offsets right after each closing marker in UTF-8 HTML.
 * @param {string} html
 * @param {Array<{ label: string, pattern: string | RegExp, occurrence?: number, waitSelector: string }>} specs
 */
function findCutPoints(html, specs) {
	/** @type {Array<{ label: string, byteOffset: number, waitSelector: string }>} */
	const cuts = []
	const totalBytes = UTF8_ENCODER.encode(html).byteLength
	for (const spec of specs) {
		const target = spec.occurrence ?? 1
		let found = -1
		if (typeof spec.pattern === 'string') {
			let pos = 0
			for (let n = 0; n < target; n += 1) {
				const idx = html.indexOf(spec.pattern, pos)
				if (idx === -1) {
					found = -1
					break
				}
				found = idx + spec.pattern.length
				pos = found
			}
		} else {
			const re = new RegExp(
				spec.pattern.source,
				spec.pattern.flags.includes('g') ? spec.pattern.flags : `${spec.pattern.flags}g`
			)
			let count = 0
			for (const m of html.matchAll(re)) {
				count += 1
				if (count === target && m.index !== undefined) {
					found = m.index + m[0].length
					break
				}
			}
		}
		if (found === -1) continue
		const byteOffset = UTF8_ENCODER.encode(html.slice(0, found)).byteLength
		if (byteOffset > 0 && byteOffset < totalBytes) {
			cuts.push({ label: spec.label, byteOffset, waitSelector: spec.waitSelector })
		}
	}
	return cuts
}

/**
 * Expected cut-point label list for each route so silent marker drift fails immediately.
 * @param {string} route
 */
function expectedCutLabelsForRoute(route) {
	if (route.endsWith('/embed')) {
		return [
			'after-title',
			'after-tabs',
			'after-fig-android',
			'after-fig-ios',
			'after-preview-stage',
			'after-step-1',
			'after-step-2-hint',
			'after-done'
		]
	}

	if (route.startsWith('/from/invalid:')) {
		return ['after-h1', 'after-p']
	}

	if (route === '/') {
		return ['after-header', 'after-h1', 'after-form', 'after-main', 'after-wave-svg']
	}

	return [
		'after-header',
		'after-head',
		'after-tabs',
		'after-banner',
		'after-fig-android',
		'after-fig-ios',
		'after-preview-stage',
		'after-step-1',
		'after-step-2',
		'after-step-3-hint',
		'after-steps',
		'after-guide-footer'
	]
}

/**
 * Build main-element cut points for a route's real SSR HTML.
 * @param {string} route
 * @param {string} html
 */
function cutPointsForRoute(route, html) {
	if (route.endsWith('/embed')) {
		return findCutPoints(html, [
			{ label: 'after-title', pattern: '</section>', occurrence: 1, waitSelector: 'main h1' },
			{ label: 'after-tabs', pattern: /Desktop<\/label>\s*<\/div>/, occurrence: 1, waitSelector: '.tabs .tab' },
			{ label: 'after-fig-android', pattern: '</figure>', occurrence: 1, waitSelector: 'figure' },
			{ label: 'after-fig-ios', pattern: '</figure>', occurrence: 2, waitSelector: 'figure' },
			{
				label: 'after-preview-stage',
				pattern: /<\/figure>\s*<\/div>\s*<\/div>/,
				occurrence: 1,
				waitSelector: '.preview-stage'
			},
			{ label: 'after-step-1', pattern: '</li>', occurrence: 1, waitSelector: 'ol > li' },
			{ label: 'after-step-2-hint', pattern: '</li>', occurrence: 2, waitSelector: 'ol > li:nth-child(2)' },
			{ label: 'after-done', pattern: '</section>', occurrence: 2, waitSelector: 'ol > li:nth-child(3)' }
		])
	}

	if (route.startsWith('/from/invalid:')) {
		return findCutPoints(html, [
			{ label: 'after-h1', pattern: '</h1>', occurrence: 1, waitSelector: 'h1' },
			{ label: 'after-p', pattern: '</p>', occurrence: 1, waitSelector: 'p' }
		])
	}

	if (route === '/') {
		return findCutPoints(html, [
			{ label: 'after-header', pattern: '</header>', occurrence: 1, waitSelector: 'header' },
			{ label: 'after-h1', pattern: '</h1>', occurrence: 1, waitSelector: 'main h1' },
			{ label: 'after-form', pattern: '</form>', occurrence: 1, waitSelector: 'main form' },
			{ label: 'after-main', pattern: '</main>', occurrence: 1, waitSelector: 'main img' },
			{ label: 'after-wave-svg', pattern: '</svg>', occurrence: 1, waitSelector: 'main + svg' }
		])
	}

	return findCutPoints(html, [
		{ label: 'after-header', pattern: '</header>', occurrence: 1, waitSelector: 'header' },
		{ label: 'after-head', pattern: '</section>', occurrence: 1, waitSelector: '.guide-head h2' },
		{ label: 'after-tabs', pattern: /Desktop<\/label>\s*<\/div>/, occurrence: 1, waitSelector: '.tabs .tab' },
		{ label: 'after-banner', pattern: /Copy link<\/button>\s*<\/div>/, occurrence: 1, waitSelector: '.webview-banner' },
		{ label: 'after-fig-android', pattern: '</figure>', occurrence: 1, waitSelector: 'figure' },
		{ label: 'after-fig-ios', pattern: '</figure>', occurrence: 2, waitSelector: 'figure' },
		{
			label: 'after-preview-stage',
			pattern: /<\/figure>\s*<\/div>\s*<\/div>/,
			occurrence: 1,
			waitSelector: '.preview-stage'
		},
		{ label: 'after-step-1', pattern: '</li>', occurrence: 1, waitSelector: 'ol > li' },
		{ label: 'after-step-2', pattern: '</li>', occurrence: 2, waitSelector: 'ol > li:nth-child(2)' },
		{ label: 'after-step-3-hint', pattern: '</li>', occurrence: 3, waitSelector: 'ol > li:nth-child(3)' },
		{ label: 'after-steps', pattern: '</section>', occurrence: 2, waitSelector: 'ol > li:nth-child(4)' },
		{ label: 'after-guide-footer', pattern: '</main>', occurrence: 1, waitSelector: '.guide-footer' }
	])
}

/**
 * Start a local HTTP proxy that pauses HTML delivery at a configurable byte offset
 * while passing CSS/JS/static assets straight through to BASE.
 */
async function startStreamingProxy() {
	/** @type {{ route: string, byteOffset: number, onChunkSent: () => void, release: Promise<void> } | null} */
	let activeCut = null

	const httpSpecifier = 'node:http'
	/** @type {{ createServer: (handler: (req: { url?: string, headers: Record<string, string | string[] | undefined> }, res: { headersSent: boolean, destroyed: boolean, writeHead: (code: number, headers?: Record<string, string>) => void, flushHeaders: () => void, write: (chunk: Uint8Array | string) => void, end: (chunk?: Uint8Array | string) => void }) => void) => { listen: (port: number, host: string, cb: () => void) => void, address: () => { port: number } | string | null, close: (cb: () => void) => void } }} */
	const http = await import(httpSpecifier)

	const server = http.createServer(async (req, res) => {
		const reqPath = req.url ?? '/'
		const upstreamUrl = `${BASE}${reqPath}`
		try {
			const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : ''
			const accept = typeof req.headers.accept === 'string' ? req.headers.accept : '*/*'
			const upstream = await fetch(upstreamUrl, {
				headers: {
					'user-agent': ua,
					accept
				},
				redirect: 'manual'
			})

			const contentType = upstream.headers.get('content-type') ?? ''
			const headers = /** @type {Record<string, string>} */ ({})
			upstream.headers.forEach((value, key) => {
				const lower = key.toLowerCase()
				if (lower === 'content-length' || lower === 'content-encoding' || lower === 'transfer-encoding') return
				headers[key] = value
			})

			const body = new Uint8Array(await upstream.arrayBuffer())

			if (activeCut && reqPath === activeCut.route && contentType.includes('text/html')) {
				const cut = activeCut
				activeCut = null
				res.writeHead(upstream.status, headers)
				res.flushHeaders()
				res.write(body.subarray(0, cut.byteOffset))
				cut.onChunkSent()
				await cut.release
				if (!res.destroyed) {
					res.end(body.subarray(cut.byteOffset))
				}
				return
			}

			headers['content-length'] = String(body.byteLength)
			res.writeHead(upstream.status, headers)
			res.end(body)
		} catch (err) {
			if (!res.headersSent) res.writeHead(502)
			res.end(String(err))
		}
	})

	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)))
	const addr = server.address()
	const port = typeof addr === 'object' && addr ? addr.port : 0

	return {
		origin: `http://127.0.0.1:${port}`,
		/**
		 * Arm the next HTML request to `route` to pause at `byteOffset`.
		 * @param {string} route
		 * @param {number} byteOffset
		 */
		armCut(route, byteOffset) {
			/** @type {() => void} */
			let resolveSent = () => {}
			/** @type {() => void} */
			let releaseStream = () => {}
			const chunkSent = new Promise((resolve) => {
				resolveSent = () => resolve(undefined)
			})
			const release = new Promise((resolve) => {
				releaseStream = () => resolve(undefined)
			})
			activeCut = { route, byteOffset, onChunkSent: resolveSent, release }
			return { chunkSent, releaseStream }
		},
		async close() {
			await new Promise((resolve) => server.close(() => resolve(undefined)))
		}
	}
}

/**
 * Snapshot bounding rects of every visible tracked element currently painted on the page.
 * @param {import('@playwright/test').Page} page
 */
async function readVisibleRects(page) {
	return page.evaluate(() => {
		/** @type {Record<string, { top: number, left: number, width: number, height: number }>} */
		const rects = {}

		/**
		 * @param {string} key
		 * @param {Element | null} el
		 */
		const add = (key, el) => {
			if (!el) return
			const r = el.getBoundingClientRect()
			if (r.width <= 0 || r.height <= 0) return
			rects[key] = { top: r.top, left: r.left, width: r.width, height: r.height }
		}

		add('header', document.querySelector('header'))
		add('header-logo', document.querySelector('header img'))
		add('h1', document.querySelector('h1'))
		add('guide-head', document.querySelector('.guide-head'))
		add('guide-subtitle', document.querySelector('.guide-head h2'))
		add('webview-banner', document.querySelector('.webview-banner'))
		add('home-body', document.querySelector('main p'))
		add('home-form', document.querySelector('main form'))
		add('home-input', document.querySelector('main form input'))
		add('home-submit', document.querySelector('main form button'))
		add('error-p', document.querySelector('body > div > p'))

		const tabs = Array.from(document.querySelectorAll('.tabs .tab'))
		tabs.forEach((el, idx) => add(`tab-${idx}`, el))

		const visibleFigure = Array.from(document.querySelectorAll('figure')).find((el) => {
			const r = el.getBoundingClientRect()
			return r.width > 0 && r.height > 0
		})
		add('preview', visibleFigure ?? null)

		const steps = Array.from(document.querySelectorAll('ol > li'))
		steps.forEach((el, idx) => add(`step-${idx + 1}`, el))

		const hintBtn = document.querySelector('.hint-tooltip button')
		add('hint-button', hintBtn)

		add('guide-footer', document.querySelector('.guide-footer'))
		const footerButtons = Array.from(document.querySelectorAll('.guide-footer button'))
		footerButtons.forEach((el, idx) => add(`footer-btn-${idx}`, el))

		return rects
	})
}

/**
 * Compare every element already visible in `partial` against its settled rect in `settled`.
 * @param {Record<string, { top: number, left: number, width: number, height: number }>} partial
 * @param {Record<string, { top: number, left: number, width: number, height: number }>} settled
 */
function maxShiftBetween(partial, settled) {
	let maxPx = 0
	let worstKey = ''
	let worstDetail = ''
	for (const [key, a] of Object.entries(partial)) {
		const b = settled[key]
		if (!b) {
			return { maxPx: 999, worstKey: key, worstDetail: `${key} disappeared` }
		}
		const dy = Math.abs(a.top - b.top)
		const dx = Math.abs(a.left - b.left)
		const dw = Math.abs(a.width - b.width)
		const dh = Math.abs(a.height - b.height)
		const delta = Math.max(dy, dx, dw, dh)
		if (delta > maxPx) {
			maxPx = delta
			worstKey = key
			worstDetail = `${key}: top ${a.top.toFixed(1)}->${b.top.toFixed(1)}, h ${a.height.toFixed(1)}->${b.height.toFixed(1)}, left ${a.left.toFixed(1)}->${b.left.toFixed(1)}, w ${a.width.toFixed(1)}->${b.width.toFixed(1)}`
		}
	}
	return { maxPx, worstKey, worstDetail }
}

/**
 * Measure streaming stability across all cut points for one (profile, route, viewport).
 * @param {import('@playwright/test').Browser} browser
 * @param {Awaited<ReturnType<typeof startStreamingProxy>>} proxy
 * @param {{ name: string, ua: string, isMobile: boolean, hasTouch: boolean, maxTouchPoints: number, platform: string }} profile
 * @param {string} route
 * @param {{ width: number, height: number }} viewport
 * @param {Array<{ label: string, byteOffset: number, waitSelector: string }>} cuts
 */
async function measureRouteStreaming(browser, proxy, profile, route, viewport, cuts) {
	const context = await browser.newContext({
		userAgent: profile.ua,
		viewport,
		isMobile: profile.isMobile,
		hasTouch: profile.hasTouch
	})
	await context.addInitScript(
		({ maxTouchPoints, platform }) => {
			Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => maxTouchPoints })
			Object.defineProperty(navigator, 'platform', { configurable: true, get: () => platform })
		},
		{ maxTouchPoints: profile.maxTouchPoints, platform: profile.platform }
	)

	const page = await context.newPage()
	await page.route('**/*', (r) => {
		const url = r.request().url()
		if (url.startsWith(proxy.origin)) return r.continue()
		if (url.startsWith('https://screenshot.akbal.dev/')) {
			return r.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		return r.abort()
	})

	let worstPx = 0
	let worstCut = ''
	let worstDetail = ''
	/** @type {string[]} */
	const failures = []

	for (const cut of cuts) {
		const { chunkSent, releaseStream } = proxy.armCut(route, cut.byteOffset)
		const navPromise = page.goto(`${proxy.origin}${route}`, { waitUntil: 'load' })

		try {
			await chunkSent
			await page.waitForSelector(cut.waitSelector, { state: 'attached', timeout: 10000 })
			// Let stylesheets finish, then check whether the browser painted while HTML was paused.
			// When <link rel="expect" blocking="render"> holds rendering, no paint occurs before release.
			const pauseState = await page.evaluate(
				() =>
					new Promise((resolve) => {
						const checkPaint = () => {
							let rafs = 0
							let done = false
							const timer = setTimeout(() => {
								if (done) return
								done = true
								const paints = performance.getEntriesByType('paint').length
								resolve({ painted: paints > 0 || rafs >= 2 })
							}, 120)
							const tick = () => {
								rafs += 1
								if (rafs >= 2 && !done) {
									done = true
									clearTimeout(timer)
									resolve({ painted: true })
									return
								}
								if (!done) requestAnimationFrame(tick)
							}
							requestAnimationFrame(tick)
						}
						const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
						if (links.every((l) => /** @type {HTMLLinkElement} */ (l).sheet)) {
							checkPaint()
							return
						}
						let pending = links.filter((l) => !(/** @type {HTMLLinkElement} */ (l).sheet)).length
						const done = () => {
							pending -= 1
							if (pending <= 0) checkPaint()
						}
						for (const l of links) {
							if (!(/** @type {HTMLLinkElement} */ (l).sheet)) {
								l.addEventListener('load', done, { once: true })
								l.addEventListener('error', done, { once: true })
							}
						}
					})
			)

			const partial = pauseState.painted ? await readVisibleRects(page) : null
			releaseStream()
			await navPromise

			await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, undefined, {
				timeout: 10000
			})
			await page.evaluate(
				() =>
					new Promise((resolve) => {
						let n = 0
						const tick = () => {
							n += 1
							if (n >= 4) return resolve(undefined)
							requestAnimationFrame(tick)
						}
						requestAnimationFrame(tick)
					})
			)

			const settled = await readVisibleRects(page)
			const diff = partial ? maxShiftBetween(partial, settled) : { maxPx: 0, worstKey: '', worstDetail: '' }
			if (diff.maxPx > worstPx) {
				worstPx = diff.maxPx
				worstCut = cut.label
				worstDetail = diff.worstDetail
			}
			if (diff.maxPx > 2) {
				failures.push(
					`${profile.name} ${route} ${viewport.width}x${viewport.height} @ ${cut.label}: ${diff.maxPx.toFixed(1)}px (${diff.worstDetail})`
				)
			}
		} finally {
			releaseStream()
			await navPromise.catch(() => {})
		}
	}

	await context.close()
	return {
		profile: profile.name,
		route,
		viewport: `${viewport.width}x${viewport.height}`,
		cutsTested: cuts.length,
		worstPx: Number(worstPx.toFixed(1)),
		worstCut,
		worstDetail,
		failures
	}
}

test('streaming partial HTML never shifts already-painted elements by more than 2px across guide, embed, home, and error pages', async ({
	browser,
	request
}) => {
	test.setTimeout(180000)

	const proxy = await startStreamingProxy()
	/** @type {Record<string, Array<{ label: string, byteOffset: number, waitSelector: string }>>} */
	const routeCuts = {}
	for (const route of ['/from/youtube.com', '/from/r34.app/embed', '/', '/from/invalid:domain:test']) {
		const res = await request.get(`${BASE}${route}`)
		const html = await res.text()
		routeCuts[route] = cutPointsForRoute(route, html)
		expect(
			routeCuts[route].map((cut) => cut.label),
			`cut points for ${route}`
		).toEqual(expectedCutLabelsForRoute(route))
	}

	/** @type {Array<Awaited<ReturnType<typeof measureRouteStreaming>>>} */
	const results = []
	/** @type {string[]} */
	const allFailures = []

	try {
		// Guide page across iPhone, Android, Windows at all 4 required viewports
		for (const profile of PROFILES) {
			for (const viewport of GUIDE_VIEWPORTS) {
				const r = await measureRouteStreaming(
					browser,
					proxy,
					profile,
					'/from/youtube.com',
					viewport,
					routeCuts['/from/youtube.com']
				)
				results.push(r)
				allFailures.push(...r.failures)
			}
		}

		// Guide page with in-app WebView banner visible
		for (const viewport of [
			{ width: 393, height: 852 },
			{ width: 375, height: 667 }
		]) {
			const r = await measureRouteStreaming(
				browser,
				proxy,
				INSTAGRAM_IPHONE,
				'/from/youtube.com',
				viewport,
				routeCuts['/from/youtube.com']
			)
			results.push(r)
			allFailures.push(...r.failures)
		}

		// Embed page across iPhone, Android, Windows at 393x852 and 800x340
		for (const profile of PROFILES) {
			for (const viewport of EMBED_VIEWPORTS) {
				const r = await measureRouteStreaming(
					browser,
					proxy,
					profile,
					'/from/r34.app/embed',
					viewport,
					routeCuts['/from/r34.app/embed']
				)
				results.push(r)
				allFailures.push(...r.failures)
			}
		}

		// Homepage and error page across representative mobile & desktop viewports
		for (const route of ['/', '/from/invalid:domain:test']) {
			for (const { profile, viewport } of [
				{ profile: PROFILES[0], viewport: { width: 393, height: 852 } },
				{ profile: PROFILES[2], viewport: { width: 1280, height: 800 } }
			]) {
				const r = await measureRouteStreaming(browser, proxy, profile, route, viewport, routeCuts[route])
				results.push(r)
				allFailures.push(...r.failures)
			}
		}
	} finally {
		await proxy.close()
	}

	if (process.env.REPORT_STREAMING) {
		console.log(`STREAMING_ROWS:${JSON.stringify(results)}`)
	}

	expect(allFailures, allFailures.join('\n')).toEqual([])
})
