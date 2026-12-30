import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { GUIDES, GUIDES_LAST_VERIFIED, POPULAR_GUIDE_DOMAINS, shouldOmitTitleSuffix } from '../src/lib/data/guides.js'
import { SITE_ORIGIN } from '../src/lib/domain.js'
import { BASE, installClsObserver, readSettledCls, stubExternal } from './helpers/paint-gate.js'

const USER_AGENTS = {
	iphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
	androidChrome:
		'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
	samsungBrowser:
		'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
	macSafari:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
	macChrome:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
	macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0',
	windowsChrome:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
	windowsEdge:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
	windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0',
	linuxChrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
	instagramIos:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0'
}

test('/guides and all six guide pages return 200 with title, canonical, social tags, structured data, and sitemap entries', async ({
	page,
	request
}) => {
	await stubExternal(page)

	const hubRes = await request.get(`${BASE}/guides`)
	expect(hubRes.status()).toBe(200)
	expect(hubRes.headers()['cache-control']).toContain('public, max-age=3600')

	await page.goto(`${BASE}/guides`)
	await expect(page).toHaveTitle('How to install a website as an app — Device guides')
	await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Install PWA')
	await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/guides`)
	await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE_ORIGIN}/guides`)
	await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /screenshot\.akbal\.dev/)
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /iPhone/)

	const hubLdText = await page.locator('script[type="application/ld+json"]').textContent()
	const hubLd = JSON.parse(hubLdText ?? '')
	expect(hubLd['@type']).toBe('BreadcrumbList')
	expect(hubLdText).not.toContain('HowTo')
	expect(hubLdText).not.toContain('FAQPage')

	for (const guide of GUIDES) {
		const url = `${BASE}/guides/${guide.slug}`
		const res = await request.get(url)
		expect(res.status(), url).toBe(200)
		expect(res.headers()['cache-control']).toContain('public, max-age=3600')

		await page.goto(url)
		const expectedTitle = shouldOmitTitleSuffix(guide.title) ? guide.title : `${guide.title} – Install PWA`
		await expect(page).toHaveTitle(expectedTitle)
		await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Install PWA')
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE_ORIGIN}/guides/${guide.slug}`)
		await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
			'content',
			`${SITE_ORIGIN}/guides/${guide.slug}`
		)
		await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', guide.metaDescription)
		await expect(page.locator('h1')).toHaveText(guide.title)
		await expect(page.locator(`time[datetime="${GUIDES_LAST_VERIFIED}"]`).first()).toBeVisible()
		await expect(page.locator('nav[aria-label="Breadcrumb"]')).toContainText(guide.shortTitle)

		const ldText = await page.locator('script[type="application/ld+json"]').textContent()
		const ld = JSON.parse(ldText ?? '')
		expect(Array.isArray(ld)).toBe(true)
		expect(ld[0]['@type']).toBe('Article')
		expect(ld[0].headline).toBe(guide.title)
		expect(ld[1]['@type']).toBe('BreadcrumbList')
		expect(ldText).not.toContain('HowTo')
		expect(ldText).not.toContain('FAQPage')
	}

	const missingRes = await request.get(`${BASE}/guides/nonexistent-device`)
	expect(missingRes.status()).toBe(404)

	const sitemap = await (await request.get(`${BASE}/sitemap.xml`)).text()
	expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/guides</loc>`)
	for (const guide of GUIDES) {
		expect(sitemap).toContain(`<loc>${SITE_ORIGIN}/guides/${guide.slug}</loc>`)
	}
	expect(sitemap).toContain(`<lastmod>${GUIDES_LAST_VERIFIED}</lastmod>`)
})

test('served HTML for /guides is identical regardless of User-Agent', async ({ request }) => {
	const bodies = await Promise.all(
		Object.values(USER_AGENTS).map(async (ua) => {
			const res = await request.get(`${BASE}/guides`, { headers: { 'user-agent': ua } })
			expect(res.status()).toBe(200)
			return res.text()
		})
	)

	for (const body of bodies.slice(1)) {
		expect(body).toBe(bodies[0])
	}
	expect(bodies[0]).not.toContain('data-testid="device-pointer"')
})

