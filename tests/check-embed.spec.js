import { spawn } from 'node:child_process'
import http from 'node:http'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { SITE_ORIGIN } from '../src/lib/domain.js'

const APP_PORT = 4214
const UPSTREAM_PORT = 4215
const APP_BASE = `http://127.0.0.1:${APP_PORT}`
const TINY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'
const LONG_VALID_DOMAIN = 'very-long-subdomain-name-for-layout-check-1234567890.second-label-example-1234567890.example'

/** @type {http.Server | null} */
let upstreamServer = null
/** @type {import('node:child_process').ChildProcess | null} */
let appProcess = null
let fixableFixed = false
let slowHits = 0
/** @type {Record<string, number>} */
let upstreamHits = {}
let clientIpCounter = 0

/** Each test gets its own client IP via adapter-node ADDRESS_HEADER so serial tests do not share one 30/min bucket. */
function nextClientHeaders() {
	clientIpCounter += 1
	return { 'x-forwarded-for': `198.51.100.${clientIpCounter}` }
}

/** @param {http.ServerResponse} res @param {string} body @param {number} [status] */
function sendHtml(res, body, status = 200) {
	res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
	res.end(body)
}

/** @param {http.ServerResponse} res @param {unknown} data */
function sendManifest(res, data) {
	res.writeHead(200, { 'content-type': 'application/manifest+json' })
	res.end(JSON.stringify(data))
}

/** @param {string} url @param {number} [timeoutMs] */
async function waitForServer(url, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		try {
			if ((await fetch(url)).status < 500) return
		} catch {
			// Server still starting.
		}
		await new Promise((r) => setTimeout(r, 100))
	}
	throw new Error(`Timed out waiting for ${url}`)
}

/** @param {import('@playwright/test').Page} page */
async function stubExternalAssets(page) {
	await page.route('**/*', async (route) => {
		const url = route.request().url()
		if (url.startsWith(APP_BASE)) return route.continue()
		if (url.startsWith('https://screenshot.akbal.dev/') || url.startsWith('https://www.google.com/s2/favicons')) {
			return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TINY_SVG })
		}
		return route.abort()
	})
}

/** @param {import('@playwright/test').Page} page */
async function installClsObserver(page) {
	await page.addInitScript(() => {
		const w = /** @type {any} */ (window)
		w.__cls = 0
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				const shift = /** @type {any} */ (entry)
				if (!shift.hadRecentInput) w.__cls += shift.value
			}
		}).observe({ type: 'layout-shift', buffered: true })
	})
}

/** @param {import('@playwright/test').Page} page */
async function readSettledCls(page) {
	return page.evaluate(
		() =>
			new Promise((resolveCls) => {
				const w = /** @type {any} */ (window)
				let prev = -1
				let stable = 0
				let frames = 0
				const tick = () => {
					frames += 1
					if (document.readyState === 'complete' && w.__cls === prev) stable += 1
					else {
						stable = 0
						prev = w.__cls
					}
					if (stable >= 5 || frames >= 120) return resolveCls(w.__cls)
					requestAnimationFrame(tick)
				}
				requestAnimationFrame(tick)
			})
	)
}

