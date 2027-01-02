import { expect } from '@playwright/test'

const APPLE = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
const CHROMIUM = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0'

/**
 * One visitor per guide variant.
 * @typedef {{ key: import('../../src/lib/data/devices.js').DeviceKey, tab: string, ua: string, maxTouchPoints: number, platform: string, browser: string, steps: string[] }} Visitor
 */
const IPHONE_STEPS = ['View More', 'Add to Home Screen', 'Add']

/** @type {Record<import('../../src/lib/data/devices.js').DeviceKey, Visitor>} */
export const VISITORS = {
	iphone: {
		key: 'iphone',
		tab: 'iPhone',
		ua: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${APPLE} Version/27.0 Mobile/15E148 Safari/604.1`,
		maxTouchPoints: 5,
		platform: 'iPhone',
		browser: 'Safari',
		steps: ['the Page Menu button Page Menu', 'Share', ...IPHONE_STEPS]
	},
	'iphone-26': {
		key: 'iphone-26',
		tab: 'iPhone',
		ua: `Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) ${APPLE} Version/26.0 Mobile/15E148 Safari/604.1`,
		maxTouchPoints: 5,
		platform: 'iPhone',
		browser: 'Safari',
		steps: ['the More button More', 'Share', ...IPHONE_STEPS]
	},
	'iphone-18': {
		key: 'iphone-18',
		tab: 'iPhone',
		ua: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${APPLE} Version/18.5 Mobile/15E148 Safari/604.1`,
		maxTouchPoints: 5,
		platform: 'iPhone',
		browser: 'Safari',
		steps: ['Share', 'Add to Home Screen', 'Add']
	},
	android: {
		key: 'android',
		tab: 'Android',
		ua: `Mozilla/5.0 (Linux; Android 14; Pixel 8) ${CHROMIUM} Mobile Safari/537.36`,
		maxTouchPoints: 5,
		platform: 'Linux armv81',
		browser: 'Chrome',
		steps: ['the three dots menu then scroll down', 'Install and create shortcut', 'Install', 'Install again']
	},
	ipad: {
		key: 'ipad',
		tab: 'iPad',
		ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/26.0 Safari/605.1.15`,
		maxTouchPoints: 5,
		platform: 'MacIntel',
		browser: 'Safari',
		steps: ['Share', 'View More', 'Add to Home Screen', 'Add']
	},
	'ipad-18': {
		key: 'ipad-18',
		tab: 'iPad',
		ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/18.5 Safari/605.1.15`,
		maxTouchPoints: 5,
		platform: 'MacIntel',
		browser: 'Safari',
		steps: ['Share', 'Add to Home Screen', 'Add']
	},
	desktop: {
		key: 'desktop',
		tab: 'Computer',
		ua: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROMIUM} Safari/537.36`,
		maxTouchPoints: 0,
		platform: 'Win32',
		browser: 'Chrome',
		steps: ['the install icon Install icon', 'Install']
	},
	'mac-safari': {
		key: 'mac-safari',
		tab: 'Computer',
		ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${APPLE} Version/18.0 Safari/605.1.15`,
		maxTouchPoints: 0,
		platform: 'MacIntel',
		browser: 'Safari',
		steps: ['Share', 'Add to Dock', 'Add']
	}
}

export const ALL_VISITORS = Object.values(VISITORS)

export const LONG_DOMAIN = 'a-very-long-domain-name-for-testing.example.com'

/**
 * Open a browser context that looks like the visitor, touch points included.
 * @param {import('@playwright/test').Browser} browser
 * @param {Pick<Visitor, 'ua'> & Partial<Visitor>} visitor
 * @param {import('@playwright/test').BrowserContextOptions} [options]
 */
export async function visitorContext(browser, visitor, options = {}) {
	const context = await browser.newContext({ userAgent: visitor.ua, ...options })
	const { maxTouchPoints, platform } = visitor
	if (maxTouchPoints !== undefined) {
		await context.addInitScript(
			(values) => {
				Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => values.maxTouchPoints })
				Object.defineProperty(navigator, 'platform', { configurable: true, get: () => values.platform })
			},
			{ maxTouchPoints, platform }
		)
	}
	return context
}

/**
 * The words alone do the job in small frames; everything else shows the picture.
 * The full page has more words, so a low window shows it only when enough height is left.
 * @param {{ width: number, height: number }} viewport
 * @param {'full' | 'embed'} mode
 * @returns {boolean | 'if-it-fits'}
 */
export function showsPicture({ width, height }, mode) {
	if (mode === 'embed') {
		if (width >= 600) return height >= 220
		return height >= 340
	}
	if (width >= 600) return height >= 260
	if (height >= 440 && height < 500) return 'if-it-fits'
	return height >= 440
}