test('internal linking connects homepage, hub, guides, and /check without touching /from/<domain> or embed', async ({
	page
}) => {
	await stubExternal(page)

	await page.goto(`${BASE}/`)
	const homeGuidesLink = page.locator('a[href="/guides"]').first()
	await expect(homeGuidesLink).toBeVisible()
	await homeGuidesLink.click()
	await page.waitForURL('**/guides')

	await expect(page.locator('a[href="/check"]').first()).toBeVisible()
	for (const guide of GUIDES) {
		await expect(page.locator(`a[href="/guides/${guide.slug}"]`).first()).toBeVisible()
	}

	await page.locator('a[href="/guides/ios-safari"]').first().click()
	await page.waitForURL('**/guides/ios-safari')
	await expect(page.locator('a[href="/check"]').first()).toBeVisible()
	await expect(page.locator('a[href="/guides"]').first()).toBeVisible()
	for (const other of GUIDES.filter((g) => g.slug !== 'ios-safari')) {
		await expect(page.locator(`a[href="/guides/${other.slug}"]`)).toBeVisible()
	}

	// /from/<domain> links to all device guides below the first screen; /from/<domain>/embed adds none
	await page.goto(`${BASE}/from/youtube.com`)
	await expect(page.locator('a[href="/guides"]')).toHaveCount(1)
	for (const guide of GUIDES) {
		await expect(page.locator(`a[href="/guides/${guide.slug}"]`).first()).toBeAttached()
	}
	await page.goto(`${BASE}/from/youtube.com/embed`)
	await expect(page.locator('a[href*="/guides"]')).toHaveCount(0)
	await expect(page.locator('.guide-questions')).toHaveCount(0)
})

