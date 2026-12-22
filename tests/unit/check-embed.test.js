import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildCheckReport, sanitizeDisplayUrl, sanitizeText } from '../../src/lib/check-report.js'
import { buildEmbedSnippets, EMBED_PRESETS, escapeHtml, escapeMarkdown } from '../../src/lib/embed.js'
import { createRateLimiter, inspectWithRateLimit } from '../../src/lib/server/inspect-limit.js'
import { _createCheckLoad } from '../../src/routes/(app)/check/+page.server.js'
import { _createInspectGetHandler } from '../../src/routes/api/inspect/+server.js'

/** @param {string} query @param {{ ip?: string }} [opts] */
function makeCheckEvent(query, opts = {}) {
	/** @type {Record<string, string>} */
	const headers = {}
	return {
		event: /** @type {any} */ ({
			url: new URL(`http://localhost/check${query}`),
			setHeaders: (/** @type {Record<string, string>} */ h) => {
				for (const [key, value] of Object.entries(h)) {
					const lower = key.toLowerCase()
					if (Object.hasOwn(headers, lower)) throw new Error(`"${lower}" header is already set`)
					headers[lower] = value
				}
			},
			getClientAddress: () => opts.ip || '198.51.100.10'
		}),
		headers
	}
}

/** @param {string} query @param {{ ip?: string }} [opts] */
function makeApiEvent(query, opts = {}) {
	const url = new URL(`http://localhost/api/inspect${query}`)
	return /** @type {any} */ ({
		url,
		request: new Request(url),
		getClientAddress: () => opts.ip || '198.51.100.10'
	})
}

describe('shared rate limit between /api/inspect and /check', () => {
	test('exhausting tokens on /api/inspect blocks /check for the same client, while cache hits still pass', async () => {
		/** @type {Map<string, any>} */
		const cache = new Map()
		const rateLimiter = createRateLimiter({ maxRequests: 2, windowMs: 60000 })
		const inspect = async (/** @type {string} */ domain) => {
			const record = {
				status: 'ok',
				domain,
				reason: null,
				pageUrl: `https://${domain}/`,
				manifestUrl: `https://${domain}/manifest.json`,
				manifest: {
					id: `https://${domain}/`,
					explicitId: true,
					name: `App ${domain}`,
					shortName: 'App',
					displayName: `App ${domain}`,
					description: null,
					startUrl: `https://${domain}/`,
					scope: `https://${domain}/`,
					display: 'standalone',
					displayOverride: [],
					preferRelatedApplications: false,
					themeColor: null,
					backgroundColor: null,
					bestIcon: null,
					icons: [{ src: `https://${domain}/192.png`, sizes: '192x192', type: 'image/png', purpose: ['any'] }],
					screenshots: []
				},
				meta: { title: domain, description: null, themeColor: null, appleTouchIcon: null },
				checks: {
					https: true,
					hasManifest: true,
					hasName: true,
					hasValidStartUrl: true,
					hasExplicitId: true,
					hasInstallableDisplay: true,
					hasInstallableIcon: true,
					hasMaskableIcon: false,
					hasAppleTouchIcon: false,
					hasNarrowScreenshot: false,
					hasWideScreenshot: false,
					hasRichInstallScreenshots: false,
					installable: true
				},
				recommendations: { hasIcon192: true, hasIcon512: false }
			}
			cache.set(domain, record)
			return record
		}
		const getCached = (/** @type {string} */ domain) => cache.get(domain) || null

		const apiGet = _createInspectGetHandler({ inspect, getCached, rateLimiter })
		const checkLoad = _createCheckLoad({ inspect, getCached, rateLimiter })

		// Consume 1 token via /api/inspect and 1 token via /check.
		assert.equal((await apiGet(makeApiEvent('?domain=first.example', { ip: '203.0.113.5' }))).status, 200)

		const secondReq = makeCheckEvent('?url=https://second.example/path', { ip: '203.0.113.5' })
		const secondData = await checkLoad(secondReq.event)
		assert.ok(secondData)
		assert.equal(secondData.state, 'result')
		assert.equal(secondData.domain, 'second.example')
		assert.equal(secondReq.headers['cache-control'], 'no-store')
		assert.equal(secondReq.headers['x-robots-tag'], 'noindex')

		// Third uncached domain on /check is now rate-limited by the shared bucket.
		const blockedReq = makeCheckEvent('?url=third.example', { ip: '203.0.113.5' })
		const blockedData = await checkLoad(blockedReq.event)
		assert.ok(blockedData)
		assert.equal(blockedData.state, 'rate_limited')
		assert.ok(blockedData.retryAfterSeconds >= 1)
		assert.equal(blockedReq.headers['cache-control'], 'no-store')
		assert.equal(blockedReq.headers['x-robots-tag'], 'noindex')
		assert.ok(Number(blockedReq.headers['retry-after']) >= 1)

		// Cached domain still succeeds without consuming tokens.
		const cachedReq = makeCheckEvent('?url=first.example', { ip: '203.0.113.5' })
		const cachedData = await checkLoad(cachedReq.event)
		assert.ok(cachedData)
		assert.equal(cachedData.state, 'result')
		assert.equal(cachedData.report?.outcome, 'installable')

		// Different client IP is unaffected.
		const otherOutcome = await inspectWithRateLimit({
			domain: 'fourth.example',
			getClientAddress: () => '203.0.113.9',
			inspect,
			getCached,
			rateLimiter
		})
		assert.equal(otherOutcome.kind, 'ok')
	})

	test('/check loader sets public cache on empty page and no-store + noindex on invalid inputs', async () => {
		let inspectCalled = false
		const checkLoad = _createCheckLoad({
			inspect: async () => {
				inspectCalled = true
				return {}
			}
		})

		const empty = makeCheckEvent('')
		const emptyData = await checkLoad(empty.event)
		assert.ok(emptyData)
		assert.equal(emptyData.state, 'empty')
		assert.equal(emptyData.noindex, false)
		assert.equal(emptyData.canonicalUrl, 'https://www.installpwa.com/check')
		assert.match(empty.headers['cache-control'], /public, max-age=3600/)

		for (const bad of ['?url=', '?url=127.0.0.1', '?url=localhost', '?url=%3Cscript%3Ealert(1)%3C/script%3E']) {
			const req = makeCheckEvent(bad)
			const data = await checkLoad(req.event)
			assert.ok(data)
			assert.equal(data.state, 'error', `Expected error state for ${bad}`)
			assert.equal(data.noindex, true)
			assert.equal(data.canonicalUrl, 'https://www.installpwa.com/check')
			assert.equal(req.headers['cache-control'], 'no-store')
			assert.equal(req.headers['x-robots-tag'], 'noindex')
		}
		assert.equal(inspectCalled, false)
	})
})