test.describe.serial('/check and /embed against local fixture sites', () => {
	test.beforeAll(async () => {
		fixableFixed = false
		slowHits = 0
		upstreamHits = {}
		clientIpCounter = 0
		upstreamServer = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			upstreamHits[host] = (upstreamHits[host] || 0) + 1

			if (host === 'installable.example' || host === LONG_VALID_DOMAIN || host === 'xn--mnchen-3ya.de') {
				if (path === '/manifest.webmanifest') {
					return sendManifest(res, {
						id: '/',
						name: host === 'xn--mnchen-3ya.de' ? 'München Web App' : `App ${host}`,
						short_name: host === 'xn--mnchen-3ya.de' ? 'München' : 'FixtureApp',
						start_url: '/',
						display: 'standalone',
						icons: [
							{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
							{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
							{ src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
						],
						screenshots: [
							{ src: '/narrow.png', sizes: '390x844', form_factor: 'narrow' },
							{ src: '/wide.png', sizes: '1280x720', form_factor: 'wide' }
						]
					})
				}
				return sendHtml(
					res,
					`<!doctype html><html><head><title>${host}</title><meta name="description" content="Installable fixture site"><link rel="apple-touch-icon" sizes="180x180" href="/apple.png"><link rel="manifest" href="/manifest.webmanifest"></head><body></body></html>`
				)
			}

			if (host === 'subpath.example') {
				if (path === '/') return sendHtml(res, '<!doctype html><html><head><title>Root</title></head></html>')
				if (path === '/maps') {
					return sendHtml(
						res,
						'<!doctype html><html><head><title>Maps</title><link rel="manifest" href="/maps/manifest.json"></head></html>'
					)
				}
				if (path === '/maps/manifest.json') {
					return sendManifest(res, {
						name: 'Subpath Maps',
						start_url: '/maps',
						display: 'standalone',
						icons: [{ src: '/maps/192.png', sizes: '192x192', type: 'image/png' }]
					})
				}
			}

			if (host === 'ssrf-path-ip.example' && path === '/to-private') {
				res.writeHead(302, { location: 'http://127.0.0.1/admin' })
				return res.end()
			}
			if (host === 'ssrf-path-dns.example' && path === '/to-private') {
				res.writeHead(302, { location: 'https://private-dns.example/secret' })
				return res.end()
			}

			if (host === 'fixable.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Fixable App',
						start_url: '/',
						display: fixableFixed ? 'standalone' : 'browser',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					'<!doctype html><html><head><title>Fixable App</title><link rel="manifest" href="/manifest.json"></head></html>'
				)
			}

			if (host === 'slow.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Slow App',
						start_url: '/',
						display: 'browser',
						icons: [{ src: '/64.png', sizes: '64x64', type: 'image/png' }]
					})
				}
				slowHits += 1
				setTimeout(() => {
					if (!res.destroyed) {
						sendHtml(
							res,
							'<!doctype html><html><head><title>Slow App</title><link rel="manifest" href="/manifest.json"></head></html>'
						)
					}
				}, 900)
				return
			}

			if (host === 'not-installable.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Incomplete App',
						start_url: 'https://other-origin.example/',
						display: 'browser',
						icons: [{ src: '/tiny.png', sizes: '64x64', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					'<!doctype html><html><head><title>Incomplete PWA</title><link rel="manifest" href="/manifest.json"></head></html>'
				)
			}

			if (host === 'no-manifest.example')
				return sendHtml(res, '<!doctype html><html><head><title>Plain</title></head></html>')
			if (host === 'script-manifest.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Script App',
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					'<!doctype html><html><head><title>Script App</title><script>const l=document.createElement("link");l.rel="manifest";l.href="/manifest.json";document.head.appendChild(l);</script></head><body></body></html>'
				)
			}
			if (host === 'challenge-200.example') {
				return sendHtml(
					res,
					'<!doctype html><html><head><title>Reddit</title><script>document.forms[0].requestSubmit()</script></head><body><form hidden method="GET" action="/"><input type="hidden" name="solution" /><input type="hidden" name="js_challenge" value="1"/></form></body></html>'
				)
			}
			if (host === 'play-related.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Related Android App',
						short_name: 'RelatedApp',
						start_url: '/',
						display: 'standalone',
						prefer_related_applications: true,
						related_applications: [
							{
								platform: 'play',
								id: 'com.example.android',
								url: 'https://play.google.com/store/apps/details?id=com.example.android'
							}
						],
						icons: [
							{ src: '/192.png', sizes: '192x192', type: 'image/png' },
							{ src: '/512.png', sizes: '512x512', type: 'image/png' }
						]
					})
				}
				return sendHtml(
					res,
					'<!doctype html><html><head><title>Related App</title><link rel="manifest" href="/manifest.json"></head></html>'
				)
			}
			if (host === 'multipath.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: 'Multipath App',
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					`<!doctype html><html><head><title>${path}</title><link rel="manifest" href="/manifest.json"></head></html>`
				)
			}
			if (host === 'blocked-403.example') return sendHtml(res, '<html><body>Access Denied</body></html>', 403)
			if (host === 'server-error-503.example') return sendHtml(res, '<html><body>Unavailable</body></html>', 503)
			if (host === 'missing-404.example' || host.startsWith('missing-404-'))
				return sendHtml(res, '<html><body>Not Found</body></html>', 404)
			if (host === 'gone-410.example') return sendHtml(res, '<html><body>Gone</body></html>', 410)
			if (host.startsWith('refresh-')) {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: `Refresh ${host}`,
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					`<!doctype html><html><head><title>${host}</title><link rel="manifest" href="/manifest.json"></head></html>`
				)
			}

			if (host === 'hostile-text.example') {
				if (path === '/manifest.json') {
					return sendManifest(res, {
						name: `"><img src=x onerror="window.__xss=2">${'A'.repeat(300)}`,
						description: `<script>window.__xss=3</script>${'B'.repeat(400)}`,
						start_url: '/',
						display: 'standalone',
						icons: [{ src: 'https://evil-tracker.example/icon.png', sizes: '192x192', type: 'image/png' }]
					})
				}
				return sendHtml(
					res,
					'<!doctype html><html><head><title>&lt;script&gt;window.__xss=1&lt;/script&gt;</title><link rel="manifest" href="/manifest.json"></head></html>'
				)
			}

			if (host.startsWith('rl-') && host.endsWith('.example'))
				return sendHtml(res, '<!doctype html><html><head></head></html>')

			res.writeHead(404)
			res.end('not found')
		})

		await new Promise((r) => upstreamServer?.listen(UPSTREAM_PORT, '127.0.0.1', () => r(null)))
		appProcess = spawn(
			process.execPath,
			['--import', resolve('tests/fixtures/mock-network.mjs'), resolve('build/index.js')],
			{
				env: {
					...process.env,
					HOST: '127.0.0.1',
					PORT: String(APP_PORT),
					ORIGIN: APP_BASE,
					ADDRESS_HEADER: 'x-forwarded-for',
					XFF_DEPTH: '1',
					FIXTURE_UPSTREAM_PORT: String(UPSTREAM_PORT)
				},
				stdio: 'pipe'
			}
		)
		await waitForServer(`${APP_BASE}/check`)
	})

	test.afterAll(async () => {
		if (appProcess && !appProcess.killed) {
			appProcess.kill('SIGTERM')
			await new Promise((r) => {
				const timer = setTimeout(r, 3000)
				appProcess?.once('exit', () => {
					clearTimeout(timer)
					r(null)
				})
			})
		}
		if (upstreamServer) await new Promise((r) => upstreamServer?.close(() => r(null)))
	})

	test('homepage and full guide link to /check and /embed, while /from/<domain>/embed has only its credit link', async ({
		page
	}) => {
		await stubExternalAssets(page)
		for (const path of ['/', '/from/youtube.com']) {
			await page.goto(`${APP_BASE}${path}`)
			await expect(page.locator('a[href="/check"]').first()).toBeVisible()
			await expect(page.locator('a[href="/embed"]').first()).toBeVisible()
		}
		await page.goto(`${APP_BASE}/from/youtube.com/embed`)
		await expect(page.locator('a')).toHaveCount(1)
		await expect(page.locator('a')).toHaveAttribute('href', 'https://www.installpwa.com/embed?ref=embed')
	})

	test('empty /check, /embed, tracking-param URLs, /badge.svg, and /sitemap.xml expose SEO metadata cleanly', async ({
		page,
		request
	}) => {
		await stubExternalAssets(page)
		for (const [path, canonical, heading] of [
			['/check', `${SITE_ORIGIN}/check`, 'PWA Install Prompt Checker'],
			['/check?utm_source=producthunt&fbclid=123', `${SITE_ORIGIN}/check`, 'PWA Install Prompt Checker'],
			['/embed', `${SITE_ORIGIN}/embed`, 'Embed Install Guide & Badge'],
			['/embed?utm_source=producthunt', `${SITE_ORIGIN}/embed`, 'Embed Install Guide & Badge']
		]) {
			const res = await request.get(`${APP_BASE}${path}`)
			expect(res.status()).toBe(200)
			expect(res.headers()['cache-control']).toContain('public, max-age=3600')
			expect(res.headers()['x-robots-tag']).toBeUndefined()

			await page.goto(`${APP_BASE}${path}`)
			await expect(page.locator('h1')).toHaveText(heading)
			await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical)
			await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
			await expect(page.locator('#check-url-error')).toHaveCount(0)
		}

		const badgeSvg = await (await request.get(`${APP_BASE}/badge.svg`)).text()
		expect(badgeSvg).toContain('INSTALLPWA')
		expect(badgeSvg).toContain('Install App')
		const sitemap = await (await request.get(`${APP_BASE}/sitemap.xml`)).text()
		expect(sitemap).toContain('<loc>https://www.installpwa.com/check</loc>')
		expect(sitemap).toContain('<loc>https://www.installpwa.com/embed</loc>')
	})

	test('/check shows accurate install-prompt verdicts, path checking, SSRF blocking, and Check again refresh', async ({
		page
	}) => {
		await page.setExtraHTTPHeaders(nextClientHeaders())
		await stubExternalAssets(page)

		const installableRes = await page.goto(`${APP_BASE}/check?url=installable.example`)
		expect(installableRes?.headers()['cache-control']).toBe('no-store')
		expect(installableRes?.headers()['x-robots-tag']).toBe('noindex')
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		await expect(page.getByTestId('checked-at')).toBeVisible()
		await expect(page.getByRole('link', { name: 'Open install guide' })).toHaveAttribute(
			'href',
			'/from/installable.example'
		)

		await page.goto(`${APP_BASE}/check?url=not-installable.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('No automatic prompt')
		await expect(page.locator('main')).not.toContainText(/Not installable in Chrome or Edge/i)
		await expect(page.locator('main')).toContainText(/manually from the browser menu/i)

		// Missing manifest link (plain page or script-inserted manifest) is its own non-definite outcome.
		for (const domain of ['no-manifest.example', 'script-manifest.example']) {
			await page.goto(`${APP_BASE}/check?url=${domain}`)
			await expect(page.getByTestId('verdict-badge')).toHaveText('No manifest link found')
			await expect(page.locator('#verdict-heading')).toHaveText('We found no manifest link in the HTML we received')
			await expect(page.locator('main')).toContainText(/JavaScript|scripts/i)
			await expect(page.locator('main')).toContainText(/bot protection/i)
			await expect(page.locator('main')).toContainText(/Chrome DevTools → Application → Manifest/i)
			await expect(page.locator('main')).not.toContainText(/Chrome and Edge will not show/i)
		}

		// HTTP 200 bot challenge page is recognized as Could not check.
		await page.goto(`${APP_BASE}/check?url=challenge-200.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toContainText(/bot protection challenge/i)

		// prefer_related_applications: true with a Google Play app shows per-platform result, not plain green ready.
		await page.goto(`${APP_BASE}/check?url=play-related.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Desktop ready · Android store app')
		await expect(page.getByTestId('verdict-badge')).not.toHaveText('Install prompt ready')
		await expect(page.getByTestId('platform-results')).toContainText(/Desktop \(Chrome & Edge\)/)
		await expect(page.getByTestId('platform-results')).toContainText(/Android \(Chrome\)/)
		await expect(page.getByTestId('platform-results')).toContainText(/Play Store app instead/i)

		// Icon rule attribution (144px Chromium vs 192/512 web.dev & MDN) and user engagement rule (30s + click/tap).
		await expect(page.locator('#how-installability-works-heading').locator('..')).toContainText(/Chromium/i)
		await expect(page.locator('#how-installability-works-heading').locator('..')).toContainText(
			/192×192 px and 512×512 px/i
		)
		await expect(page.locator('#how-installability-works-heading').locator('..')).toContainText(/30 seconds/i)
		await expect(page.locator('#how-installability-works-heading').locator('..')).toContainText(/clicked or tapped/i)

		// Multiple distinct paths on the same domain within 5 seconds succeed up to burst cap, then show clear wait.
		for (const p of ['multipath.example', 'multipath.example/a', 'multipath.example/b']) {
			await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(p)}`)
			await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		}
		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('multipath.example/c')}`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toContainText(/Wait \d+ second/i)

		// Path checking + domain-only notice + SSRF redirect blocking from a path
		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('https://subpath.example/maps?utm_source=x#top')}`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		await expect(page.locator('main')).toContainText('subpath.example/maps')
		await expect(page.locator('main')).toContainText(/Query string ignored/i)
		await expect(page.locator('main')).toContainText(/apply to the domain/i)

		for (const badPath of ['ssrf-path-ip.example/to-private', 'ssrf-path-dns.example/to-private']) {
			await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(`https://${badPath}`)}`)
			await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
			await expect(page.locator('main')).toContainText(/private, local, or restricted/i)
		}

		await page.goto(`${APP_BASE}/check?url=missing-404.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toHaveText('Page not found (HTTP 404)')
		await expect(page.locator('main')).toContainText(/check the address/i)

		// Immediate Check again within 5 s keeps the 404 verdict, adds the short wait note, and sends 0 upstream fetches.
		const missing404HitsBefore = upstreamHits['missing-404.example'] || 0
		await page.getByRole('link', { name: 'Check again' }).click()
		await expect(page.locator('#verdict-heading')).toHaveText('Page not found (HTTP 404)')
		await expect(page.locator('main')).toContainText(
			/Checked a moment ago — wait \d+ seconds? before requesting a fresh copy/i
		)
		await expect(page.locator('main')).not.toContainText(/before checking another page/i)
		expect(upstreamHits['missing-404.example'] || 0).toBe(missing404HitsBefore)

		await page.goto(`${APP_BASE}/check?url=gone-410.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toHaveText('Page not found (HTTP 410)')

		await page.goto(`${APP_BASE}/check?url=blocked-403.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toHaveText('This site returned an HTTP 403 error')
		await expect(page.locator('main')).toContainText(/install it manually/i)

		await page.goto(`${APP_BASE}/check?url=server-error-503.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		await expect(page.locator('#verdict-heading')).toHaveText('This site returned an HTTP 503 error')
		await expect(page.locator('main')).not.toContainText(/Visitors can still open the site/i)

		for (const domain of ['private-dns.example', 'nxdomain.example']) {
			await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(domain)}`)
			await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
		}

		// Broken -> fixed -> Check again shows fresh verdict after cooldown with no false cooldown warning
		await page.goto(`${APP_BASE}/check?url=fixable.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('No automatic prompt')
		const firstTime = await page.getByTestId('checked-at').getAttribute('datetime')

		fixableFixed = true
		await new Promise((r) => setTimeout(r, 5200))
		const checkAgainLink = page.getByRole('link', { name: 'Check again' })
		/** @type {string[]} */
		const checkAgainReqs = []
		const onReq = (/** @type {import('@playwright/test').Request} */ req) => {
			if (req.url().startsWith(`${APP_BASE}/check`)) checkAgainReqs.push(req.url())
		}
		page.on('request', onReq)
		const box = await checkAgainLink.boundingBox()
		expect(box).not.toBeNull()
		if (box) {
			await page.mouse.move(box.x + 2, box.y + 2)
			await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 })
		}
		await page.waitForTimeout(200)
		expect(checkAgainReqs).toHaveLength(0)
		await checkAgainLink.click()
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		expect(await page.getByTestId('checked-at').getAttribute('datetime')).not.toBe(firstTime)
		await expect(page.locator('main')).not.toContainText(/Checked a moment ago/i)
		expect(checkAgainReqs).toHaveLength(1)
		page.off('request', onReq)
	})

	test('hover never preloads live checks and Check again runs once via hover+click, tap, and keyboard (404 survives)', async ({
		browser
	}) => {
		const clientHeaders = nextClientHeaders()
		const desktopCtx = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			extraHTTPHeaders: clientHeaders
		})
		const desktopPage = await desktopCtx.newPage()
		await stubExternalAssets(desktopPage)

		// Hovering example chips on /check or check links on /embed must not preload /check?url=...
		/** @type {string[]} */
		const hoverReqs = []
		desktopPage.on('request', (req) => {
			if (req.url().startsWith(`${APP_BASE}/check`) && req.url().includes('url=')) hoverReqs.push(req.url())
		})

		await desktopPage.goto(`${APP_BASE}/check`)
		const chip = desktopPage.getByRole('link', { name: 'youtube.com', exact: true })
		const chipBox = await chip.boundingBox()
		expect(chipBox).not.toBeNull()
		if (chipBox) {
			await desktopPage.mouse.move(chipBox.x + 2, chipBox.y + 2)
			await desktopPage.mouse.move(chipBox.x + chipBox.width / 2, chipBox.y + chipBox.height / 2, { steps: 3 })
		}
		await desktopPage.waitForTimeout(250)
		expect(hoverReqs).toHaveLength(0)

		await desktopPage.goto(`${APP_BASE}/embed?domain=installable.example`)
		for (const name of ['PWA Install Prompt Checker', 'Check install prompt']) {
			const link = desktopPage.getByRole('link', { name })
			const b = await link.boundingBox()
			expect(b).not.toBeNull()
			if (b) {
				await desktopPage.mouse.move(b.x + 2, b.y + 2)
				await desktopPage.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 })
			}
			await desktopPage.waitForTimeout(250)
		}
		expect(hoverReqs).toHaveLength(0)

		// Seed fresh domains so one 5.2s cooldown covers hover+click, tap, and keyboard for both ok and 404 results.
		const touchCtx = await browser.newContext({
			viewport: { width: 393, height: 852 },
			hasTouch: true,
			isMobile: true,
			extraHTTPHeaders: clientHeaders
		})
		const touchPage = await touchCtx.newPage()
		await stubExternalAssets(touchPage)

		const kbdPage = await desktopCtx.newPage()
		await stubExternalAssets(kbdPage)

		const ok404HoverPage = await desktopCtx.newPage()
		await stubExternalAssets(ok404HoverPage)
		const ok404TapPage = await touchCtx.newPage()
		await stubExternalAssets(ok404TapPage)
		const ok404KbdPage = await desktopCtx.newPage()
		await stubExternalAssets(ok404KbdPage)

		await Promise.all([
			desktopPage.goto(`${APP_BASE}/check?url=refresh-hover.example`),
			touchPage.goto(`${APP_BASE}/check?url=refresh-tap.example`),
			kbdPage.goto(`${APP_BASE}/check?url=refresh-kbd.example`),
			ok404HoverPage.goto(`${APP_BASE}/check?url=missing-404-hover.example`),
			ok404TapPage.goto(`${APP_BASE}/check?url=missing-404-tap.example`),
			ok404KbdPage.goto(`${APP_BASE}/check?url=missing-404-kbd.example`)
		])

		const firstTimes = await Promise.all([
			desktopPage.getByTestId('checked-at').getAttribute('datetime'),
			touchPage.getByTestId('checked-at').getAttribute('datetime'),
			kbdPage.getByTestId('checked-at').getAttribute('datetime')
		])

		await new Promise((r) => setTimeout(r, 5200))

		/**
		 * @param {import('@playwright/test').Page} p
		 * @param {'hover-click' | 'tap' | 'keyboard'} mode
		 * @param {string | null} prevTime
		 * @param {boolean} is404
		 */
		async function verifyCheckAgain(p, mode, prevTime, is404) {
			/** @type {string[]} */
			const reqs = []
			const listener = (/** @type {import('@playwright/test').Request} */ req) => {
				if (req.url().startsWith(`${APP_BASE}/check`)) reqs.push(req.url())
			}
			p.on('request', listener)
			const link = p.getByRole('link', { name: 'Check again' })
			if (mode === 'hover-click') {
				const b = await link.boundingBox()
				expect(b).not.toBeNull()
				if (b) {
					await p.mouse.move(b.x + 2, b.y + 2)
					await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 3 })
				}
				await p.waitForTimeout(200)
				expect(reqs, `${mode} hover must not fire request`).toHaveLength(0)
				await link.click()
			} else if (mode === 'tap') {
				await link.tap()
			} else {
				await link.focus()
				await p.keyboard.press('Enter')
			}

			if (is404) {
				await p.waitForTimeout(400)
				await expect(p.locator('#verdict-heading')).toHaveText('Page not found (HTTP 404)')
				await expect(p.locator('main')).not.toContainText(/Wait \d+ second|Checked a moment ago/i)
			} else {
				await expect(p.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
				await expect.poll(() => p.getByTestId('checked-at').getAttribute('datetime')).not.toBe(prevTime)
				await expect(p.locator('main')).not.toContainText(/Checked a moment ago/i)
			}
			await p.waitForTimeout(200)
			expect(reqs, `${mode} (${is404 ? '404' : 'ok'}) must make exactly 1 request`).toHaveLength(1)
			p.off('request', listener)
		}

		await verifyCheckAgain(desktopPage, 'hover-click', firstTimes[0], false)
		await verifyCheckAgain(touchPage, 'tap', firstTimes[1], false)
		await verifyCheckAgain(kbdPage, 'keyboard', firstTimes[2], false)
		await verifyCheckAgain(ok404HoverPage, 'hover-click', null, true)
		await verifyCheckAgain(ok404TapPage, 'tap', null, true)
		await verifyCheckAgain(ok404KbdPage, 'keyboard', null, true)

		await touchCtx.close()
		await desktopCtx.close()
	})

	test('/check shows immediate loading progress, prevents double submits, moves focus, and respects reduced motion', async ({
		browser
	}) => {
		const ctx = await browser.newContext({
			viewport: { width: 393, height: 852 },
			reducedMotion: 'reduce',
			extraHTTPHeaders: nextClientHeaders()
		})
		const page = await ctx.newPage()
		await stubExternalAssets(page)

		await page.goto(`${APP_BASE}/check`)
		await page.locator('#check-url').fill('slow.example')
		const beforeHits = slowHits

		await page.getByRole('button', { name: 'Check website' }).click()
		await expect(page.getByTestId('checking-progress')).toBeVisible()
		await expect(page.locator('button[type="submit"]')).toBeDisabled()
		await expect(page.locator('button[type="submit"]')).toContainText('Checking…')
		expect(await page.getByTestId('spinner').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')

		await expect(page.getByTestId('verdict-badge')).toHaveText('No automatic prompt', { timeout: 10000 })
		expect(slowHits - beforeHits).toBe(1)
		expect(await page.evaluate(() => document.activeElement?.id)).toBe('verdict-heading')
		await expect(page.locator('[role="status"].sr-only')).toContainText(/Check complete for slow\.example/i)

		const headingBox = await page.locator('#verdict-heading').boundingBox()
		expect(headingBox && headingBox.y >= 0 && headingBox.y < 852).toBe(true)
		await ctx.close()
	})

	test('/check and /embed work without JavaScript and verdict + first sentence fit above fold at 375x667', async ({
		browser
	}) => {
		const ctx = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 375, height: 667 },
			extraHTTPHeaders: nextClientHeaders()
		})
		const page = await ctx.newPage()
		await stubExternalAssets(page)

		await page.goto(`${APP_BASE}/check`)
		await page.getByLabel('Website domain or URL').fill('https://not-installable.example')
		await page.getByRole('button', { name: 'Check website' }).click()
		await expect(page.getByTestId('verdict-badge')).toHaveText('No automatic prompt')

		const fold = await page.evaluate(() => {
			const h = document.getElementById('verdict-heading')
			return {
				y: window.scrollY,
				h: h?.getBoundingClientRect().toJSON(),
				p: h?.nextElementSibling?.getBoundingClientRect().toJSON()
			}
		})
		expect(fold.y).toBe(0)
		expect(fold.h && fold.h.top >= 0 && fold.h.bottom <= 667).toBe(true)
		expect(fold.p && fold.p.bottom <= 667).toBe(true)

		await page.goto(`${APP_BASE}/embed`)
		await page.getByLabel('Website domain or URL').fill('installable.example')
		await page.getByRole('button', { name: 'Generate snippets' }).click()
		await expect(page.locator('#snippet-iframe')).toHaveValue(/installable\.example\/embed/)
		await page.getByRole('link', { name: /Minimal/i }).click()
		await expect(page.locator('#snippet-iframe')).toHaveValue(/height="180"/)

		// Without JavaScript, clicking Check again within 5 s on a 404 keeps the 404 verdict + wait note with 0 upstream hits.
		await page.goto(`${APP_BASE}/check?url=missing-404-nojs.example`)
		await expect(page.locator('#verdict-heading')).toHaveText('Page not found (HTTP 404)')
		const noJsHitsBefore = upstreamHits['missing-404-nojs.example'] || 0
		await page.getByRole('link', { name: 'Check again' }).click()
		await expect(page.locator('#verdict-heading')).toHaveText('Page not found (HTTP 404)')
		await expect(page.locator('main')).toContainText(
			/Checked a moment ago — wait \d+ seconds? before requesting a fresh copy/i
		)
		await expect(page.locator('main')).not.toContainText(/before checking another page/i)
		expect(upstreamHits['missing-404-nojs.example'] || 0).toBe(noJsHitsBefore)
		await ctx.close()
	})

	test('/check handles messy, hostile, non-English, and untrusted remote text safely without loading remote icons', async ({
		page
	}) => {
		await page.setExtraHTTPHeaders(nextClientHeaders())
		/** @type {string[]} */
		const externalRequests = []
		await page.route('**/*', async (route) => {
			const url = route.request().url()
			if (url.startsWith(APP_BASE)) return route.continue()
			externalRequests.push(url)
			return route.abort()
		})

		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('  HTTPS://Installable.EXAMPLE/deep/path?q=1#top  ')}`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		await expect(page.getByLabel('Website domain or URL')).toHaveValue('installable.example/deep/path')

		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('münchen.de')}`)
		await expect(page.getByText('xn--mnchen-3ya.de').first()).toBeVisible()

		await page.goto(`${APP_BASE}/check?url=hostile-text.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
		expect(await page.evaluate(() => /** @type {any} */ (window).__xss)).toBeUndefined()
		expect(externalRequests.some((u) => u.includes('evil-tracker.example'))).toBe(false)

		for (const input of ['<script>alert(1)</script>', '127.0.0.1', 'localhost', 'printer.local', 'example.com:8080']) {
			const res = await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(input)}`)
			expect(res?.headers()['cache-control']).toBe('no-store')
			await expect(page.getByRole('alert')).toContainText(/Enter a valid public website domain/i)
		}
	})

	test('/embed presets, hostile input blocking, copy success, and copy blocked fallback work cleanly', async ({
		page
	}) => {
		await stubExternalAssets(page)
		await page.addInitScript(() => {
			const w = /** @type {any} */ (window)
			w.__copied = []
			Object.defineProperty(navigator, 'clipboard', {
				configurable: true,
				value: {
					writeText: async (/** @type {string} */ text) => {
						if (w.__blockClipboard) throw new Error('Clipboard denied')
						w.__copied.push(text)
					}
				}
			})
		})

		await page.goto(`${APP_BASE}/embed`)
		await expect(page.locator('#embed-guide-heading').locator('..')).toContainText(/GitHub README/i)
		await expect(page.locator('#embed-guide-heading').locator('..')).toContainText(/Markdown badge/i)
		await expect(page.locator('#embed-guide-heading').locator('..')).toContainText(/removes <iframe>/i)
		await page.getByLabel('Website domain or URL').fill('  HTTPS://Installable.EXAMPLE/docs  ')
		await page.getByRole('button', { name: 'Generate snippets' }).click()
		await expect(page.frameLocator('iframe').locator('h1')).toContainText('installable.example')

		for (const [label, height] of [
			['Minimal', '180'],
			['Compact', '240'],
			['Large', '560'],
			['Standard', '360']
		]) {
			await page.getByRole('link', { name: new RegExp(label, 'i') }).click()
			await expect(page.locator('#snippet-iframe')).toHaveValue(new RegExp(`height="${height}"`))
			await expect(page.locator('iframe')).toHaveAttribute('height', height)
		}

		await page.getByRole('button', { name: 'Copy iframe snippet' }).click()
		await expect(page.getByText('Iframe snippet copied to clipboard.', { exact: true }).first()).toBeVisible()
		await expect(page.getByRole('status')).toContainText('Iframe snippet copied to clipboard.')

		await page.evaluate(() => {
			const w = /** @type {any} */ (window)
			w.__blockClipboard = true
			document.execCommand = () => false
		})
		await page.getByRole('button', { name: 'Copy iframe snippet' }).click()
		await expect(page.getByText(/Clipboard is blocked\. The iframe snippet is selected/i)).toBeVisible()

		for (const hostile of ['"><script>alert(1)</script>', '127.0.0.1', 'localhost']) {
			const res = await page.goto(`${APP_BASE}/embed?domain=${encodeURIComponent(hostile)}`)
			expect(res?.headers()['cache-control']).toBe('no-store')
			await expect(page.locator('#snippet-iframe')).toHaveCount(0)
		}
	})

	test('keyboard flow, 320px overflow, 44px touch targets, and CLS < 0.05 pass on both pages', async ({ browser }) => {
		const clientHeaders = nextClientHeaders()
		const desktopCtx = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			extraHTTPHeaders: clientHeaders
		})
		const desktopPage = await desktopCtx.newPage()
		await stubExternalAssets(desktopPage)
		await installClsObserver(desktopPage)

		await desktopPage.goto(`${APP_BASE}/check`)
		expect(await readSettledCls(desktopPage)).toBeLessThan(0.05)
		await desktopPage.locator('#check-url').focus()
		await desktopPage.keyboard.type('installable.example')
		await desktopPage.keyboard.press('Enter')
		await expect(desktopPage.getByTestId('verdict-badge')).toHaveText('Install prompt ready')

		await desktopPage.goto(`${APP_BASE}/embed`)
		expect(await readSettledCls(desktopPage)).toBeLessThan(0.05)
		for (const sel of ['#embed-domain', 'button[type="submit"]', 'button:has-text("Copy iframe snippet")']) {
			const box = await desktopPage.locator(sel).first().boundingBox()
			expect(box && box.height >= 44).toBe(true)
		}
		await desktopCtx.close()

		const narrowCtx = await browser.newContext({
			viewport: { width: 320, height: 568 },
			extraHTTPHeaders: clientHeaders
		})
		const narrowPage = await narrowCtx.newPage()
		await stubExternalAssets(narrowPage)
		await installClsObserver(narrowPage)
		for (const url of [
			`${APP_BASE}/check`,
			`${APP_BASE}/check?url=installable.example`,
			`${APP_BASE}/check?url=not-installable.example`,
			`${APP_BASE}/check?url=blocked-403.example`,
			`${APP_BASE}/check?url=${encodeURIComponent(LONG_VALID_DOMAIN)}`,
			`${APP_BASE}/check?url=127.0.0.1`,
			`${APP_BASE}/embed`,
			`${APP_BASE}/embed?domain=${encodeURIComponent(LONG_VALID_DOMAIN)}`,
			`${APP_BASE}/embed?domain=127.0.0.1`
		]) {
			await narrowPage.goto(url)
			const ok = await narrowPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			expect(ok, `Overflow at 320px on ${url}`).toBe(true)
		}
		expect(await readSettledCls(narrowPage)).toBeLessThan(0.05)
		await narrowCtx.close()
	})

	test('rate-limited /check returns HTTP 429 with retry-after and renders the friendly page', async ({
		page,
		request
	}) => {
		const clientHeaders = nextClientHeaders()
		await page.setExtraHTTPHeaders(clientHeaders)
		await stubExternalAssets(page)
		await request.get(`${APP_BASE}/api/inspect?domain=installable.example`, { headers: clientHeaders })
		const responses = await Promise.all(
			Array.from({ length: 35 }, (_, i) =>
				request.get(`${APP_BASE}/api/inspect?domain=rl-${i + 1}.example`, { headers: clientHeaders })
			)
		)
		expect(responses.some((res) => res.status() === 429)).toBe(true)

		const limitedRes = await page.goto(`${APP_BASE}/check?url=rl-uncached-99.example`)
		expect(limitedRes?.status()).toBe(429)
		expect(limitedRes?.headers()['cache-control']).toBe('no-store')
		expect(limitedRes?.headers()['x-robots-tag']).toBe('noindex')
		expect(Number(limitedRes?.headers()['retry-after'])).toBeGreaterThanOrEqual(1)
		await expect(page.getByRole('alert')).toContainText(/Rate limit reached/i)
		await expect(page.getByRole('link', { name: 'Try again' })).toBeVisible()
		await expect(page.getByRole('link', { name: 'Open install guide' })).toBeVisible()

		await page.goto(`${APP_BASE}/check?url=installable.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Install prompt ready')
	})

	test('rejected address with JavaScript on brings error into view and moves focus on / and /embed across viewports', async ({
		browser
	}) => {
		const viewports = [
			{ width: 320, height: 568 },
			{ width: 360, height: 640 },
			{ width: 393, height: 852 },
			{ width: 667, height: 375 },
			{ width: 844, height: 390 },
			{ width: 768, height: 1024 },
			{ width: 1280, height: 800 }
		]
		const routes = [
			{ path: '/', input: '#website-url', expectedFocusId: 'website-url', button: 'Show install steps' },
			{ path: '/embed', input: '#embed-domain', expectedFocusId: 'embed-domain', button: 'Generate snippets' }
		]

		for (const viewport of viewports) {
			const ctx = await browser.newContext({ viewport })
			const page = await ctx.newPage()
			await stubExternalAssets(page)

			for (const route of routes) {
				await page.goto(`${APP_BASE}${route.path}`)
				await page.locator(route.input).fill('bad')
				await page.getByRole('button', { name: route.button }).click()

				const alert = page.getByRole('alert')
				await expect(alert, `${route.path} at ${viewport.width}x${viewport.height}`).toBeVisible()
				const state = await alert.evaluate((el) => {
					const r = el.getBoundingClientRect()
					return {
						top: r.top,
						bottom: r.bottom,
						height: r.height,
						innerHeight: window.innerHeight,
						activeId: document.activeElement?.id ?? ''
					}
				})
				expect(state.height, `${route.path} alert height`).toBeGreaterThan(0)
				expect(
					state.top,
					`${route.path} at ${viewport.width}x${viewport.height} top (${state.top}) must be >= 0`
				).toBeGreaterThanOrEqual(0)
				expect(
					state.bottom,
					`${route.path} at ${viewport.width}x${viewport.height} bottom (${state.bottom}) must be <= ${state.innerHeight}`
				).toBeLessThanOrEqual(state.innerHeight)
				expect(
					state.activeId,
					`${route.path} at ${viewport.width}x${viewport.height} focus must move to ${route.expectedFocusId}`
				).toBe(route.expectedFocusId)
			}

			await ctx.close()
		}
	})

	test('/embed defers the below-the-fold preview iframe on mobile while keeping reserved space and no-JS fallback', async ({
		browser,
		request
	}) => {
		const ssrHtml = await (await request.get(`${APP_BASE}/embed`)).text()
		expect(ssrHtml).toContain('<noscript')
		expect(ssrHtml).toContain('/from/youtube.com/embed')

		const mobileCtx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true })
		const mobilePage = await mobileCtx.newPage()
		await stubExternalAssets(mobilePage)
		await installClsObserver(mobilePage)
		await mobilePage.goto(`${APP_BASE}/embed`)

		const loadBtn = mobilePage.getByRole('button', { name: 'Load live preview' })
		await expect(loadBtn).toBeAttached()
		await expect(mobilePage.locator('iframe')).toHaveCount(0)

		const boxBefore = await loadBtn.locator('..').locator('..').boundingBox()
		expect(boxBefore && Math.round(boxBefore.height)).toBeGreaterThanOrEqual(360)

		await loadBtn.scrollIntoViewIfNeeded()
		await expect(mobilePage.locator('iframe')).toHaveCount(1)
		await expect(mobilePage.frameLocator('iframe').locator('h1')).toContainText('youtube.com')
		expect(await readSettledCls(mobilePage)).toBeLessThan(0.05)
		await mobileCtx.close()
	})
})
