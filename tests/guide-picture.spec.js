import { expect, test } from '@playwright/test'
import { DEVICES } from '../src/lib/data/devices.js'
import { ALL_VISITORS, assertGuideFits, LONG_DOMAIN, showsPicture, visitorContext, VISITORS } from './helpers/guide.js'
import { BASE, stubExternal } from './helpers/paint-gate.js'

/** @typedef {import('./helpers/guide.js').Visitor} Visitor */

const APP_ICON =
	'<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128"/></svg>'

/** @type {['full' | 'embed', number, number][]} */
const SIZES = [
	['full', 320, 568],
	['full', 360, 640],
	['full', 375, 667],
	['full', 393, 740],
	['full', 393, 852],
	['full', 768, 1024],
	['full', 1280, 800],
	['embed', 300, 560],
	['embed', 320, 480],
	['embed', 361, 560],
	['embed', 361, 400],
	['embed', 360, 240],
	['embed', 360, 180],
	['embed', 640, 360],
	['embed', 700, 560]
]

/**
 * Runs in the page. Compares the ring with the button it points at, and with the edges of the picture.
 * @param {string} name
 */
function findRingProblems(name) {
	const stage = /** @type {HTMLElement} */ (document.querySelector('.stage'))
	const body = /** @type {HTMLElement} */ (stage.firstElementChild)
	const ring = /** @type {HTMLElement} */ (stage.querySelector('.target-ring'))
	const target = /** @type {HTMLElement} */ (stage.querySelector(`[data-target="${name}"]`))
	// The pulse makes the ring breathe. Measure it at rest.
	ring.style.animation = 'none'
	const [frame, drawn, circle, button] = [stage, body, ring, target].map((el) => el.getBoundingClientRect())
	ring.style.animation = ''

	/** @type {string[]} */
	const problems = []
	if (!target.checkVisibility({ opacityProperty: true, visibilityProperty: true })) problems.push('button is not shown')
	if (getComputedStyle(ring).opacity !== '1') problems.push('ring is not shown')
	const gaps = [
		button.left - circle.left,
		button.top - circle.top,
		circle.right - button.right,
		circle.bottom - button.bottom
	]
	if (gaps.some((gap) => gap < 0 || gap > 8)) problems.push(`ring is off the button: ${gaps.map(Math.round)}`)
	const inside = [
		circle.left - frame.left,
		circle.top - frame.top,
		frame.right - circle.right,
		frame.bottom - circle.bottom
	]
	if (inside.some((gap, i) => gap < (i % 2 ? -2 : -6)))
		problems.push(`button is outside the picture: ${inside.map(Math.round)}`)
	// An edge only fades when the drawing goes on behind it.
	if (frame.height > 200 && drawn.top < frame.top - 2 && inside[1] < 14) problems.push('button is in the top fade')
	if (frame.height > 200 && drawn.bottom > frame.bottom + 2 && inside[3] < 14)
		problems.push('button is in the bottom fade')
	return problems
}

/**
 * Open another website that shows our embed. The embed's own requests stay untouched,
 * because Playwright would add the headers that let a sandboxed iframe load scripts.
 * @param {import('@playwright/test').BrowserContext} context
 * @param {string} html
 */
async function openBlog(context, html) {
	const { createServer } = await import('node:http')
	const blog = createServer((_, response) => response.setHeader('content-type', 'text/html').end(html))
	await new Promise((resolve) => blog.listen(0, 'localhost', () => resolve(undefined)))
	context.once('close', () => blog.close())
	const { port } = /** @type {import('node:net').AddressInfo} */ (blog.address())
	await context.route(/^https:/, (route) => route.abort())
	const page = await context.newPage()
	await page.goto(`http://localhost:${port}/`)
	return page
}

/** @param {Visitor} visitor */
const buttonPhases = (visitor) => DEVICES[visitor.key].phases.filter(({ target }) => target !== 'app')