test('guide website input works with and without JavaScript and rejects bad input', async ({ browser }) => {
	// With JavaScript
	const jsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
	const jsPage = await jsCtx.newPage()
	await stubExternal(jsPage)

	await jsPage.goto(`${BASE}/guides/ios-safari`)
	for (const bad of ['', 'not a url', '127.0.0.1', 'localhost', 'javascript:alert(1)']) {
		await jsPage.locator('#guide-site-input').fill(bad)
		await jsPage.getByRole('button', { name: 'Open install page' }).click()
		await expect(jsPage.getByRole('alert')).toContainText(/Enter a valid public website address/i)
		expect(jsPage.url()).toBe(`${BASE}/guides/ios-safari`)
	}

	await jsPage.locator('#guide-site-input').fill('https://open.spotify.com/playlist/123')
	await jsPage.getByRole('button', { name: 'Open install page' }).click()
	await jsPage.waitForURL('**/from/open.spotify.com')
	await jsCtx.close()

	// Without JavaScript
	const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 393, height: 852 } })
	const noJsPage = await noJsCtx.newPage()
	await stubExternal(noJsPage)

	await noJsPage.goto(`${BASE}/guides/android-chrome`)
	await noJsPage.locator('#guide-site-input').fill('127.0.0.1')
	const errNavPromise = noJsPage.waitForResponse((r) => r.url().includes('/guides/android-chrome?site='))
	await noJsPage.getByRole('button', { name: 'Open install page' }).click()
	const errRes = await errNavPromise
	expect(errRes.headers()['cache-control']).toBe('no-store')
	await expect(noJsPage.getByRole('alert')).toContainText(/Enter a valid public website address/i)
	await expect(noJsPage.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')

	await noJsPage.locator('#guide-site-input').fill('youtube.com')
	await noJsPage.getByRole('button', { name: 'Open install page' }).click()
	await noJsPage.waitForURL(/\/from\/youtube\.com(?:#)?$/)
	expect(new URL(noJsPage.url()).pathname).toBe('/from/youtube.com')
	expect(new URL(noJsPage.url()).hash).toBe('')
	expect(noJsPage.url()).not.toContain('#open-install-page')
	await noJsCtx.close()
})

test('hub device pointer appears for each device type in browser with CLS < 0.05', async ({ browser }) => {
	const cases = [
		{ ua: USER_AGENTS.iphone, expectedSlug: 'ios-safari', viewport: { width: 393, height: 852 }, isMobile: true },
		{
			ua: USER_AGENTS.androidChrome,
			expectedSlug: 'android-chrome',
			viewport: { width: 375, height: 667 },
			isMobile: true
		},
		{
			ua: USER_AGENTS.samsungBrowser,
			expectedSlug: 'samsung-browser',
			viewport: { width: 375, height: 667 },
			isMobile: true
		},
		{
			ua: USER_AGENTS.macSafari,
			expectedSlug: 'macos-safari',
			viewport: { width: 1280, height: 800 },
			isMobile: false
		},
		{
			ua: USER_AGENTS.windowsChrome,
			expectedSlug: 'windows-mac-chrome-edge',
			viewport: { width: 1280, height: 800 },
			isMobile: false
		},
		{
			ua: USER_AGENTS.windowsEdge,
			expectedSlug: 'windows-mac-chrome-edge',
			viewport: { width: 1280, height: 800 },
			isMobile: false
		},
		{
			ua: USER_AGENTS.instagramIos,
			expectedSlug: 'in-app-browsers',
			viewport: { width: 393, height: 852 },
			isMobile: true
		}
	]

	for (const c of cases) {
		const ctx = await browser.newContext({
			userAgent: c.ua,
			viewport: c.viewport,
			isMobile: c.isMobile,
			hasTouch: c.isMobile
		})
		const page = await ctx.newPage()
		await stubExternal(page, 'fulfill', { waitForPaint: true })
		await installClsObserver(page, { ignoreSyntheticMobileInput: true })

		await page.goto(`${BASE}/guides`)
		const pointer = page.getByTestId('device-pointer')
		await expect(pointer).toBeVisible()
		await expect(pointer).toHaveAttribute('data-guide-slug', c.expectedSlug)
		await expect(pointer.locator(`a[href="/guides/${c.expectedSlug}"]`)).toBeVisible()

		const cls = await readSettledCls(page)
		expect(cls, `CLS too high for ${c.expectedSlug}`).toBeLessThan(0.05)
		await ctx.close()
	}
})

const POINTER_FIT_CASES = [
	{ name: 'iphone', ua: USER_AGENTS.iphone, expectedSlug: 'ios-safari', isMobile: true },
	{ name: 'androidChrome', ua: USER_AGENTS.androidChrome, expectedSlug: 'android-chrome', isMobile: true },
	{ name: 'samsungBrowser', ua: USER_AGENTS.samsungBrowser, expectedSlug: 'samsung-browser', isMobile: true },
	{ name: 'instagramIos', ua: USER_AGENTS.instagramIos, expectedSlug: 'in-app-browsers', isMobile: true },
	{ name: 'macChrome', ua: USER_AGENTS.macChrome, expectedSlug: 'windows-mac-chrome-edge', isMobile: false },
	{ name: 'windowsFirefox', ua: USER_AGENTS.windowsFirefox, expectedSlug: 'windows-mac-chrome-edge', isMobile: false }
]

const POINTER_FIT_VIEWPORTS = [
	{ width: 320, height: 568 },
	{ width: 344, height: 667 },
	{ width: 375, height: 667 },
	{ width: 640, height: 375 },
	{ width: 667, height: 375 },
	{ width: 700, height: 375 }
]

for (const c of POINTER_FIT_CASES) {
	test(`hub device pointer (${c.name}) stays inside its box across small phones and landscape viewports`, async ({
		browser
	}) => {
		for (const viewport of POINTER_FIT_VIEWPORTS) {
			const ctx = await browser.newContext({
				userAgent: c.ua,
				viewport,
				isMobile: c.isMobile,
				hasTouch: c.isMobile
			})
			const page = await ctx.newPage()
			await stubExternal(page, 'fulfill', { waitForPaint: true })
			await installClsObserver(page, { ignoreSyntheticMobileInput: true })

			await page.goto(`${BASE}/guides`)
			const pointer = page.getByTestId('device-pointer')
			await expect(pointer).toBeVisible()
			await expect(pointer).toHaveAttribute('data-guide-slug', c.expectedSlug)

			const layout = await pointer.evaluate((box) => {
				const br = box.getBoundingClientRect()
				const cs = getComputedStyle(box)
				const innerTop = br.top + (parseFloat(cs.borderTopWidth) || 0)
				const innerBottom = br.bottom - (parseFloat(cs.borderBottomWidth) || 0)
				const innerLeft = br.left + (parseFloat(cs.borderLeftWidth) || 0)
				const innerRight = br.right - (parseFloat(cs.borderRightWidth) || 0)

				/** @type {string[]} */
				const issues = []
				if (box.scrollHeight > box.clientHeight + 1) {
					issues.push(`scrollHeight(${box.scrollHeight}) > clientHeight(${box.clientHeight})`)
				}
				if (box.scrollWidth > box.clientWidth + 1) {
					issues.push(`scrollWidth(${box.scrollWidth}) > clientWidth(${box.clientWidth})`)
				}
				for (const child of box.querySelectorAll('div, p, a')) {
					const r = child.getBoundingClientRect()
					if (
						r.top < innerTop - 1 ||
						r.bottom > innerBottom + 1 ||
						r.left < innerLeft - 1 ||
						r.right > innerRight + 1
					) {
						issues.push(`${child.tagName} overflows pointer box`)
					}
					if (child.scrollHeight > child.clientHeight + 1 || child.scrollWidth > child.clientWidth + 1) {
						issues.push(`${child.tagName} text is clipped`)
					}
				}
				const button = box.querySelector('a')
				const buttonHeight = button ? button.getBoundingClientRect().height : 0
				return {
					issues,
					buttonHeight,
					docOverflow: document.documentElement.scrollWidth > window.innerWidth
				}
			})

			expect(layout.issues, `${c.name} at ${viewport.width}x${viewport.height}`).toEqual([])
			expect(
				layout.buttonHeight,
				`${c.name} button tap target at ${viewport.width}x${viewport.height}`
			).toBeGreaterThanOrEqual(44)
			expect(layout.docOverflow, `document horizontal overflow for ${c.name} at ${viewport.width}`).toBe(false)

			const cls = await readSettledCls(page)
			expect(cls, `CLS too high for ${c.name} at ${viewport.width}x${viewport.height}`).toBeLessThan(0.05)

			await ctx.close()
		}
	})
}

test('no horizontal overflow at 320px and automated accessibility checks pass on hub and all guides', async ({
	browser
}) => {
	const ctx = await browser.newContext({ viewport: { width: 320, height: 568 } })
	const page = await ctx.newPage()
	await stubExternal(page)

	const paths = ['/guides', ...GUIDES.map((g) => `/guides/${g.slug}`), '/guides/ios-safari?site=bad']

	for (const path of paths) {
		await page.goto(`${BASE}${path}`)

		const audit = await page.evaluate(() => {
			/** @param {string} cssColor */
			function parseRgb(cssColor) {
				const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
				if (!m) return null
				return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) }
			}
			/** @param {{ r: number, g: number, b: number }} c */
			function luminance(c) {
				const [r, g, b] = [c.r, c.g, c.b].map((v) => {
					const s = v / 255
					return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
				})
				return 0.2126 * r + 0.7152 * g + 0.0722 * b
			}
			/** @param {Element} el */
			function effectiveBg(el) {
				/** @type {Element | null} */
				let cur = el
				while (cur) {
					const parsed = parseRgb(getComputedStyle(cur).backgroundColor)
					if (parsed && parsed.a > 0.9) return parsed
					cur = cur.parentElement
				}
				return { r: 255, g: 255, b: 255, a: 1 }
			}

			const overflow = document.documentElement.scrollWidth > window.innerWidth
			const h1Count = document.querySelectorAll('h1').length
			const hasMain = Boolean(document.querySelector('main'))
			const hasLang = Boolean(document.documentElement.lang)

			// Heading levels must not skip (e.g. h1 -> h3)
			const headingLevels = [...document.querySelectorAll('main h1, main h2, main h3, main h4')].map((h) =>
				Number(h.tagName.slice(1))
			)
			let skippedHeading = false
			for (let i = 1; i < headingLevels.length; i++) {
				if (headingLevels[i] - headingLevels[i - 1] > 1) skippedHeading = true
			}

			// Every form input inside main must have a label
			const unlabeledInputs = [...document.querySelectorAll('main input, main textarea, main select')].filter((el) => {
				const id = el.getAttribute('id')
				const hasLabel = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false
				return !hasLabel && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')
			}).length

			// Every image must have alt attribute
			const missingAlt = [...document.querySelectorAll('img')].filter((img) => !img.hasAttribute('alt')).length

			// Every interactive link/button in main must have an accessible name
			const unnamedControls = [...document.querySelectorAll('main a, main button')].filter((el) => {
				const text = (el.textContent || '').trim()
				return !text && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')
			}).length

			// WCAG AA contrast check on main text & buttons
			/** @type {string[]} */
			const lowContrast = []
			for (const el of document.querySelectorAll('main h1, main h2, main h3, main p, main a, main button, main li')) {
				const rect = el.getBoundingClientRect()
				if (rect.width === 0 || rect.height === 0) continue
				const style = getComputedStyle(el)
				if (style.visibility === 'hidden' || style.display === 'none') continue
				if (style.backgroundImage && style.backgroundImage !== 'none') continue
				const fg = parseRgb(style.color)
				if (!fg) continue
				const bg = effectiveBg(el)
				const l1 = Math.max(luminance(fg), luminance(bg))
				const l2 = Math.min(luminance(fg), luminance(bg))
				const ratio = (l1 + 0.05) / (l2 + 0.05)
				const fontSize = parseFloat(style.fontSize)
				const isLarge = fontSize >= 24 || (fontSize >= 18.66 && Number(style.fontWeight) >= 700)
				const minRatio = isLarge ? 3.0 : 4.5
				if (ratio < minRatio) {
					lowContrast.push(`${el.tagName}:${(el.textContent || '').trim().slice(0, 30)}=${ratio.toFixed(2)}`)
				}
			}

			return {
				overflow,
				h1Count,
				hasMain,
				hasLang,
				skippedHeading,
				unlabeledInputs,
				missingAlt,
				unnamedControls,
				lowContrast
			}
		})

		expect(audit.overflow, `Horizontal overflow at 320px on ${path}`).toBe(false)
		expect(audit.h1Count, `Expected exactly 1 h1 on ${path}`).toBe(1)
		expect(audit.hasMain, `Missing <main> on ${path}`).toBe(true)
		expect(audit.hasLang, `Missing html[lang] on ${path}`).toBe(true)
		expect(audit.skippedHeading, `Skipped heading level on ${path}`).toBe(false)
		expect(audit.unlabeledInputs, `Unlabeled inputs on ${path}`).toBe(0)
		expect(audit.missingAlt, `Images missing alt on ${path}`).toBe(0)
		expect(audit.unnamedControls, `Unnamed controls on ${path}`).toBe(0)
		expect(audit.lowContrast, `Low contrast elements on ${path}`).toEqual([])
	}

	await ctx.close()
})