describe('buildCheckReport & untrusted text sanitization', () => {
	test('classifies installable, not_installable, and could_not_check accurately without conflating them', () => {
		const installable = buildCheckReport({
			status: 'ok',
			domain: 'good.example',
			pageUrl: 'https://good.example/',
			manifestUrl: 'https://good.example/manifest.json',
			manifest: {
				id: 'https://good.example/',
				explicitId: true,
				name: 'Good App',
				shortName: 'Good',
				displayName: 'Good',
				description: 'A great app',
				display: 'standalone',
				preferRelatedApplications: false,
				icons: [{ src: 'https://good.example/192.png', sizes: '192x192', type: 'image/png', purpose: ['any'] }],
				screenshots: []
			},
			meta: { title: 'Good', description: null, themeColor: null, appleTouchIcon: 'https://good.example/a.png' },
			checks: {
				https: true,
				hasManifest: true,
				hasName: true,
				hasValidStartUrl: true,
				hasExplicitId: true,
				hasInstallableDisplay: true,
				hasInstallableIcon: true,
				hasMaskableIcon: true,
				hasAppleTouchIcon: true,
				hasNarrowScreenshot: false,
				hasWideScreenshot: false,
				hasRichInstallScreenshots: false,
				installable: true
			},
			recommendations: { hasIcon192: true, hasIcon512: true }
		})
		assert.equal(installable.outcome, 'installable')
		assert.equal(installable.failedRequiredCount, 0)
		assert.equal(installable.requiredChecks.length, 6)
		assert.equal(installable.recommendations.length, 5)

		const noManifest = buildCheckReport({
			status: 'fallback',
			domain: 'example.com',
			reason: 'no_manifest',
			pageUrl: 'https://example.com/',
			manifestUrl: null,
			manifest: null,
			meta: { title: 'Example Domain', description: null, themeColor: null, appleTouchIcon: null }
		})
		assert.equal(noManifest.outcome, 'not_installable')
		assert.equal(noManifest.requiredChecks.find((c) => c.id === 'https')?.status, 'pass')
		assert.equal(noManifest.requiredChecks.find((c) => c.id === 'manifest')?.status, 'fail')
		assert.equal(noManifest.requiredChecks.find((c) => c.id === 'icon')?.status, 'skipped')

		const invalidManifest = buildCheckReport({
			status: 'fallback',
			domain: 'broken.example',
			reason: 'invalid_manifest',
			pageUrl: 'https://broken.example/',
			manifestUrl: 'https://broken.example/manifest.json',
			manifest: null,
			meta: { title: 'Broken', description: null, themeColor: null, appleTouchIcon: null }
		})
		assert.equal(invalidManifest.outcome, 'not_installable')

		for (const reason of [
			'http_error',
			'manifest_http_error',
			'timeout',
			'dns_error',
			'blocked',
			'response_too_large',
			'too_many_redirects',
			'rate_limited',
			'busy',
			'upstream_error'
		]) {
			const res = buildCheckReport({ status: 'fallback', domain: 'blocked.example', reason, meta: {} })
			assert.equal(res.outcome, 'could_not_check', `Expected could_not_check for ${reason}`)
			assert.equal(res.requiredChecks.length, 0)
		}
	})

	test('sanitizes control characters, bidi overrides, long strings, and unsafe URLs', () => {
		assert.equal(sanitizeText('Hello\u0000\u202EWorld\n\t  Test', 50), 'Hello World Test')
		const truncated = sanitizeText('a'.repeat(500), 80)
		assert.ok(truncated && truncated.length <= 80 && truncated.endsWith('…'))

		assert.equal(sanitizeDisplayUrl('javascript:alert(1)'), null)
		assert.equal(sanitizeDisplayUrl('data:text/html,<script>alert(1)</script>'), null)
		const safeUrl = sanitizeDisplayUrl('https://example.com/manifest.json')
		assert.equal(safeUrl?.href, 'https://example.com/manifest.json')
	})
})