for (const [mode, width, height] of SIZES) {
	test(`${mode} ${width}x${height}: every step is readable and its button is in the picture`, async ({ browser }) => {
		test.setTimeout(90000)
		for (const visitor of ALL_VISITORS) {
			const context = await visitorContext(browser, visitor, { viewport: { width, height }, reducedMotion: 'reduce' })
			const page = await context.newPage()
			await stubExternal(page)
			for (const domain of ['squoosh.app', 'youtube.com', LONG_DOMAIN]) {
				await page.goto(`${BASE}/from/${domain}${mode === 'embed' ? '/embed' : ''}`)
				const picture = showsPicture({ width, height }, mode)
				const view = `${visitor.key} ${domain}`
				await expect(page.locator('.stage'), view).toBeAttached()
				await assertGuideFits(page, { mode, picture, steps: visitor.steps.length, minPictureHeight: 120 })
				if (!picture) continue
				for (const { step, target } of buttonPhases(visitor)) {
					await page
						.locator('.step')
						.nth(step - 1)
						.click()
					await expect(page.locator('.step').nth(step - 1)).toHaveAttribute('aria-current', 'step')
					expect(await page.evaluate(findRingProblems, target), `${view} step ${step}`).toEqual([])
				}
			}
			await context.close()
		}
	})
}

for (const visitor of ALL_VISITORS) {
	test(`${visitor.key}: the ring stays on the right button while the pictures play on a slow device`, async ({
		browser
	}) => {
		test.setTimeout(120000)
		const isComputer = visitor.tab === 'Computer'
		const context = await visitorContext(browser, visitor, {
			viewport: isComputer ? { width: 1280, height: 800 } : { width: 393, height: 852 }
		})
		const page = await context.newPage()
		await stubExternal(page)
		const cdp = await context.newCDPSession(page)
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
		await page.goto(`${BASE}/from/squoosh.app/embed`)

		await expect(page.locator('.stage')).toBeAttached()

		// Look ten times a second inside the page, because a slow test runner would miss short pictures.
		const { phases } = DEVICES[visitor.key]
		await page.evaluate(([source, list]) => {
			const problemsOf = /** @type {typeof findRingProblems} */ (new Function(`return ${source}`)())
			const w = /** @type {any} */ (window)
			w.__seen = {}
			const look = () => {
				const stage = /** @type {HTMLElement} */ (document.querySelector('.stage'))
				const ring = /** @type {HTMLElement} */ (stage.querySelector('.target-ring'))
				const index = Number(stage.dataset.phase)
				if (stage.querySelector('.pointing') && getComputedStyle(ring).opacity === '1') {
					const lit = document.querySelector('.step[aria-current] .step-number')?.textContent ?? 'none'
					const seen = w.__seen[index] ?? { lit: [], problems: [] }
					w.__seen[index] = seen
					if (!seen.lit.includes(lit)) seen.lit.push(lit)
					for (const problem of problemsOf(list[index].target)) {
						if (!seen.problems.includes(problem)) seen.problems.push(problem)
					}
				}
			}
			setInterval(look, 100)
		}, /** @type {[string, typeof phases]} */ ([findRingProblems.toString(), phases]))

		// Every picture comes by, and after the last one it starts again.
		const seen = () => page.evaluate(() => /** @type {any} */ (window).__seen)
		await expect.poll(async () => Object.keys(await seen()).length, { timeout: 80000 }).toBe(phases.length)
		await expect(page.locator('.stage')).toHaveAttribute('data-phase', '0', { timeout: 20000 })
		const result = await seen()
		for (const [i, { step, target }] of phases.entries()) {
			expect(result[i].problems, `picture ${i + 1}`).toEqual([])
			expect(result[i].lit, `picture ${i + 1}`).toEqual([target === 'app' ? 'none' : String(step)])
		}
		await context.close()
	})
}

test('the pictures play only while a visitor can see them, and pause on request', async ({ page }) => {
	test.setTimeout(60000)
	await stubExternal(page)
	await page.setViewportSize({ width: 393, height: 852 })
	await page.goto(`${BASE}/from/youtube.com`)
	const stage = page.locator('.stage')
	const phase = () => stage.getAttribute('data-phase')
	await expect(stage).toHaveAttribute('data-phase', '1', { timeout: 10000 })

	await page.evaluate(() => {
		document.body.style.paddingBottom = '2000px'
		window.scrollTo(0, 1500)
	})
	await expect(stage).not.toBeInViewport()
	await expect(page.locator('.screen.pointing')).toHaveCount(0)
	const hiddenAt = await phase()
	await page.waitForTimeout(4000)
	expect(await phase(), 'stands still out of view').toBe(hiddenAt)

	await page.evaluate(() => window.scrollTo(0, 0))
	await expect(stage, 'goes on in view').not.toHaveAttribute('data-phase', String(hiddenAt), { timeout: 10000 })

	await page.getByRole('button', { name: 'Pause the pictures' }).click()
	const pausedAt = await phase()
	await page.waitForTimeout(4000)
	expect(await phase(), 'stands still on pause').toBe(pausedAt)
	await page.getByRole('button', { name: 'Play the pictures' }).click()
	await expect(stage).not.toHaveAttribute('data-phase', String(pausedAt))
	await expect(page.getByRole('button', { name: 'Pause the pictures' })).toBeVisible()
})