test('rendered guides use Samsung Browser everywhere and mention Samsung Internet only in the "formerly" note', async ({
	page
}) => {
	await stubExternal(page)

	const paths = ['/guides', ...GUIDES.map((g) => `/guides/${g.slug}`)]
	for (const path of paths) {
		await page.goto(`${BASE}${path}`)
		const bodyText = await page.evaluate(() => document.body.innerText)

		if (path === '/guides/samsung-browser') {
			const allMatches = bodyText.match(/samsung\s+internet/gi) ?? []
			expect(allMatches).toHaveLength(1)
			expect(bodyText).toContain('(formerly Samsung Internet)')
			expect(bodyText.replace(/\(formerly Samsung Internet\)/, '')).not.toMatch(/samsung\s+internet/i)
		} else {
			expect(bodyText, `Unexpected "Samsung Internet" on ${path}`).not.toMatch(/samsung\s+internet/i)
		}
	}
})

test('Windows & Mac guide renders accurate Firefox Windows steps, button names, macOS/Linux status, and Mozilla links', async ({
	browser
}) => {
	const ctx = await browser.newContext({
		userAgent: USER_AGENTS.windowsFirefox,
		viewport: { width: 1280, height: 800 }
	})
	const page = await ctx.newPage()
	await stubExternal(page)

	await page.goto(`${BASE}/guides`)
	const pointerButton = page.getByTestId('device-pointer').locator('a')
	await expect(pointerButton).toHaveAttribute('aria-label', /Firefox/i)
	await expect(pointerButton).toHaveAttribute('aria-label', /Windows Firefox/i)
	const desktopCard = page.locator('a[href="/guides/windows-mac-chrome-edge"]').nth(1)
	await expect(desktopCard).toContainText(/Windows Firefox/i)
	await expect(desktopCard).toContainText(/Firefox on Windows only/i)

	await page.goto(`${BASE}/guides/windows-mac-chrome-edge`)
	await expect(page).toHaveTitle(/Firefox \(Windows\)/)
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /Firefox on Windows only/i)

	const main = page.locator('main')
	await expect(main).toContainText('Firefox (Windows 143+)')
	await expect(main).toContainText('Add tab to taskbar')
	await expect(main).toContainText('Remove tab from taskbar')
	await expect(main).toContainText('150')
	await expect(main).toContainText('Microsoft Store')
	await expect(main).toContainText('browser.taskbarTabs.enabled')
	await expect(main).not.toContainText('desktop Firefox requires a third-party extension')
	await expect(page.locator('a[href="https://support.mozilla.org/en-US/kb/web-apps-firefox-windows"]')).toBeVisible()
	await expect(
		page.locator('a[href="https://firefox-source-docs.mozilla.org/browser/components/taskbartabs/docs/index.html"]')
	).toBeVisible()
	await ctx.close()
})

