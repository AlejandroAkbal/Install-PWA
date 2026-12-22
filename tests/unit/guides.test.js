import assert from 'node:assert/strict'
import test from 'node:test'
import {
	buildGuidesHubStructuredData,
	buildGuideStructuredData,
	getGuideBySlug,
	getRelatedGuides,
	GUIDES,
	GUIDES_LAST_VERIFIED,
	GUIDES_LAST_VERIFIED_ISO,
	matchGuideForDevice,
	parseInlineFormatting
} from '../../src/lib/data/guides.js'
import { detectDevice } from '../../src/lib/device.js'
import { SITE_ORIGIN } from '../../src/lib/domain.js'
import { load as loadGuide } from '../../src/routes/(app)/guides/[slug]/+page.server.js'

const EXPECTED_SLUGS = [
	'ios-safari',
	'android-chrome',
	'samsung-internet',
	'macos-safari',
	'windows-mac-chrome-edge',
	'in-app-browsers'
]

test('GUIDES data covers all six required topics with complete content and https official sources', () => {
	assert.deepEqual(
		GUIDES.map((g) => g.slug),
		EXPECTED_SLUGS
	)

	for (const guide of GUIDES) {
		assert.ok(guide.title.length > 20, `title missing for ${guide.slug}`)
		assert.ok(guide.metaDescription.length > 50, `metaDescription missing for ${guide.slug}`)
		assert.ok(guide.directAnswer.length > 80, `directAnswer missing for ${guide.slug}`)
		assert.ok(guide.covers.length > 10, `covers missing for ${guide.slug}`)
		assert.ok(guide.stepGroups.length >= 1, `stepGroups missing for ${guide.slug}`)
		for (const group of guide.stepGroups) {
			assert.ok(group.steps.length >= 3, `steps too short for ${guide.slug}/${group.label}`)
		}
		assert.ok(guide.verifyPoints.length >= 2, `verifyPoints missing for ${guide.slug}`)
		assert.ok(guide.removeGroups.length >= 1, `removeGroups missing for ${guide.slug}`)
		assert.ok(guide.problems.length >= 3, `problems missing for ${guide.slug}`)
		assert.ok(guide.sources.length >= 2, `sources missing for ${guide.slug}`)
		for (const source of guide.sources) {
			assert.match(source.url, /^https:\/\//)
			assert.ok(source.title.length > 5)
		}
	}
})

test('getGuideBySlug and getRelatedGuides resolve slugs cleanly', () => {
	const ios = getGuideBySlug('ios-safari')
	assert.ok(ios)
	assert.equal(ios.slug, 'ios-safari')
	assert.equal(getGuideBySlug('unknown-device'), undefined)

	const related = getRelatedGuides('ios-safari')
	assert.equal(related.length, 5)
	assert.equal(
		related.some((g) => g.slug === 'ios-safari'),
		false
	)
})

test('matchGuideForDevice maps every supported device and returns null for unknown/SSR', () => {
	assert.equal(matchGuideForDevice(detectDevice()), null)

	const cases = [
		[
			'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
			0,
			'ios-safari'
		],
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
			5,
			'ios-safari'
		],
		[
			'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
			5,
			'android-chrome'
		],
		[
			'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
			5,
			'samsung-internet'
		],
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
			0,
			'macos-safari'
		],
		[
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
			0,
			'windows-mac-chrome-edge'
		],
		[
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
			0,
			'windows-mac-chrome-edge'
		],
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
			0,
			'windows-mac-chrome-edge'
		],
		[
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0',
			5,
			'in-app-browsers'
		],
		[
			'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36',
			5,
			'in-app-browsers'
		]
	]

	for (const [userAgent, maxTouchPoints, expectedSlug] of cases) {
		const device = detectDevice({ userAgent: String(userAgent), maxTouchPoints: Number(maxTouchPoints) })
		const matched = matchGuideForDevice(device)
		assert.ok(matched, `expected match for ${expectedSlug}`)
		assert.equal(matched.guide.slug, expectedSlug)
		assert.ok(matched.label.length > 3)
	}
})