test('a picture below the first screen of a website waits for the visitor', async ({ context }) => {
	const page = await openBlog(
		context,
		`<div style="height:1500px"></div><iframe src="${BASE}/from/squoosh.app/embed" width="361" height="560"></iframe>`
	)
	const stage = page.frameLocator('iframe').locator('.stage')
	await expect(stage).toBeAttached()
	await page.waitForTimeout(3500)
	await expect(stage).toHaveAttribute('data-phase', '0')
	await page.locator('iframe').scrollIntoViewIfNeeded()
	await expect(stage).toHaveAttribute('data-phase', '1', { timeout: 10000 })
})

test('with the keyboard: tabs, steps, pause and credit, each with a clear name', async ({ browser }) => {
	const context = await visitorContext(browser, VISITORS.iphone, { viewport: { width: 393, height: 852 } })
	const page = await context.newPage()
	await stubExternal(page)
	await page.goto(`${BASE}/from/squoosh.app/embed`)
	await expect(page.getByRole('tab', { name: 'iPhone' })).toHaveAttribute('aria-selected', 'true')

	const names = [
		'iPhone',
		'1 Tap the Page Menu button Page Menu',
		'2 Tap Share',
		'3 Tap View More',
		'4 Tap Add to Home Screen',
		'5 Tap Add',
		'Pause the pictures',
		'Add this to your site'
	]
	const roles = ['tab', 'button', 'button', 'button', 'button', 'button', 'button', 'link']
	for (const [i, name] of names.entries()) {
		await page.keyboard.press('Tab')
		await expect(page.locator(':focus')).toHaveAccessibleName(name)
		await expect(page.locator(':focus')).toHaveRole(/** @type {'tab'} */ (roles[i]))
		const outline = await page.locator(':focus').evaluate((el) => getComputedStyle(el).outlineStyle)
		expect(outline, `${name} shows the focus`).not.toBe('none')
	}
	await expect(page.locator('.stage')).toHaveAttribute('aria-hidden', 'true')

	// A step opens its own picture and stops the show there.
	await page.getByRole('button', { name: 'Add to Home Screen' }).focus()
	await page.keyboard.press('Enter')
	await expect(page.locator('.stage')).toHaveAttribute('data-phase', '3')
	const play = page.getByRole('button', { name: 'Play the pictures' })
	await expect(play).toBeVisible()
	await play.focus()
	await page.keyboard.press('Space')
	await expect(page.locator('.stage')).toHaveAttribute('data-phase', '4')
	await context.close()
})

test('reduced motion shows still pictures that change only on request', async ({ browser }) => {
	const context = await visitorContext(browser, VISITORS.android, {
		viewport: { width: 393, height: 852 },
		reducedMotion: 'reduce'
	})
	const page = await context.newPage()
	await stubExternal(page)
	await page.goto(`${BASE}/from/youtube.com`)
	const stage = page.locator('.stage')
	await expect(stage).toHaveAttribute('data-phase', '0')
	await expect(page.locator('.play-button')).toHaveCount(0)
	await page.waitForTimeout(3500)
	await expect(stage).toHaveAttribute('data-phase', '0')
	const moving = () => stage.evaluate((el) => el.getAnimations({ subtree: true }).length)
	expect(await moving()).toBe(0)
	await page.locator('.step').nth(2).click()
	await expect(stage).toHaveAttribute('data-phase', '2')
	expect(await moving()).toBe(0)
	await context.close()
})