test('hub and all guides have no horizontal overflow at 320px with 200% text size', async ({ browser }) => {
	const ctx = await browser.newContext({
		userAgent: USER_AGENTS.iphone,
		viewport: { width: 320, height: 568 },
		isMobile: true,
		hasTouch: true
	})
	const page = await ctx.newPage()
	await stubExternal(page)

	for (const path of ['/guides', ...GUIDES.map((g) => `/guides/${g.slug}`)]) {
		await page.goto(`${BASE}${path}`)
		if (path === '/guides') await expect(page.getByTestId('device-pointer')).toBeVisible()
		await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
		const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)
		expect(scrollWidth, `200% text overflow at 320px on ${path}`).toBeLessThanOrEqual(320)
	}

	await ctx.close()
})

test('hub device pointer box height changes by at most 2px before and after scripts load at 280, 320, and 360px across all device types', async ({
	browser
}) => {
	const devices = [
		{ name: 'iphone', ua: USER_AGENTS.iphone, isMobile: true },
		{ name: 'androidChrome', ua: USER_AGENTS.androidChrome, isMobile: true },
		{ name: 'samsungBrowser', ua: USER_AGENTS.samsungBrowser, isMobile: true },
		{ name: 'instagramIos', ua: USER_AGENTS.instagramIos, isMobile: true },
		{ name: 'macSafari', ua: USER_AGENTS.macSafari, isMobile: false },
		{ name: 'macChrome', ua: USER_AGENTS.macChrome, isMobile: false },
		{ name: 'macFirefox', ua: USER_AGENTS.macFirefox, isMobile: false },
		{ name: 'windowsChrome', ua: USER_AGENTS.windowsChrome, isMobile: false },
		{ name: 'windowsEdge', ua: USER_AGENTS.windowsEdge, isMobile: false },
		{ name: 'windowsFirefox', ua: USER_AGENTS.windowsFirefox, isMobile: false },
		{ name: 'linuxChrome', ua: USER_AGENTS.linuxChrome, isMobile: false }
	]

	for (const width of [280, 320, 360]) {
		const noJsCtx = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width, height: 667 }
		})
		const noJsPage = await noJsCtx.newPage()
		await stubExternal(noJsPage)
		await noJsPage.goto(`${BASE}/guides`)
		const beforeHeight = await noJsPage
			.getByTestId('device-pointer-slot')
			.evaluate((el) => el.getBoundingClientRect().height)
		await noJsCtx.close()

		for (const device of devices) {
			const ctx = await browser.newContext({
				userAgent: device.ua,
				viewport: { width, height: 667 },
				isMobile: device.isMobile,
				hasTouch: device.isMobile
			})
			const page = await ctx.newPage()
			await stubExternal(page)
			await page.goto(`${BASE}/guides`)
			const pointer = page.getByTestId('device-pointer')
			await expect(pointer).toBeVisible()
			const afterHeight = await pointer.evaluate((el) => el.getBoundingClientRect().height)
			expect(
				Math.abs(afterHeight - beforeHeight),
				`${device.name} at ${width}px shifted from ${beforeHeight}px to ${afterHeight}px`
			).toBeLessThanOrEqual(2)
			await ctx.close()
		}
	}
})