test('parseInlineFormatting splits bold and inline code without HTML', () => {
	assert.deepEqual(parseInlineFormatting('Open **Chrome** and visit `chrome://apps`.'), [
		{ kind: 'text', value: 'Open ' },
		{ kind: 'strong', value: 'Chrome' },
		{ kind: 'text', value: ' and visit ' },
		{ kind: 'code', value: 'chrome://apps' },
		{ kind: 'text', value: '.' }
	])
	assert.deepEqual(parseInlineFormatting('Plain text only.'), [{ kind: 'text', value: 'Plain text only.' }])
})

test('structured data emits only Google-documented BreadcrumbList and Article types', () => {
	const hubRaw = buildGuidesHubStructuredData()
	assert.equal(hubRaw.includes('<'), false)
	const hubJson = JSON.parse(hubRaw)
	assert.equal(hubJson['@type'], 'BreadcrumbList')
	assert.equal(hubJson.itemListElement.length, 2)
	assert.equal(hubRaw.includes('HowTo'), false)
	assert.equal(hubRaw.includes('FAQPage'), false)

	const guide = GUIDES[0]
	const imageUrl = 'https://screenshot.akbal.dev/v1/capture?url=https://www.installpwa.com/guides/ios-safari'
	const guideRaw = buildGuideStructuredData(guide, imageUrl)
	assert.equal(guideRaw.includes('<'), false)
	const guideJson = JSON.parse(guideRaw)
	assert.equal(Array.isArray(guideJson), true)
	assert.equal(guideJson[0]['@type'], 'Article')
	assert.equal(guideJson[0].headline, guide.title)
	assert.equal(guideJson[0].dateModified, GUIDES_LAST_VERIFIED_ISO)
	assert.equal(guideJson[0].mainEntityOfPage, `${SITE_ORIGIN}/guides/${guide.slug}`)
	assert.equal(guideJson[1]['@type'], 'BreadcrumbList')
	assert.equal(guideJson[1].itemListElement.length, 3)
	assert.equal(guideRaw.includes('HowTo'), false)
	assert.equal(guideRaw.includes('FAQPage'), false)
	assert.match(GUIDES_LAST_VERIFIED, /^\d{4}-\d{2}-\d{2}$/)
})

test('/guides/[slug] server load handles cacheable renders, 404s, valid ?site redirects, and invalid ?site errors', () => {
	/** @type {Record<string, string>} */
	let headers = {}
	const setHeaders = (/** @type {Record<string, string>} */ next) => {
		headers = { ...headers, ...next }
	}

	const ok = /** @type {any} */ (
		loadGuide(
			/** @type {any} */ ({
				params: { slug: 'ios-safari' },
				url: new URL('https://www.installpwa.com/guides/ios-safari'),
				setHeaders
			})
		)
	)
	assert.equal(ok.guide.slug, 'ios-safari')
	assert.equal(ok.noindex, false)
	assert.equal(ok.siteError, null)
	assert.match(headers['cache-control'], /public, max-age=3600/)

	headers = {}
	assert.throws(
		() =>
			loadGuide(
				/** @type {any} */ ({
					params: { slug: 'nonexistent' },
					url: new URL('https://www.installpwa.com/guides/nonexistent'),
					setHeaders
				})
			),
		(/** @type {any} */ err) => err?.status === 404
	)
	assert.equal(headers['cache-control'], 'no-store')

	headers = {}
	assert.throws(
		() =>
			loadGuide(
				/** @type {any} */ ({
					params: { slug: 'ios-safari' },
					url: new URL('https://www.installpwa.com/guides/ios-safari?site=https://YouTube.com/watch?v=1'),
					setHeaders
				})
			),
		(/** @type {any} */ err) => err?.status === 303 && err?.location === '/from/youtube.com'
	)
	assert.equal(headers['cache-control'], 'no-store')

	headers = {}
	const invalid = /** @type {any} */ (
		loadGuide(
			/** @type {any} */ ({
				params: { slug: 'ios-safari' },
				url: new URL('https://www.installpwa.com/guides/ios-safari?site=127.0.0.1'),
				setHeaders
			})
		)
	)
	assert.equal(invalid.noindex, true)
	assert.ok(invalid.siteError)
	assert.equal(invalid.siteInput, '127.0.0.1')
	assert.equal(headers['cache-control'], 'no-store')
	assert.equal(headers['x-robots-tag'], 'noindex')
})