test('reduced motion can be turned on and off while the page is open', async ({ browser }) => {
	const context = await visitorContext(browser, VISITORS.iphone, { viewport: { width: 393, height: 852 } })
	const page = await context.newPage()
	await stubExternal(page)
	await page.goto(`${BASE}/from/youtube.com`)
	const stage = page.locator('.stage')
	await expect(stage).toHaveAttribute('data-phase', '1', { timeout: 10000 })

	await page.emulateMedia({ reducedMotion: 'reduce' })
	await expect(page.locator('.play-button')).toHaveCount(0)
	const phase = await stage.getAttribute('data-phase')
	const step = await page.locator('.step[aria-current]').textContent()
	await page.waitForTimeout(3500)
	await expect(stage).toHaveAttribute('data-phase', String(phase))
	await expect(page.locator('.step[aria-current]')).toHaveText(String(step))
	expect(await stage.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)

	await page.emulateMedia({ reducedMotion: 'no-preference' })
	await expect(page.getByRole('button', { name: 'Pause the pictures' })).toBeVisible()
	await expect(stage).toHaveAttribute('data-phase', '1', { timeout: 10000 })
	await context.close()
})

test('the drawing follows the dark colors of the phone', async ({ browser }) => {
	for (const visitor of ALL_VISITORS.filter(({ tab }) => tab !== 'Computer')) {
		/** @type {string[]} */
		const looks = []
		for (const colorScheme of /** @type {const} */ (['light', 'dark'])) {
			const context = await visitorContext(browser, visitor, {
				viewport: { width: 700, height: 700 },
				colorScheme,
				reducedMotion: 'reduce'
			})
			const page = await context.newPage()
			await stubExternal(page)
			await page.goto(`${BASE}/from/youtube.com/embed`)
			const label = page.locator('.stage [data-target="confirm"]')
			await expect(label).toBeAttached()
			looks.push((await page.locator('.stage').screenshot()).toString('base64'))
			expect(await page.locator('.guide').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(15, 23, 42)')
			await context.close()
		}
		expect(looks[0] === looks[1], visitor.key).toBe(false)
	}
})

test('the website icon is used when it exists', async ({ page }) => {
	await stubExternal(page)
	await page.route('https://www.google.com/s2/favicons**', (route) =>
		route.fulfill({ contentType: 'image/svg+xml', body: APP_ICON })
	)
	await page.goto(`${BASE}/from/squoosh.app/embed`)
	await expect(page.locator('.stage')).toBeAttached()
	await expect(page.locator('.head img')).toHaveAttribute(
		'src',
		'https://www.google.com/s2/favicons?domain=squoosh.app&sz=128'
	)
})

test.describe('on another website', () => {
	/** @type {import('node:child_process').ChildProcess | undefined} */
	let server
	let origin = ''

	// The production server, because it decides who may load the scripts.
	test.beforeAll(async () => {
		const { spawn } = await import('node:child_process')
		const port = Number(new URL(BASE).port) + 1000 + test.info().parallelIndex
		origin = `http://127.0.0.1:${port}`
		server = spawn('node', ['server.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) } })
		await new Promise((resolve, reject) => {
			server?.once('exit', () => reject(new Error('The server stopped')))
			server?.stdout?.once('data', resolve)
		})
	})
	test.afterAll(() => {
		server?.kill()
	})

	for (const visitor of [VISITORS.iphone, VISITORS.android]) {
		test(`${visitor.key}: the embed works in a sandboxed iframe`, async ({ browser }) => {
			const context = await visitorContext(browser, visitor, {
				viewport: { width: 393, height: 852 },
				isMobile: true,
				hasTouch: true
			})
			/** @type {string[]} */
			const errors = []
			context.on('weberror', (error) => errors.push(error.error().message))
			const page = await openBlog(
				context,
				`<meta name="viewport" content="width=device-width"><h1>Blog</h1><iframe src="${origin}/from/squoosh.app/embed" title="How to install" width="100%" height="560" style="border:0" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"></iframe>`
			)
			await context.route('https://www.installpwa.com/**', (route) => route.fulfill({ body: 'embed page' }))
			const embed = page.frameLocator('iframe')
			const stage = embed.locator('.stage')

			await expect(stage).toHaveAttribute('data-phase', '1', { timeout: 10000 })
			await expect(stage).toHaveAttribute('data-phase', '2', { timeout: 10000 })
			await embed.locator('.step').nth(1).tap()
			await expect(embed.locator('.step').nth(1)).toHaveAttribute('aria-current', 'step')
			await expect(stage).toHaveAttribute('data-phase', '1')

			const overflow = await embed.locator('html').evaluate((el) => ({
				x: el.scrollWidth - el.clientWidth,
				y: el.scrollHeight - el.clientHeight,
				bar: window.innerWidth - el.clientWidth
			}))
			expect(overflow).toEqual({ x: 0, y: 0, bar: 0 })

			const popup = context.waitForEvent('page')
			await embed.getByRole('link', { name: 'Add this to your site' }).tap()
			await expect(await popup).toHaveURL('https://www.installpwa.com/embed?ref=embed')
			// Text shows in a fallback font when the font is blocked, so ask for it by name.
			const inter = await embed
				.locator('html')
				.evaluate(async () => (await document.fonts.load('16px "Inter var"')).map((font) => font.status))
			expect(inter).toEqual(['loaded'])
			expect(errors).toEqual([])
			await context.close()
		})
	}
})

test('Computer and Android interactive visual fallback guides toggle cleanly with real targets', async ({
	browser
}) => {
	// Computer fallback: Chrome menu -> Cast, save, and share -> Install page as app -> Install
	const deskCtx = await visitorContext(browser, VISITORS.desktop, { viewport: { width: 1024, height: 680 } })
	const deskPage = await deskCtx.newPage()
	await stubExternal(deskPage)
	await deskPage.goto(`${BASE}/from/youtube.com`)
	await expect(deskPage.locator('.step')).toHaveCount(2)
	await deskPage.getByRole('button', { name: 'No install icon? Show menu steps' }).click()
	await expect(deskPage.locator('.step')).toHaveCount(4)
	await expect(deskPage.locator('.steps-pane')).toContainText('Install page as app')
	await deskPage.locator('.step').nth(2).click()
	await expect(deskPage.locator('.stage')).toHaveAttribute('data-phase', '2')
	await expect(deskPage.locator('[data-target="install-app"]')).toBeVisible()
	await deskPage.getByRole('button', { name: 'Back to address bar icon' }).click()
	await expect(deskPage.locator('.step')).toHaveCount(2)
	await deskCtx.close()

	// Android fallback: Install greyed out -> Create shortcut -> Add
	const andCtx = await visitorContext(browser, VISITORS.android, {
		viewport: { width: 393, height: 852 },
		isMobile: true,
		hasTouch: true
	})
	const andPage = await andCtx.newPage()
	await stubExternal(andPage)
	await andPage.goto(`${BASE}/from/youtube.com`)
	await andPage.getByRole('button', { name: 'Install greyed out? Show Create shortcut' }).click()
	await expect(andPage.locator('.steps-pane')).toContainText('Create shortcut')
	await andPage.locator('.step').nth(3).click()
	await expect(andPage.locator('.stage')).toHaveAttribute('data-phase', '3')
	await expect(andPage.locator('[data-target="shortcut-confirm"]')).toBeVisible()
	await andPage.getByRole('button', { name: 'Back to Install steps' }).click()
	await expect(andPage.locator('.steps-pane')).toContainText('Install again')
	await andCtx.close()
})

test('embed presets center the credit at Minimal/Compact and show the visual preview at Standard on phones', async ({
	browser
}) => {
	const context = await visitorContext(browser, VISITORS.iphone, {
		viewport: { width: 393, height: 360 },
		isMobile: true,
		hasTouch: true
	})
	const page = await context.newPage()
	await stubExternal(page)

	// Standard 360px on phone: visual preview visible and credit centered
	await page.goto(`${BASE}/from/youtube.com/embed`)
	const stdBox = await page.locator('.stage').boundingBox()
	expect(stdBox && stdBox.height).toBeGreaterThanOrEqual(100)

	for (const height of [360, 240, 180]) {
		await page.setViewportSize({ width: 393, height })
		const credit = await page.locator('.credit a').boundingBox()
		expect(credit, `height ${height}: credit visible`).not.toBeNull()
		const centerDiff = Math.abs((credit?.x ?? 0) + (credit?.width ?? 0) / 2 - 393 / 2)
		expect(centerDiff, `height ${height}: credit centered`).toBeLessThan(8)
	}
	await context.close()
})