/**
 * Check that a visitor sees the whole guide at once: every step, uncut and in order,
 * the picture when there is room for it, and the credit. On the full page the
 * copy, share and footer block starts below the first screen.
 * @param {import('@playwright/test').Page} page
 * @param {{ picture: boolean | 'if-it-fits', steps: number, mode: 'full' | 'embed', banner?: boolean, minPictureHeight?: number }} expected
 */
export async function assertGuideFits(page, { picture, steps, mode, banner = false, minPictureHeight = 100 }) {
	if (picture === true) await expect(page.locator('.stage [data-target]').first()).toBeAttached()

	const { problems, pictureHeight, stepCount } = await page.evaluate(() => {
		/** @type {string[]} */
		const problems = []
		/** @param {string} selector */
		const box = (selector) => {
			const rect = document.querySelector(selector)?.getBoundingClientRect()
			return rect && rect.width > 0 && rect.height > 0 ? rect : null
		}
		const isEmbed = Boolean(document.querySelector('.guide.is-embed'))
		const guide = box('.guide')
		const credit = box('.credit a')
		const stage = box('.stage')
		const sideBySide = window.innerWidth >= 600

		if (document.documentElement.scrollWidth > window.innerWidth) problems.push('page scrolls sideways')
		if (isEmbed && document.documentElement.scrollHeight > window.innerHeight) problems.push('embed scrolls')
		if (!guide || Math.abs(guide.bottom - window.innerHeight) > 1) {
			problems.push(`guide ends at ${guide?.bottom}, window at ${window.innerHeight}`)
		}
		if (!credit || credit.bottom > window.innerHeight + 0.5) problems.push('credit is not visible')

		const order = ['.logo-bar', '.webview-banner', '.head', '.device-tabs', '.steps-pane ol', '.credit a']
			.map((selector) => ({ selector, rect: box(selector) }))
			.filter(({ rect }) => rect !== null)
		for (let i = 1; i < order.length; i += 1) {
			const upper = order[i - 1]
			const lower = order[i]
			// In very low frames the credit sits in the free corner next to the last step.
			if (lower.selector === '.credit a' && window.innerHeight < 340) continue
			if (/** @type {DOMRect} */ (upper.rect).bottom > /** @type {DOMRect} */ (lower.rect).top + 1) {
				problems.push(`${upper.selector} covers ${lower.selector}`)
			}
		}

		const rows = Array.from(document.querySelectorAll('.step'))
		for (const [i, row] of rows.entries()) {
			const rowBox = row.getBoundingClientRect()
			if (rowBox.top < 0 || rowBox.bottom > window.innerHeight + 0.5)
				problems.push(`step ${i + 1} is outside the window`)
			const text = /** @type {HTMLElement} */ (row.querySelector('.step-text'))
			if (parseFloat(getComputedStyle(text).fontSize) < 14) problems.push(`step ${i + 1} text is too small`)
			const words = Array.from(text.children).filter((el) => el.getBoundingClientRect().width > 0)
			const end = words[words.length - 1]?.getBoundingClientRect()
			for (const word of words) {
				if (word.getBoundingClientRect().right > rowBox.right) problems.push(`step ${i + 1} text is cut`)
				if (word.tagName === 'SMALL' && word.scrollWidth > word.clientWidth + 1)
					problems.push(`step ${i + 1} hint is cut`)
			}
			if (credit && end && credit.top < end.bottom - 2 && credit.left < end.right && credit.right > end.left) {
				problems.push(`credit covers step ${i + 1}`)
			}
		}

		if (stage) {
			const stepsBox = box('.steps-pane')
			if (stepsBox && (sideBySide ? stepsBox.right > stage.left + 1 : stepsBox.bottom > stage.top + 1)) {
				problems.push('steps cover the picture')
			}
			if (credit && stage.bottom > credit.top + 1) problems.push('picture covers the credit')
		}

		const extras = document.querySelector('.guide-footer')?.getBoundingClientRect()
		if (!isEmbed && (!extras || extras.top < window.innerHeight - 1))
			problems.push('page extras are on the first screen')

		return { problems, pictureHeight: stage?.height ?? 0, stepCount: rows.length }
	})

	const viewport = page.viewportSize()
	expect(problems, `${viewport?.width}x${viewport?.height}`).toEqual([])
	expect(stepCount).toBe(steps)
	const hasPicture = picture === 'if-it-fits' ? pictureHeight > 0 : picture
	if (hasPicture) expect(pictureHeight).toBeGreaterThanOrEqual(minPictureHeight)
	else expect(pictureHeight).toBe(0)
	await expect(page.locator('.guide.is-embed')).toHaveCount(mode === 'embed' ? 1 : 0)
	if (banner) await expect(page.locator('.webview-banner')).toBeVisible()
}