const REJECTED_VIEWPORTS = [
	{ width: 320, height: 568 },
	{ width: 360, height: 640 },
	{ width: 393, height: 852 },
	{ width: 667, height: 375 },
	{ width: 844, height: 390 },
	{ width: 768, height: 1024 },
	{ width: 1280, height: 800 }
]
const REJECTED_ROUTES = [
	{ name: 'home', path: '/', input: '#website-url', button: 'Show install steps' },
	{ name: 'check', path: '/check', input: '#check-url', button: 'Check website' },
	{ name: 'embed', path: '/embed', input: '#embed-domain', button: 'Generate snippets' },
	...GUIDES.map((g) => ({
		name: `guide ${g.slug}`,
		path: `/guides/${g.slug}`,
		input: '#guide-site-input',
		button: 'Open install page'
	}))
]

for (const viewport of REJECTED_VIEWPORTS) {
	for (const javaScriptEnabled of [false, true]) {
		test(`rejected address message is inside ${viewport.width}x${viewport.height} on every form page with JavaScript ${javaScriptEnabled ? 'on' : 'off'}`, async ({
			browser
		}) => {
			const ctx = await browser.newContext({ javaScriptEnabled, viewport })
			const page = await ctx.newPage()
			await stubExternal(page)

			for (const route of REJECTED_ROUTES) {
				await page.goto(`${BASE}${route.path}`)
				await page.locator(route.input).fill('bad')
				await page.getByRole('button', { name: route.button }).click()
				if (!javaScriptEnabled) await page.waitForLoadState('domcontentloaded')

				const alert = page.getByRole('alert')
				await expect(
					alert,
					`${route.name} js=${javaScriptEnabled} at ${viewport.width}x${viewport.height}`
				).toBeVisible()
				const rect = await alert.evaluate((el) => {
					const r = el.getBoundingClientRect()
					return { top: r.top, bottom: r.bottom, height: r.height, innerHeight: window.innerHeight }
				})
				expect(rect.height, `${route.name} alert height`).toBeGreaterThan(0)
				expect(
					rect.top,
					`${route.name} js=${javaScriptEnabled} at ${viewport.width}x${viewport.height} alert top (${rect.top}) must be >= 0`
				).toBeGreaterThanOrEqual(0)
				expect(
					rect.bottom,
					`${route.name} js=${javaScriptEnabled} at ${viewport.width}x${viewport.height} alert bottom (${rect.bottom}) must fit within ${rect.innerHeight}`
				).toBeLessThanOrEqual(rect.innerHeight)

				if (route.name === 'home' && viewport.width === 393) {
					const contrast = await alert.evaluate((el) => {
						/** @param {string} cssColor */
						const parseRgb = (cssColor) => {
							const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
							return m
								? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) }
								: null
						}
						/** @param {{ r: number, g: number, b: number }} c */
						const luminance = (c) => {
							const [r, g, b] = [c.r, c.g, c.b].map((v) => {
								const s = v / 255
								return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
							})
							return 0.2126 * r + 0.7152 * g + 0.0722 * b
						}
						const fg = parseRgb(getComputedStyle(el).color)
						/** @type {Element | null} */
						let cur = el
						let bg = { r: 255, g: 255, b: 255, a: 1 }
						while (cur) {
							const parsed = parseRgb(getComputedStyle(cur).backgroundColor)
							if (parsed && parsed.a > 0.9) {
								bg = parsed
								break
							}
							cur = cur.parentElement
						}
						if (!fg) return 0
						const l1 = Math.max(luminance(fg), luminance(bg))
						const l2 = Math.min(luminance(fg), luminance(bg))
						return (l1 + 0.05) / (l2 + 0.05)
					})
					expect(contrast, `homepage alert contrast js=${javaScriptEnabled}`).toBeGreaterThanOrEqual(4.5)
				}
			}

			if (!javaScriptEnabled && viewport.width === 393) {
				// Valid homepage submit without JavaScript also redirects to /from/<domain> without stray fragment
				await page.goto(`${BASE}/`)
				await page.locator('#website-url').fill('youtube.com')
				await page.getByRole('button', { name: 'Show install steps' }).click()
				await page.waitForURL(/\/from\/youtube\.com(?:#)?$/)
				expect(new URL(page.url()).pathname).toBe('/from/youtube.com')
				expect(new URL(page.url()).hash).toBe('')
				expect(page.url()).not.toContain('#website-url')
			}

			await ctx.close()
		})
	}
}