describe('buildEmbedSnippets & snippet escaping', () => {
	test('generates safe iframe, HTML badge, Markdown badge, and QR SVG for every preset', () => {
		for (const preset of EMBED_PRESETS) {
			assert.ok(preset.height >= 180)
			const snippets = buildEmbedSnippets('youtube.com', preset.id)
			assert.ok(snippets)
			assert.equal(snippets.preset.height, preset.height)
			assert.ok(snippets.iframeHtml.includes('loading="lazy"'))
			assert.ok(snippets.iframeHtml.includes(`height="${preset.height}"`))
			assert.ok(snippets.iframeHtml.includes('width="100%"'))
			assert.ok(snippets.iframeHtml.includes('title="How to install youtube.com as an app"'))
			assert.ok(snippets.iframeHtml.includes('src="https://www.installpwa.com/from/youtube.com/embed"'))
			assert.ok(snippets.badgeHtml.includes('href="https://www.installpwa.com/from/youtube.com"'))
			assert.ok(snippets.badgeHtml.includes('<svg '))
			assert.equal(
				snippets.badgeMarkdown,
				'[![Install youtube.com as an app](https://www.installpwa.com/badge.svg)](https://www.installpwa.com/from/youtube.com)'
			)
			assert.ok(snippets.qrSvg.startsWith('<svg '))
			assert.ok(snippets.qrDataUri.startsWith('data:image/svg+xml;charset=utf-8,'))
		}
	})

	test('rejects hostile domains and escapes special characters cleanly', () => {
		const hostile = [
			'"><script>alert(1)</script>',
			'example.com" onload="alert(1)',
			'example.com](javascript:alert(1))',
			'127.0.0.1',
			'localhost',
			'internal.local',
			`${'a'.repeat(64)}.com`,
			''
		]
		for (const input of hostile) {
			assert.equal(buildEmbedSnippets(input), null, `Expected null for hostile input: ${input}`)
		}

		// Non-English punycode domain is accepted safely.
		const idn = buildEmbedSnippets('xn--mnchen-3ya.de')
		assert.ok(idn)
		assert.equal(idn.domain, 'xn--mnchen-3ya.de')

		// Defense-in-depth escaping helpers neutralize markup/markdown breakouts.
		assert.equal(escapeHtml('"<script>&\''), '&quot;&lt;script&gt;&amp;&#39;')
		assert.equal(escapeMarkdown('[x](y)`*_<>'), '\\[x\\]\\(y\\)\\`\\*\\_\\<\\>')
	})
})
