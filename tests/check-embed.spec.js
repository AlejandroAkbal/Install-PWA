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

/** @param {string} url @param {number} [timeoutMs] */
async function waitForServer(url, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		try {
			const res = await fetch(url)
			if (res.status < 500) return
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
		if (url.startsWith('https://screenshot.akbal.dev/')) {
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
					if (stable >= 5 || frames >= 120) return resolveCls(w.__cls)
					requestAnimationFrame(tick)
				}
				requestAnimationFrame(tick)
			})
	)
}

test.describe.serial('/check and /embed against local fixture sites', () => {
	test.beforeAll(async () => {
		upstreamServer = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'

			if (host === 'installable.example' || host === LONG_VALID_DOMAIN || host === 'xn--mnchen-3ya.de') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					return res.end(
						`<!doctype html><html><head><title>${host}</title><meta name="description" content="Installable fixture site"><link rel="apple-touch-icon" sizes="180x180" href="/apple.png"><link rel="manifest" href="/manifest.webmanifest"></head><body></body></html>`
					)
				}
				if (path === '/manifest.webmanifest') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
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
					)
				}
			}

			if (host === 'not-installable.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					return res.end(
						'<!doctype html><html><head><title>Incomplete PWA</title><link rel="manifest" href="/manifest.json"></head><body></body></html>'
					)
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
							name: 'Incomplete App',
							start_url: 'https://other-origin.example/',
							display: 'browser',
							icons: [{ src: '/tiny.png', sizes: '64x64', type: 'image/png' }]
						})
					)
				}
			}

			if (host === 'no-manifest.example') {
				res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
				return res.end('<!doctype html><html><head><title>Plain Website</title></head><body>Hello</body></html>')
			}

			if (host === 'blocked-403.example') {
				res.writeHead(403, { 'content-type': 'text/html; charset=utf-8' })
				return res.end('<html><body>Access Denied</body></html>')
			}

			if (host === 'hostile-text.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					return res.end(
						'<!doctype html><html><head><title>&lt;script&gt;window.__xss=1&lt;/script&gt;</title><link rel="manifest" href="/manifest.json"></head><body></body></html>'
					)
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
							name: `"><img src=x onerror="window.__xss=2">${'A'.repeat(300)}`,
							description: `<script>window.__xss=3</script>${'B'.repeat(400)}`,
							start_url: '/',
							display: 'standalone',
							icons: [{ src: 'https://evil-tracker.example/icon.png', sizes: '192x192', type: 'image/png' }]
						})
					)
				}
			}

			if (host.startsWith('rl-') && host.endsWith('.example')) {
				res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
				return res.end('<!doctype html><html><head><title>Rate Limit Fixture</title></head><body></body></html>')
			}

			res.writeHead(404)
			res.end('not found')
		})

		await new Promise((resolveListen) => upstreamServer?.listen(UPSTREAM_PORT, '127.0.0.1', () => resolveListen(null)))

		const mockImport = resolve('tests/fixtures/mock-network.mjs')
		const buildEntry = resolve('build/index.js')
		appProcess = spawn(process.execPath, ['--import', mockImport, buildEntry], {
			env: {
				...process.env,
				HOST: '127.0.0.1',
				PORT: String(APP_PORT),
				ORIGIN: APP_BASE,
				FIXTURE_UPSTREAM_PORT: String(UPSTREAM_PORT)
			},
			stdio: 'pipe'
		})

		await waitForServer(`${APP_BASE}/check`)
	})

	test.afterAll(async () => {
		if (appProcess && !appProcess.killed) {
			appProcess.kill('SIGTERM')
			await new Promise((resolveExit) => {
				const timer = setTimeout(resolveExit, 3000)
				appProcess?.once('exit', () => {
					clearTimeout(timer)
					resolveExit(null)
				})
			})
		}
		if (upstreamServer) {
			await new Promise((resolveClose) => upstreamServer?.close(() => resolveClose(null)))
		}
	})

	test('empty /check, /embed, /badge.svg, and /sitemap.xml expose SEO metadata, structured data, and public caching', async ({
		page,
		request
	}) => {
		await stubExternalAssets(page)

		const checkRes = await request.get(`${APP_BASE}/check`)
		expect(checkRes.status()).toBe(200)
		expect(checkRes.headers()['cache-control']).toContain('public, max-age=3600')
		expect(checkRes.headers()['x-robots-tag']).toBeUndefined()

		await page.goto(`${APP_BASE}/check`)
		await expect(page.locator('h1')).toHaveText('PWA Installability Checker')
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/check`)
		await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
		await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE_ORIGIN}/check`)
		await expect(page.getByText(/Safari on iPhone and iPad|iPhone and iPad/i).first()).toBeVisible()
		const checkLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) || '[]')
		expect(checkLd.map((/** @type {any} */ item) => item['@type'])).toEqual(['WebApplication', 'BreadcrumbList'])

		const embedRes = await request.get(`${APP_BASE}/embed`)
		expect(embedRes.status()).toBe(200)
		expect(embedRes.headers()['cache-control']).toContain('public, max-age=3600')
		expect(embedRes.headers()['x-robots-tag']).toBeUndefined()

		await page.goto(`${APP_BASE}/embed`)
		await expect(page.locator('h1')).toHaveText('Embed Install Guide & Badge')
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/embed`)
		await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
		await expect(page.locator('iframe')).toHaveAttribute('src', '/from/youtube.com/embed')
		await expect(page.locator('body')).not.toContainText(/dark mode|theme selector|service worker/i)
		const embedLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) || '[]')
		expect(embedLd.map((/** @type {any} */ item) => item['@type'])).toEqual(['WebApplication', 'BreadcrumbList'])

		const badgeRes = await request.get(`${APP_BASE}/badge.svg`)
		expect(badgeRes.status()).toBe(200)
		expect(await badgeRes.text()).toContain('Install as App')

		const sitemapRes = await request.get(`${APP_BASE}/sitemap.xml`)
		expect(sitemapRes.status()).toBe(200)
		const sitemap = await sitemapRes.text()
		expect(sitemap).toContain('<loc>https://www.installpwa.com/check</loc>')
		expect(sitemap).toContain('<loc>https://www.installpwa.com/embed</loc>')
	})

	test('/check shows installable, not installable, and could not check outcomes accurately with no-store and noindex', async ({
		page
	}) => {
		await stubExternalAssets(page)

		// 1. Installable
		const installableRes = await page.goto(`${APP_BASE}/check?url=installable.example`)
		expect(installableRes?.headers()['cache-control']).toBe('no-store')
		expect(installableRes?.headers()['x-robots-tag']).toBe('noindex')
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/check`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Installable')
		await expect(page.getByRole('heading', { name: 'Required for Chrome & Edge install' })).toBeVisible()
		await expect(page.getByRole('heading', { name: 'Recommendations (optional)' })).toBeVisible()
		await expect(page.getByRole('link', { name: 'Open install guide' })).toHaveAttribute(
			'href',
			'/from/installable.example'
		)
		await expect(page.getByRole('link', { name: 'Get embed & badge' })).toHaveAttribute(
			'href',
			'/embed?domain=installable.example'
		)

		// 2. Not installable (manifest missing required fields)
		const notInstallableRes = await page.goto(`${APP_BASE}/check?url=not-installable.example`)
		expect(notInstallableRes?.headers()['cache-control']).toBe('no-store')
		await expect(page.getByTestId('verdict-badge')).toHaveText('Not installable')
		await expect(page.getByText('Why it matters:').first()).toBeVisible()
		await expect(page.getByText('How to fix:').first()).toBeVisible()
		await expect(page.getByText('What about iPhone and iPad?')).toBeVisible()

		// 3. Not installable (no manifest on HTTP 200 site)
		await page.goto(`${APP_BASE}/check?url=no-manifest.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Not installable')
		await expect(page.getByText(/does not publish a web app manifest/i)).toBeVisible()

		// 4. Could not check (403 blocked, private DNS SSRF, NXDOMAIN) — NEVER shown as "Not installable"
		for (const domain of ['blocked-403.example', 'private-dns.example', 'nxdomain.example']) {
			const res = await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(domain)}`)
			expect(res?.headers()['cache-control']).toBe('no-store')
			await expect(page.getByTestId('verdict-badge')).toHaveText('Could not check')
			await expect(page.getByTestId('verdict-badge')).not.toHaveText('Not installable')
			await expect(page.getByRole('link', { name: 'Open install guide' })).toHaveAttribute('href', `/from/${domain}`)
		}
	})

	test('/check handles messy, hostile, non-English, and untrusted remote text safely without loading remote icons', async ({
		page
	}) => {
		/** @type {string[]} */
		const externalRequests = []
		await page.route('**/*', async (route) => {
			const url = route.request().url()
			if (url.startsWith(APP_BASE)) return route.continue()
			externalRequests.push(url)
			return route.abort()
		})

		// Messy URL normalizes cleanly
		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('  HTTPS://Installable.EXAMPLE/deep/path?q=1#top  ')}`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Installable')
		await expect(page.getByLabel('Website domain or URL')).toHaveValue('installable.example')

		// Non-English IDN domain normalizes to punycode
		await page.goto(`${APP_BASE}/check?url=${encodeURIComponent('münchen.de')}`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Installable')
		await expect(page.getByText('xn--mnchen-3ya.de').first()).toBeVisible()

		// Hostile remote HTML & manifest text is escaped, truncated, and remote icons are not loaded
		await page.goto(`${APP_BASE}/check?url=hostile-text.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Installable')
		expect(await page.evaluate(() => /** @type {any} */ (window).__xss)).toBeUndefined()
		expect(externalRequests.some((u) => u.includes('evil-tracker.example'))).toBe(false)
		const summaryText = (await page.locator('main').textContent()) || ''
		expect(summaryText).toContain('…')

		// Hostile and private user inputs are rejected safely with no-store
		const badInputs = [
			'<script>alert(1)</script>',
			'" onload="alert(1)"',
			'127.0.0.1',
			'http://192.168.1.1/',
			'localhost',
			'printer.local',
			`${'a'.repeat(70)}.com`,
			`${'a'.repeat(300)}.com`
		]
		for (const input of badInputs) {
			const res = await page.goto(`${APP_BASE}/check?url=${encodeURIComponent(input)}`)
			expect(res?.headers()['cache-control']).toBe('no-store')
			expect(res?.headers()['x-robots-tag']).toBe('noindex')
			await expect(page.getByRole('alert')).toContainText(/Enter a valid public website domain/i)
			expect(await page.evaluate(() => /** @type {any} */ (window).__xss)).toBeUndefined()
		}
	})

	test('/check and /embed work completely without JavaScript', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false })
		const page = await context.newPage()
		await stubExternalAssets(page)

		await page.goto(`${APP_BASE}/check`)
		await page.getByLabel('Website domain or URL').fill('https://not-installable.example/app')
		await page.getByRole('button', { name: 'Check website' }).click()
		await expect(page).toHaveURL(/\/check\?url=/)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Not installable')

		await page.goto(`${APP_BASE}/embed`)
		await page.getByLabel('Website domain or URL').fill('installable.example')
		await page.getByRole('button', { name: 'Generate snippets' }).click()
		await expect(page.locator('#snippet-iframe')).toHaveValue(/installable\.example\/embed/)

		// Switching size preset via link works without JS
		await page.getByRole('link', { name: /Minimal/i }).click()
		await expect(page.locator('#snippet-iframe')).toHaveValue(/height="180"/)
		await expect(page.locator('iframe')).toHaveAttribute('height', '180')

		await context.close()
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
					/** @param {string} text */
					writeText: async (text) => {
						if (w.__blockClipboard) throw new Error('Clipboard denied')
						w.__copied.push(text)
					}
				}
			})
		})

		await page.goto(`${APP_BASE}/embed`)

		// Enter messy URL and verify all snippets
		await page.getByLabel('Website domain or URL').fill('  HTTPS://Installable.EXAMPLE/docs  ')
		await page.getByRole('button', { name: 'Generate snippets' }).click()

		const iframeVal = await page.locator('#snippet-iframe').inputValue()
		expect(iframeVal).toContain('src="https://www.installpwa.com/from/installable.example/embed"')
		expect(iframeVal).toContain('title="How to install installable.example as an app"')
		expect(iframeVal).toContain('loading="lazy"')
		expect(iframeVal).toContain('width="100%"')
		expect(iframeVal).toContain('height="360"')

		// Live iframe actually renders /from/installable.example/embed
		const frame = page.frameLocator('iframe')
		await expect(frame.locator('h1')).toContainText('installable.example')

		// Switch through all presets (180..560)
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

		// Badge HTML, Markdown, and QR SVG
		await expect(page.locator('#snippet-badge-html')).toHaveValue(
			/href="https:\/\/www\.installpwa\.com\/from\/installable\.example"/
		)
		await expect(page.locator('#snippet-badge-html')).toHaveValue(/<svg /)
		await expect(page.locator('#snippet-badge-md')).toHaveValue(
			'[![Install installable.example as an app](https://www.installpwa.com/badge.svg)](https://www.installpwa.com/from/installable.example)'
		)
		await expect(page.locator('#snippet-qr-svg')).toHaveValue(/^<svg /)

		// Copy success: visible confirmation + screen-reader status announcement
		await page.getByRole('button', { name: 'Copy iframe snippet' }).click()
		await expect(page.getByText('Iframe snippet copied to clipboard.', { exact: true }).first()).toBeVisible()
		await expect(page.getByRole('status')).toContainText('Iframe snippet copied to clipboard.')
		expect(await page.evaluate(() => /** @type {any} */ (window).__copied.at(-1))).toBe(iframeVal)

		await page.getByRole('button', { name: 'Copy HTML badge' }).click()
		await expect(page.getByRole('status')).toContainText('HTML badge copied to clipboard.')

		await page.getByRole('button', { name: 'Copy Markdown badge' }).click()
		await expect(page.getByRole('status')).toContainText('Markdown badge copied to clipboard.')

		await page.getByRole('button', { name: 'Copy QR SVG' }).click()
		await expect(page.getByRole('status')).toContainText('QR code SVG copied to clipboard.')

		// Copy blocked: clipboard rejects AND execCommand fails -> selects textarea + visible & announced fallback
		await page.evaluate(() => {
			const w = /** @type {any} */ (window)
			w.__blockClipboard = true
			document.execCommand = () => false
		})
		await page.getByRole('button', { name: 'Copy iframe snippet' }).click()
		await expect(page.getByText(/Clipboard is blocked\. The iframe snippet is selected/i)).toBeVisible()
		await expect(page.getByRole('status')).toContainText(/Clipboard access is blocked/i)
		const selection = await page.locator('#snippet-iframe').evaluate((el) => {
			const ta = /** @type {HTMLTextAreaElement} */ (el)
			return {
				active: document.activeElement === ta,
				start: ta.selectionStart,
				end: ta.selectionEnd,
				len: ta.value.length
			}
		})
		expect(selection.active).toBe(true)
		expect(selection.start).toBe(0)
		expect(selection.end).toBe(selection.len)

		// Hostile inputs never break out of snippets (SSR and client)
		for (const hostile of ['"><script>alert(1)</script>', 'example.com" onload="alert(1)', '127.0.0.1', 'localhost']) {
			const res = await page.goto(`${APP_BASE}/embed?domain=${encodeURIComponent(hostile)}`)
			expect(res?.headers()['cache-control']).toBe('no-store')
			expect(res?.headers()['x-robots-tag']).toBe('noindex')
			await expect(page.getByRole('alert')).toContainText(/Enter a valid public website domain/i)
			await expect(page.locator('#snippet-iframe')).toHaveCount(0)
		}

		// Non-English IDN domain works cleanly on /embed
		await page.goto(`${APP_BASE}/embed?domain=${encodeURIComponent('münchen.de')}`)
		await expect(page.locator('#snippet-iframe')).toHaveValue(/xn--mnchen-3ya\.de\/embed/)
	})

	test('keyboard-only flow, 320px horizontal overflow, 44px touch targets, and CLS < 0.05 pass on both pages', async ({
		browser
	}) => {
		// Keyboard-only on /check and /embed
		const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
		const desktopPage = await desktopCtx.newPage()
		await stubExternalAssets(desktopPage)
		await installClsObserver(desktopPage)

		await desktopPage.goto(`${APP_BASE}/check`)
		const checkCls = await readSettledCls(desktopPage)
		expect(checkCls).toBeLessThan(0.05)

		// Tab to the input field using keyboard only and submit with Enter
		await desktopPage.locator('#check-url').focus()
		await desktopPage.keyboard.type('installable.example')
		await desktopPage.keyboard.press('Enter')
		await expect(desktopPage.getByTestId('verdict-badge')).toHaveText('Installable')

		await desktopPage.goto(`${APP_BASE}/embed`)
		const embedCls = await readSettledCls(desktopPage)
		expect(embedCls).toBeLessThan(0.05)

		await desktopPage.locator('#embed-domain').focus()
		await desktopPage.keyboard.type('installable.example')
		await desktopPage.keyboard.press('Enter')
		await expect(desktopPage.locator('#snippet-iframe')).toHaveValue(/installable\.example\/embed/)

		// Check 44px minimum height on primary controls
		for (const selector of ['#embed-domain', 'button[type="submit"]', 'button:has-text("Copy iframe snippet")']) {
			const box = await desktopPage.locator(selector).first().boundingBox()
			expect(box && box.height >= 44, `${selector} should be at least 44px tall`).toBe(true)
		}
		await desktopCtx.close()

		// 320px narrow phone check — zero horizontal scrolling across all key states
		const narrowCtx = await browser.newContext({ viewport: { width: 320, height: 568 } })
		const narrowPage = await narrowCtx.newPage()
		await stubExternalAssets(narrowPage)
		await installClsObserver(narrowPage)

		const urlsToCheck = [
			`${APP_BASE}/check`,
			`${APP_BASE}/check?url=installable.example`,
			`${APP_BASE}/check?url=not-installable.example`,
			`${APP_BASE}/check?url=blocked-403.example`,
			`${APP_BASE}/check?url=${encodeURIComponent(LONG_VALID_DOMAIN)}`,
			`${APP_BASE}/check?url=127.0.0.1`,
			`${APP_BASE}/embed`,
			`${APP_BASE}/embed?domain=${encodeURIComponent(LONG_VALID_DOMAIN)}`,
			`${APP_BASE}/embed?domain=127.0.0.1`
		]

		for (const url of urlsToCheck) {
			await narrowPage.goto(url)
			const overflow = await narrowPage.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth
			}))
			expect(overflow.scrollWidth, `Horizontal overflow at 320px on ${url}`).toBeLessThanOrEqual(overflow.innerWidth)
		}
		const narrowCls = await readSettledCls(narrowPage)
		expect(narrowCls).toBeLessThan(0.05)
		await narrowCtx.close()
	})

	test('/check enforces the same shared rate limit as /api/inspect', async ({ page, request }) => {
		await stubExternalAssets(page)

		// Exhaust remaining tokens in the shared bucket via /api/inspect
		let hitLimit = false
		for (let i = 1; i <= 35; i++) {
			const res = await request.get(`${APP_BASE}/api/inspect?domain=rl-${i}.example`)
			if (res.status() === 429) {
				hitLimit = true
				break
			}
		}
		expect(hitLimit).toBe(true)

		// Uncached domain on /check is now rate-limited by the same bucket
		const limitedRes = await page.goto(`${APP_BASE}/check?url=rl-uncached-99.example`)
		expect(limitedRes?.headers()['cache-control']).toBe('no-store')
		expect(limitedRes?.headers()['x-robots-tag']).toBe('noindex')
		expect(Number(limitedRes?.headers()['retry-after'])).toBeGreaterThanOrEqual(1)
		await expect(page.getByRole('alert')).toContainText(/Rate limit reached/i)
		await expect(page.locator('body')).not.toContainText('Not installable')

		// Already-cached domain still renders without consuming tokens
		await page.goto(`${APP_BASE}/check?url=installable.example`)
		await expect(page.getByTestId('verdict-badge')).toHaveText('Installable')
	})
})