test('error pages render styled site layout, real messages, links back, no-store, noindex, embed fit from 300x180, and safe 500 handling', async ({
	browser,
	request
}) => {
	const cases = [
		{ path: '/guides/nonexistent-device', status: 404, heading: 'Guide not found', embed: false },
		{ path: '/nonexistent-route-xyz', status: 404, heading: 'Page not found', embed: false },
		{ path: '/from/invalid:domain:test', status: 400, heading: 'Invalid website domain', embed: false },
		{ path: '/from/invalid:domain:test/embed', status: 400, heading: 'Invalid website domain', embed: true }
	]

	for (const c of cases) {
		const res = await request.get(`${BASE}${c.path}`)
		expect(res.status(), c.path).toBe(c.status)
		expect(res.headers()['cache-control'], `${c.path} cache-control`).toContain('no-store')
		expect(res.headers()['x-robots-tag'], `${c.path} x-robots-tag`).toBe('noindex')
	}

	for (const javaScriptEnabled of [true, false]) {
		const ctx = await browser.newContext({ javaScriptEnabled, viewport: { width: 393, height: 852 } })
		const page = await ctx.newPage()
		await stubExternal(page)

		for (const c of cases.filter((x) => !x.embed)) {
			const res = await page.goto(`${BASE}${c.path}`)
			expect(res?.status(), `${c.path} js=${javaScriptEnabled}`).toBe(c.status)
			await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
			await expect(page.locator('h1')).toHaveText(c.heading)
			await expect(page.locator('header img[src="/favicon.svg"]')).toBeVisible()
			await expect(page.locator('main a[href="/"]')).toBeVisible()
			await expect(page.locator('main a[href="/guides"]')).toBeVisible()
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
			expect(overflow, `${c.path} overflow js=${javaScriptEnabled}`).toBe(false)
		}

		await ctx.close()

		// Embed 400 must fit cleanly from 300x180 up without scrolling or overflow
		for (const viewport of [
			{ width: 300, height: 180 },
			{ width: 393, height: 852 },
			{ width: 1280, height: 800 }
		]) {
			const embedCtx = await browser.newContext({ javaScriptEnabled, viewport })
			const embedPage = await embedCtx.newPage()
			await stubExternal(embedPage)
			const res = await embedPage.goto(`${BASE}/from/invalid:domain:test/embed`)
			expect(res?.status()).toBe(400)
			await expect(embedPage.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
			await expect(embedPage.locator('h1')).toHaveText('Invalid website domain')
			for (const href of ['/', '/guides']) {
				const link = embedPage.locator(`main a[href="${href}"]`)
				await expect(link).toBeVisible()
				await expect(link).toHaveAttribute('target', '_blank')
				await expect(link).toHaveAttribute('rel', 'noopener')
			}
			const fit = await embedPage.evaluate(() => ({
				overflowX: document.documentElement.scrollWidth > window.innerWidth,
				overflowY: document.documentElement.scrollHeight > window.innerHeight
			}))
			expect(fit, `embed 400 at ${viewport.width}x${viewport.height} js=${javaScriptEnabled}`).toEqual({
				overflowX: false,
				overflowY: false
			})
			await embedCtx.close()
		}
	}

	// Verify real HTTP 500 from built production server leaks no internal details
	const port500 = 4219
	const base500 = `http://127.0.0.1:${port500}`
	const proc = spawn(
		process.execPath,
		['--import', resolve('tests/fixtures/throw-500.mjs'), resolve('build/index.js')],
		{
			env: { ...process.env, HOST: '127.0.0.1', PORT: String(port500), ORIGIN: base500 },
			stdio: 'pipe'
		}
	)
	try {
		const deadline = Date.now() + 15000
		while (Date.now() < deadline) {
			try {
				if ((await fetch(`${base500}/guides`)).status < 500) break
			} catch {
				// Starting up
			}
			await new Promise((r) => setTimeout(r, 100))
		}

		const res500 = await request.get(`${base500}/guides/__force_500__`)
		expect(res500.status()).toBe(500)
		expect(res500.headers()['cache-control']).toContain('no-store')
		expect(res500.headers()['x-robots-tag']).toBe('noindex')
		const rawHtml500 = await res500.text()
		expect(rawHtml500).not.toContain('SECRET_INTERNAL_STACK_12345')
		expect(rawHtml500).not.toContain('_page.server.js')

		const ctx500 = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 393, height: 852 } })
		const page500 = await ctx500.newPage()
		const nav500 = await page500.goto(`${base500}/guides/__force_500__`)
		expect(nav500?.status()).toBe(500)
		await expect(page500.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
		await expect(page500.locator('h1')).toHaveText('Something went wrong')
		await expect(page500.locator('header img[src="/favicon.svg"]')).toBeVisible()
		await expect(page500.locator('main a[href="/"]')).toBeVisible()
		await expect(page500.locator('main a[href="/guides"]')).toBeVisible()
		await expect(page500.locator('body')).not.toContainText('SECRET_INTERNAL_STACK_12345')
		await ctx500.close()
	} finally {
		if (!proc.killed) {
			proc.kill('SIGTERM')
			await new Promise((r) => {
				const t = setTimeout(r, 3000)
				proc.once('exit', () => {
					clearTimeout(t)
					r(null)
				})
			})
		}
	}
})

