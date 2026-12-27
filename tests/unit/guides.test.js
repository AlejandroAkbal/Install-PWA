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
import { load as loadGuidesHub } from '../../src/routes/(app)/guides/+page.server.js'
import { load as loadGuide } from '../../src/routes/(app)/guides/[slug]/+page.server.js'
import { prerender as homePrerender } from '../../src/routes/(app)/+page.js'

const EXPECTED_SLUGS = [
	'ios-safari',
	'android-chrome',
	'samsung-browser',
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

test('the iPhone guide says where to look when the short Share list lacks Add to Home Screen', () => {
	const steps = getGuideBySlug('ios-safari')?.stepGroups.find(({ label }) => label.includes('iPhone'))?.steps ?? []
	const share = steps.findIndex((step) => step.includes('then tap **Share**'))
	assert.match(steps[share + 1], /not in the list, tap \*\*View More\*\*/)
	assert.match(steps[share + 2], /tap \*\*Add to Home Screen\*\*/)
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
			'samsung-browser'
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
		(/** @type {any} */ err) => err?.status === 303 && err?.location === '/from/youtube.com#'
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

test('homepage stays prerendered and /guides handles no-JS homepage form submits safely', () => {
	assert.equal(homePrerender, true)

	/** @type {Record<string, string>} */
	let headers = {}
	const setHeaders = (/** @type {Record<string, string>} */ next) => {
		headers = { ...headers, ...next }
	}

	const bare = /** @type {any} */ (
		loadGuidesHub(/** @type {any} */ ({ url: new URL('https://www.installpwa.com/guides'), setHeaders }))
	)
	assert.equal(bare.noindex, false)
	assert.equal(bare.formError, '')
	assert.match(headers['cache-control'], /public, max-age=3600/)

	headers = {}
	assert.throws(
		() =>
			loadGuidesHub(
				/** @type {any} */ ({
					url: new URL('https://www.installpwa.com/guides?website-url=youtube.com'),
					setHeaders
				})
			),
		(/** @type {any} */ err) => err?.status === 303 && err?.location === '/from/youtube.com#'
	)
	assert.equal(headers['cache-control'], 'no-store')
	assert.equal(headers['x-robots-tag'], 'noindex')

	headers = {}
	const bad = /** @type {any} */ (
		loadGuidesHub(
			/** @type {any} */ ({
				url: new URL('https://www.installpwa.com/guides?website-url=127.0.0.1'),
				setHeaders
			})
		)
	)
	assert.equal(bad.noindex, true)
	assert.ok(bad.formError)
	assert.equal(bad.urlInput, '127.0.0.1')
	assert.equal(headers['cache-control'], 'no-store')
	assert.equal(headers['x-robots-tag'], 'noindex')
})

test('old Samsung Internet name appears only in the single "formerly" mention near the top', () => {
	const hub = /** @type {any} */ (loadGuidesHub(/** @type {any} */ ({ setHeaders: () => {} })))
	const samsungGuide = getGuideBySlug('samsung-browser')
	assert.ok(samsungGuide)

	const formerlyPattern = /\(formerly(?:\s+known as)?\s+Samsung Internet\)/g
	const oldNamePattern = /samsung\s+internet/gi

	// Confirm the single allowed "formerly" mention is in the Samsung Browser quick answer near the top
	const directMatches = samsungGuide.directAnswer.match(formerlyPattern) ?? []
	assert.equal(directMatches.length, 1, 'Expected exactly one "(formerly Samsung Internet)" mention in directAnswer')

	// Collect all visible text fields across the hub metadata, device labels, and all guides
	const fields = [
		['hub.title', hub.title],
		['hub.description', hub.description],
		[
			'devicePointer.samsung',
			matchGuideForDevice(
				detectDevice({
					userAgent:
						'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
					maxTouchPoints: 5
				})
			)?.label ?? ''
		]
	]

	for (const guide of GUIDES) {
		fields.push(
			[`${guide.slug}.slug`, guide.slug],
			[`${guide.slug}.shortTitle`, guide.shortTitle],
			[`${guide.slug}.cardTitle`, guide.cardTitle],
			[`${guide.slug}.title`, guide.title],
			[`${guide.slug}.metaDescription`, guide.metaDescription],
			[`${guide.slug}.cardSummary`, guide.cardSummary],
			[`${guide.slug}.covers`, guide.covers],
			[`${guide.slug}.quickAction`, guide.quickAction],
			[`${guide.slug}.directAnswer`, guide.directAnswer.replace(formerlyPattern, '')],
			[`${guide.slug}.removeNote`, guide.removeNote ?? '']
		)
		for (const group of [...guide.stepGroups, ...guide.removeGroups]) {
			fields.push([`${guide.slug}.group.label`, group.label])
			for (const step of group.steps) fields.push([`${guide.slug}.group.step`, step])
		}
		for (const point of guide.verifyPoints) fields.push([`${guide.slug}.verifyPoint`, point])
		for (const problem of guide.problems) {
			fields.push([`${guide.slug}.problem.title`, problem.title], [`${guide.slug}.problem.answer`, problem.answer])
		}
		for (const source of guide.sources) {
			fields.push([`${guide.slug}.source.title`, source.title], [`${guide.slug}.source.note`, source.note])
		}
	}

	for (const [label, text] of fields) {
		assert.equal(
			oldNamePattern.test(text),
			false,
			`Unexpected "Samsung Internet" outside the single "formerly" mention in ${label}: ${text}`
		)
		oldNamePattern.lastIndex = 0
	}
})

test('Windows & Mac guide gives accurate Firefox Windows 143+/150+ steps, exact button names, and macOS/Linux status', () => {
	const desktop = getGuideBySlug('windows-mac-chrome-edge')
	assert.ok(desktop)

	assert.match(desktop.title, /Firefox.*Windows/i)
	assert.ok(desktop.title.length <= 65, `Title too long for search results (${desktop.title.length}): ${desktop.title}`)
	assert.match(desktop.metaDescription, /Firefox on Windows only/i)
	assert.ok(desktop.metaDescription.length <= 160, `Description too long (${desktop.metaDescription.length})`)
	assert.match(desktop.cardTitle, /Windows Firefox/i)
	assert.match(desktop.cardSummary, /Firefox on Windows only/i)
	assert.match(desktop.shortTitle, /Windows Firefox/i)
	assert.match(desktop.covers, /Firefox on Windows only/i)

	const firefoxStepGroup = desktop.stepGroups.find((g) => /firefox/i.test(g.label))
	assert.ok(firefoxStepGroup, 'Expected a Firefox step group for Windows visitors')
	const stepText = firefoxStepGroup.steps.join(' ')
	assert.match(stepText, /143/)
	assert.match(stepText, /150/)
	assert.match(stepText, /Microsoft Store/)
	assert.match(stepText, /Add tab to taskbar/)

	const firefoxRemoveGroup = desktop.removeGroups.find((g) => /firefox/i.test(g.label))
	assert.ok(firefoxRemoveGroup, 'Expected a Firefox uninstall group for Windows visitors')
	assert.match(firefoxRemoveGroup.steps.join(' '), /Remove tab from taskbar/)

	const firefoxProblem = desktop.problems.find((p) => /firefox/i.test(p.title))
	assert.ok(firefoxProblem)
	assert.doesNotMatch(firefoxProblem.answer, /desktop Firefox requires a third-party extension/i)
	assert.match(firefoxProblem.answer, /143/)
	assert.match(firefoxProblem.answer, /150/)
	assert.match(firefoxProblem.answer, /Add tab to taskbar/)
	assert.match(firefoxProblem.answer, /Remove tab from taskbar/)
	assert.match(firefoxProblem.answer, /macOS/)
	assert.match(firefoxProblem.answer, /Linux/)
	assert.match(firefoxProblem.answer, /browser\.taskbarTabs\.enabled/)

	const sourceUrls = desktop.sources.map((s) => s.url)
	assert.ok(sourceUrls.includes('https://support.mozilla.org/en-US/kb/web-apps-firefox-windows'))
	assert.ok(
		sourceUrls.includes('https://firefox-source-docs.mozilla.org/browser/components/taskbartabs/docs/index.html')
	)
	assert.ok(sourceUrls.includes('https://www.firefox.com/en-US/firefox/143.0/releasenotes/'))

	// Mac Firefox pointer uses "On Mac?" rather than "Using Chrome or Edge on Mac?"
	const macFirefox = matchGuideForDevice(
		detectDevice({
			userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0',
			maxTouchPoints: 0
		})
	)
	assert.ok(macFirefox)
	assert.equal(macFirefox.guide.slug, 'windows-mac-chrome-edge')
	assert.equal(macFirefox.label, 'On Mac?')
})