test('homepage and /from/<domain> serve new SEO text, links, and structured data without JavaScript', async ({
	browser,
	request
}) => {
	const homeHtml = await (await request.get(`${BASE}/`)).text()
	expect(homeHtml).toContain('How it works')
	expect(homeHtml).toContain('What is a PWA?')
	expect(homeHtml).toContain('Popular install guides')
	for (const domain of POPULAR_GUIDE_DOMAINS) {
		expect(homeHtml).toContain(`href="/from/${domain}"`)
	}
	expect(homeHtml).not.toMatch(/r34\.app|hentaiporn\.app|pornhub/i)
	for (const guide of GUIDES) {
		expect(homeHtml).toContain(`href="/guides/${guide.slug}"`)
	}

	const guideHtml = await (await request.get(`${BASE}/from/r34.app`)).text()
	expect(guideHtml).toContain('Questions about installing')
	expect(guideHtml).toContain('Do I need an app store or a file?')
	expect(guideHtml).toContain('Is it the same as the website?')
	expect(guideHtml).toContain('I do not see the install option.')
	expect(guideHtml).toContain('How do I remove it?')
	expect(guideHtml).toContain('href="/guides/in-app-browsers"')
	for (const guide of GUIDES) {
		expect(guideHtml).toContain(`href="/guides/${guide.slug}"`)
	}
	expect(guideHtml).not.toContain('does not require any permissions')
	expect(guideHtml).not.toContain('does not take up any space')

	const embedHtml = await (await request.get(`${BASE}/from/r34.app/embed`)).text()
	expect(embedHtml).not.toContain('Questions about installing')
	expect(embedHtml).not.toContain('/guides/')

	const noJsCtx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 393, height: 852 } })
	const noJsPage = await noJsCtx.newPage()
	await stubExternal(noJsPage)

	await noJsPage.goto(`${BASE}/`)
	await expect(noJsPage.getByRole('heading', { name: 'How it works' })).toBeVisible()
	await expect(noJsPage.getByRole('heading', { name: 'What is a PWA?' })).toBeVisible()
	await expect(noJsPage.getByRole('heading', { name: 'Popular install guides' })).toBeVisible()
	await expect(noJsPage.getByRole('heading', { name: 'Device install guides' })).toBeVisible()
	const noJsOverflow = await noJsPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
	expect(noJsOverflow).toBeLessThanOrEqual(1)

	await noJsPage.goto(`${BASE}/from/r34.app`)
	await expect(noJsPage.getByRole('heading', { name: 'Questions about installing r34.app' })).toBeVisible()
	const guideOverflow = await noJsPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
	expect(guideOverflow).toBeLessThanOrEqual(1)
	await noJsCtx.close()
})
