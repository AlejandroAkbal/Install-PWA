import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { describe, test } from 'node:test'
import { buildCheckReport, sanitizeDisplayUrl, sanitizeText } from '../../src/lib/check-report.js'
import { normalizeInspectTarget } from '../../src/lib/domain.js'
import { buildEmbedSnippets, EMBED_PRESETS, escapeHtml, escapeMarkdown } from '../../src/lib/embed.js'
import { createRateLimiter, inspectWithRateLimit } from '../../src/lib/server/inspect-limit.js'
import { createManifestInspector } from '../../src/lib/server/manifest.js'
import { _createCheckLoad } from '../../src/routes/(app)/check/+page.server.js'
import { load as embedLoad } from '../../src/routes/(app)/embed/+page.server.js'
import { _createInspectGetHandler } from '../../src/routes/api/inspect/+server.js'

const PUBLIC_IP = '93.184.216.34'
const TEST_SERVER_PORT = 4217
const TEST_TRAP_PORT = 4218

/** @param {string} target */
function makeOkRecord(target) {
	const domain = target.split('/')[0]
	return {
		status: 'ok',
		domain,
		reason: null,
		fetchedAt: '2026-12-22T12:34:56.000Z',
		pageUrl: `https://${target}`,
		manifestUrl: `https://${domain}/manifest.json`,
		manifest: {
			id: `https://${domain}/`,
			explicitId: true,
			name: `App ${domain}`,
			shortName: 'App',
			displayName: `App ${domain}`,
			description: 'A great app',
			startUrl: `https://${domain}/`,
			scope: `https://${domain}/`,
			display: 'standalone',
			displayOverride: [],
			preferRelatedApplications: false,
			relatedApplications: /** @type {Array<{ platform: string, url: string | null, id: string | null }>} */ ([]),
			themeColor: null,
			backgroundColor: null,
			bestIcon: null,
			icons: [{ src: `https://${domain}/192.png`, sizes: '192x192', type: 'image/png', purpose: ['any'] }],
			screenshots: []
		},
		meta: { title: domain, description: null, themeColor: null, appleTouchIcon: `https://${domain}/a.png` },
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
			prefersRelatedAndroidApp: false,
			prefersRelatedDesktopApp: false,
			installable: true
		},
		recommendations: { hasIcon192: true, hasIcon512: true }
	}
}

/** @param {string} query @param {{ ip?: string }} [opts] */
function makeCheckEvent(query, opts = {}) {
	/** @type {Record<string, string>} */
	const headers = {}
	/** @type {{ responseStatus?: number }} */
	const locals = {}
	return {
		event: /** @type {any} */ ({
			url: new URL(`http://localhost/check${query}`),
			locals,
			setHeaders: (/** @type {Record<string, string>} */ h) => {
				for (const [k, v] of Object.entries(h)) {
					const lower = k.toLowerCase()
					if (Object.hasOwn(headers, lower)) throw new Error(`"${lower}" header is already set`)
					headers[lower] = v
				}
			},
			getClientAddress: () => opts.ip || '198.51.100.10'
		}),
		headers,
		locals
	}
}

/** @param {string} query */
function makeEmbedEvent(query) {
	/** @type {Record<string, string>} */
	const headers = {}
	return {
		event: /** @type {any} */ ({
			url: new URL(`http://localhost/embed${query}`),
			setHeaders: (/** @type {Record<string, string>} */ h) => {
				for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = v
			}
		}),
		headers
	}
}

/** @param {string} query @param {{ ip?: string }} [opts] */
function makeApiEvent(query, opts = {}) {
	const url = new URL(`http://localhost/api/inspect${query}`)
	return /** @type {any} */ ({ url, request: new Request(url), getClientAddress: () => opts.ip || '198.51.100.10' })
}

describe('shared rate limit, HTTP 429 status, and tracking params on /check & /embed', () => {
	test('exhausting tokens on /api/inspect blocks /check with 429 + retry-after, while cache hits still pass', async () => {
		/** @type {Map<string, any>} */
		const cache = new Map()
		const rateLimiter = createRateLimiter({ maxRequests: 2, windowMs: 60000 })
		const inspect = async (/** @type {string} */ target) => {
			const record = makeOkRecord(target)
			cache.set(target, record)
			return record
		}
		const getCached = (/** @type {string} */ target) => cache.get(target) || null
		const apiGet = _createInspectGetHandler({ inspect, getCached, rateLimiter })
		const checkLoad = _createCheckLoad({ inspect, getCached, rateLimiter })

		assert.equal((await apiGet(makeApiEvent('?domain=first.example', { ip: '203.0.113.5' }))).status, 200)

		const secondReq = makeCheckEvent('?url=https://second.example/path', { ip: '203.0.113.5' })
		const secondData = await checkLoad(secondReq.event)
		assert.ok(secondData)
		assert.equal(secondData.state, 'result')
		assert.equal(secondData.domain, 'second.example')
		assert.equal(secondData.target, 'second.example/path')
		assert.equal(secondReq.headers['cache-control'], 'no-store')
		assert.equal(secondReq.headers['x-robots-tag'], 'noindex')

		const blockedReq = makeCheckEvent('?url=third.example', { ip: '203.0.113.5' })
		const blockedData = await checkLoad(blockedReq.event)
		assert.ok(blockedData)
		assert.equal(blockedData.state, 'rate_limited')
		assert.equal(blockedReq.locals.responseStatus, 429)
		assert.ok(Number(blockedReq.headers['retry-after']) >= 1)

		// Explicit refresh=1 stays behind the rate limit even for a cached target.
		const refreshBlocked = makeCheckEvent('?url=first.example&refresh=1', { ip: '203.0.113.5' })
		const refreshBlockedData = await checkLoad(refreshBlocked.event)
		assert.ok(refreshBlockedData)
		assert.equal(refreshBlockedData.state, 'rate_limited')
		assert.equal(refreshBlocked.locals.responseStatus, 429)

		// Normal cached lookup still succeeds without consuming tokens.
		const cachedData = await checkLoad(makeCheckEvent('?url=first.example', { ip: '203.0.113.5' }).event)
		assert.equal(cachedData?.report?.outcome, 'installable')

		// Different client IP is unaffected.
		const other = await inspectWithRateLimit({
			domain: 'fourth.example',
			getClientAddress: () => '203.0.113.9',
			inspect,
			getCached,
			rateLimiter
		})
		assert.equal(other.kind, 'ok')
	})

	test('/check and /embed ignore tracking parameters (utm_source) and stay indexable, while rejecting bad inputs', async () => {
		let inspectCalled = false
		const checkLoad = _createCheckLoad({
			inspect: async () => {
				inspectCalled = true
				return {}
			}
		})

		for (const query of ['', '?utm_source=producthunt', '?utm_source=x&fbclid=123']) {
			const req = makeCheckEvent(query)
			const data = await checkLoad(req.event)
			assert.ok(data)
			assert.equal(data.state, 'empty')
			assert.equal(data.noindex, false)
			assert.equal(data.errorMessage, null)
			assert.equal(data.canonicalUrl, 'https://www.installpwa.com/check')
			assert.match(req.headers['cache-control'], /public, max-age=3600/)
			assert.equal(req.headers['x-robots-tag'], undefined)

			const embedReq = makeEmbedEvent(query)
			const embedData = await embedLoad(embedReq.event)
			assert.ok(embedData)
			assert.equal(embedData.noindex, false)
			assert.equal(embedData.isSample, true)
			assert.equal(embedData.canonicalUrl, 'https://www.installpwa.com/embed')
			assert.match(embedReq.headers['cache-control'], /public, max-age=3600/)
			assert.equal(embedReq.headers['x-robots-tag'], undefined)
		}

		for (const bad of [
			'?url=',
			'?url=127.0.0.1',
			'?url=localhost',
			'?url=https://example.com:8080/app',
			'?url=%3Cscript%3Ealert(1)%3C/script%3E'
		]) {
			const req = makeCheckEvent(bad)
			const data = await checkLoad(req.event)
			assert.equal(data?.state, 'error')
			assert.equal(data?.noindex, true)
			assert.equal(req.headers['cache-control'], 'no-store')
			assert.equal(req.headers['x-robots-tag'], 'noindex')
		}
		assert.equal(inspectCalled, false)
	})
})

describe('re-check TTL/refresh and path inspection with SSRF redirect protection', () => {
	test('short TTL for non-installable results, Check again refresh with cooldown protection, and path + SSRF checks', async () => {
		let fixedManifest = false
		let fixableHits = 0
		let trapHits = 0

		const server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			const send = (/** @type {string} */ ct, /** @type {string} */ body) => {
				res.writeHead(200, { 'content-type': ct })
				res.end(body)
			}

			if (host === 'fixable.example' && path === '/') {
				fixableHits += 1
				return send('text/html', '<html><head><link rel="manifest" href="/manifest.json"></head></html>')
			}
			if (host === 'fixable.example' && path === '/manifest.json') {
				return send(
					'application/manifest+json',
					JSON.stringify({
						name: 'Fixable App',
						start_url: '/',
						display: fixedManifest ? 'standalone' : 'browser',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				)
			}
			if (host === 'subpath.example' && path === '/') return send('text/html', '<html><head></head></html>')
			if (host === 'subpath.example' && (path === '/app/' || path === '/app')) {
				return send('text/html', '<html><head><link rel="manifest" href="/app/manifest.json"></head></html>')
			}
			if (host === 'subpath.example' && path === '/app/manifest.json') {
				return send(
					'application/manifest+json',
					JSON.stringify({
						name: 'Subpath PWA',
						start_url: '/app/',
						display: 'standalone',
						icons: [{ src: '/app/192.png', sizes: '192x192', type: 'image/png' }]
					})
				)
			}
			if (host === 'burst.example') {
				if (path.endsWith('/manifest.json')) {
					return send(
						'application/manifest+json',
						JSON.stringify({
							name: `Burst ${path}`,
							start_url: '/',
							display: 'standalone',
							icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
				}
				return send(
					'text/html',
					`<html><head><title>${path}</title><link rel="manifest" href="/manifest.json"></head></html>`
				)
			}
			if (host === 'subpath.example' && path === '/to-private-ip') {
				res.writeHead(302, { location: 'http://127.0.0.1/secret' })
				return res.end()
			}
			if (host === 'subpath.example' && path === '/to-private-dns') {
				res.writeHead(302, { location: 'http://private-target.example/secret' })
				return res.end()
			}
			res.writeHead(404)
			res.end()
		})

		const trap = http.createServer((_req, res) => {
			trapHits += 1
			res.writeHead(200)
			res.end('SECRET')
		})

		await new Promise((r) => server.listen(TEST_SERVER_PORT, '127.0.0.1', () => r(null)))
		await new Promise((r) => trap.listen(TEST_TRAP_PORT, '127.0.0.1', () => r(null)))

		class LocalAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/** @param {any} opts @param {(err: Error | null, socket?: any) => void} [cb] */
			createConnection(opts, cb) {
				opts.lookup(opts.host, { all: true }, (/** @type {Error | null} */ err, /** @type {any} */ addrs) => {
					if (err) return cb?.(err)
					const first = Array.isArray(addrs) ? addrs[0] : { address: addrs }
					cb?.(
						null,
						net.connect({ host: '127.0.0.1', port: first.address === PUBLIC_IP ? TEST_SERVER_PORT : TEST_TRAP_PORT })
					)
				})
				return undefined
			}
		}

		try {
			let fakeNow = 1766400000000
			const inspector = createManifestInspector({
				protocol: 'http:',
				lookup: async (h) =>
					h === 'private-target.example' ? [{ address: '10.0.0.1', family: 4 }] : [{ address: PUBLIC_IP, family: 4 }],
				agent: new LocalAgent(),
				hitTtlMs: 6 * 60 * 60 * 1000,
				notInstallableTtlMs: 60 * 1000,
				domainCooldownMs: 5 * 1000,
				now: () => fakeNow
			})

			// Broken -> fixed: cooldown blocks immediate flood, bypassCache fetches after cooldown, short TTL expires in 60s.
			const first = await inspector.inspect('fixable.example')
			assert.equal(first.checks.hasInstallableDisplay, false)
			const hitsAfterFirst = fixableHits

			fixedManifest = true
			fakeNow += 2000
			const duringCooldown = await inspector.inspect('fixable.example', { bypassCache: true })
			assert.equal(fixableHits, hitsAfterFirst)
			assert.ok(duringCooldown.refreshCooldownSeconds >= 1)

			fakeNow += 4000
			const refreshed = await inspector.inspect('fixable.example', { bypassCache: true })
			assert.equal(fixableHits, hitsAfterFirst + 1)
			assert.equal(refreshed.checks.hasInstallableDisplay, true)
			assert.notEqual(refreshed.fetchedAt, first.fetchedAt)

			fixedManifest = false
			fakeNow += 6000
			assert.equal(
				(await inspector.inspect('fixable.example', { bypassCache: true })).checks.hasInstallableDisplay,
				false
			)
			fixedManifest = true
			fakeNow += 61 * 1000
			assert.equal((await inspector.inspect('fixable.example')).checks.hasInstallableDisplay, true)

			// Path checking, query/fragment drop, distinct cache keys, and SSRF protection on path redirects.
			assert.deepEqual(normalizeInspectTarget('  https://SubPath.EXAMPLE/app/?utm=1#section  '), {
				domain: 'subpath.example',
				pathname: '/app/',
				hasPath: true,
				target: 'subpath.example/app/',
				droppedQuery: true
			})

			// Allow a small burst of distinct paths on the same domain within 5 seconds,
			// while still bounding floods and returning an explicit retryAfterSeconds.
			assert.equal((await inspector.inspect('burst.example')).status, 'ok')
			fakeNow += 500
			assert.equal((await inspector.inspect('burst.example/a')).status, 'ok')
			fakeNow += 500
			assert.equal((await inspector.inspect('burst.example/b')).status, 'ok')
			fakeNow += 500
			const burstLimited = await inspector.inspect('burst.example/c')
			assert.equal(burstLimited.status, 'fallback')
			assert.equal(burstLimited.reason, 'rate_limited')
			assert.ok(burstLimited.retryAfterSeconds >= 1)

			// Same-target refresh within 5s still hits per-target cooldown and returns cached result.
			const samePathRefresh = await inspector.inspect('burst.example', { bypassCache: true })
			assert.equal(samePathRefresh.status, 'ok')
			assert.ok(samePathRefresh.refreshCooldownSeconds >= 1)

			// Once one token refills (after 5s), another distinct path succeeds.
			fakeNow += 5000
			assert.equal((await inspector.inspect('burst.example/c')).status, 'ok')

			assert.equal((await inspector.inspect('subpath.example')).reason, 'no_manifest')
			const pathRes = await inspector.inspect('https://subpath.example/app/?utm=1#section')
			assert.equal(pathRes.status, 'ok')
			assert.equal(pathRes.pageUrl, 'http://subpath.example/app/')
			assert.equal(inspector.getCached('subpath.example')?.reason, 'no_manifest')
			assert.equal(inspector.getCached('subpath.example/app/')?.manifest?.name, 'Subpath PWA')

			fakeNow += 6000
			assert.equal((await inspector.inspect('https://subpath.example/to-private-ip')).reason, 'blocked')
			fakeNow += 6000
			assert.equal((await inspector.inspect('https://subpath.example/to-private-dns')).reason, 'blocked')
			assert.equal(trapHits, 0)
		} finally {
			await new Promise((r) => server.close(() => r(null)))
			await new Promise((r) => trap.close(() => r(null)))
		}
	})

	test('keeps the last failed verdict with cooldown wait note for every failed outcome without weakening flood protection', async () => {
		/** @type {Record<string, number>} */
		const hits = {}
		let recover404 = false

		const server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			const key = `${host}${path}`
			hits[key] = (hits[key] || 0) + 1

			if (host === 'fail-404.example') {
				if (recover404) {
					if (path === '/manifest.json') {
						res.writeHead(200, { 'content-type': 'application/manifest+json' })
						return res.end(
							JSON.stringify({
								name: 'Recovered App',
								start_url: '/',
								display: 'standalone',
								icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
							})
						)
					}
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
				}
				res.writeHead(404, { 'content-type': 'text/html' })
				return res.end('<html><body>Not Found</body></html>')
			}
			if (host === 'fail-410.example') {
				res.writeHead(410, { 'content-type': 'text/html' })
				return res.end('<html><body>Gone</body></html>')
			}
			if (host === 'fail-403.example') {
				res.writeHead(403, { 'content-type': 'text/html' })
				return res.end('<html><body>Forbidden</body></html>')
			}
			if (host === 'fail-503.example') {
				res.writeHead(503, { 'content-type': 'text/html' })
				return res.end('<html><body>Unavailable</body></html>')
			}
			if (host === 'fail-challenge.example') {
				res.writeHead(202, { 'content-type': 'text/html', 'x-amzn-waf-action': 'challenge' })
				return res.end('<html><body>Challenge</body></html>')
			}
			if (host === 'fail-manifest-http.example') {
				if (path === '/manifest.json') {
					res.writeHead(500, { 'content-type': 'text/plain' })
					return res.end('Broken manifest')
				}
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
			}
			if (host === 'fail-timeout.example') {
				const t = setTimeout(() => {
					if (!res.destroyed) {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html></html>')
					}
				}, 400)
				t.unref()
				res.on('close', () => clearTimeout(t))
				return
			}
			if (host === 'fail-reset.example') {
				res.socket?.destroy()
				return
			}
			res.writeHead(404)
			res.end()
		})

		await new Promise((r) => server.listen(TEST_SERVER_PORT, '127.0.0.1', () => r(null)))

		class FailureAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/** @param {any} opts @param {(err: Error | null, socket?: any) => void} [cb] */
			createConnection(opts, cb) {
				opts.lookup(opts.host, { all: true }, (/** @type {Error | null} */ err) => {
					if (err) return cb?.(err)
					cb?.(null, net.connect({ host: '127.0.0.1', port: TEST_SERVER_PORT }))
				})
				return undefined
			}
		}

		try {
			let fakeNow = 1766400000000
			const inspector = createManifestInspector({
				protocol: 'http:',
				lookup: async (h) => {
					if (h === 'fail-dns.example') {
						const err = Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
						throw err
					}
					return [{ address: PUBLIC_IP, family: 4 }]
				},
				agent: new FailureAgent(),
				domainCooldownMs: 5 * 1000,
				timeoutMs: 120,
				now: () => fakeNow
			})

			/** @type {Array<[string, string, number | undefined, RegExp]>} */
			const cases = [
				['fail-404.example/missing', 'http_error', 404, /Page not found \(HTTP 404\)/],
				['fail-410.example/gone', 'http_error', 410, /Page not found \(HTTP 410\)/],
				['fail-403.example', 'http_error', 403, /HTTP 403 error/],
				['fail-503.example', 'http_error', 503, /HTTP 503 error/],
				['fail-challenge.example', 'bot_challenge', undefined, /bot protection challenge/i],
				['fail-manifest-http.example', 'manifest_http_error', undefined, /could not fetch it/i],
				['fail-timeout.example', 'timeout', undefined, /too long to respond/i],
				['fail-dns.example', 'dns_error', undefined, /Could not resolve this domain/i],
				['fail-reset.example', 'upstream_error', undefined, /Could not connect to this website/i]
			]

			for (const [target, expectedReason, expectedHttpStatus, headlineRe] of cases) {
				const first = await inspector.inspect(target)
				assert.equal(first.status, 'fallback', target)
				assert.equal(first.reason, expectedReason, target)
				if (expectedHttpStatus !== undefined) assert.equal(first.httpStatus, expectedHttpStatus, target)
				assert.equal(inspector.getCacheSize(), 0, `${target} should not enter long-lived cache`)

				const hitKey = target.includes('/') ? target : `${target}/`
				const hitsAfterFirst = hits[hitKey] || 0

				// Repeat within 5s via both Check again (bypassCache: true) and normal inspect:
				// must keep the last verdict + cooldown note and send 0 upstream requests.
				fakeNow += 2000
				for (const bypassCache of [true, false]) {
					const second = await inspector.inspect(target, { bypassCache })
					assert.equal(hits[hitKey] || 0, hitsAfterFirst, `${target} bypassCache=${bypassCache} must not hit upstream`)
					assert.equal(second.status, 'fallback', `${target} bypassCache=${bypassCache}`)
					assert.equal(second.reason, expectedReason, `${target} bypassCache=${bypassCache} must keep reason`)
					if (expectedHttpStatus !== undefined) assert.equal(second.httpStatus, expectedHttpStatus, target)
					assert.equal(second.fetchedAt, first.fetchedAt, target)
					assert.equal(second.refreshCooldownSeconds, 3, target)

					const report = buildCheckReport(second, { target })
					assert.match(report.headline, headlineRe, target)
					assert.doesNotMatch(report.headline, /another page/i, target)
					assert.equal(report.refreshCooldownSeconds, 3, target)
				}
			}

			// After cooldown expires, Check again fetches fresh upstream result and picks up recovery.
			recover404 = true
			fakeNow += 6000
			const recovered = await inspector.inspect('fail-404.example/missing', { bypassCache: true })
			assert.equal(recovered.status, 'ok')
			assert.equal(recovered.manifest.name, 'Recovered App')
			assert.equal(recovered.checks.hasInstallableDisplay, true)
			assert.equal(recovered.refreshCooldownSeconds, undefined)

			// If a previously cached ok target later fails on refresh (HTTP 404), evict the stale cache
			// so both normal /check lookups (cache-first) and explicit refreshes report the latest 404 verdict.
			recover404 = false
			fakeNow += 6000
			const failedRefresh = await inspector.inspect('fail-404.example/missing', { bypassCache: true })
			assert.equal(failedRefresh.status, 'fallback')
			assert.equal(failedRefresh.reason, 'http_error')
			assert.equal(failedRefresh.httpStatus, 404)
			assert.equal(inspector.getCacheSize(), 0)

			fakeNow += 2000
			const cachedFailure = inspector.getCached('fail-404.example/missing')
			assert.equal(cachedFailure?.status, 'fallback')
			assert.equal(cachedFailure?.reason, 'http_error')
			assert.equal(cachedFailure?.httpStatus, 404)
			assert.equal(cachedFailure?.refreshCooldownSeconds, 3)

			// Even with an exhausted visitor bucket, cache-first lookup returns the saved 404 + cooldown with 0 upstream calls.
			const exhaustedLimiter = createRateLimiter({ maxRequests: 1, windowMs: 60000 })
			exhaustedLimiter.consume('unknown')
			const hitsBeforeRepeat = hits['fail-404.example/missing'] || 0
			const normalLookup = await inspectWithRateLimit({
				target: 'fail-404.example/missing',
				bypassCache: false,
				getCached: (t) => inspector.getCached(t),
				inspect: (t, opts) => inspector.inspect(t, opts),
				rateLimiter: exhaustedLimiter
			})
			assert.equal(hits['fail-404.example/missing'] || 0, hitsBeforeRepeat)
			assert.equal(normalLookup.kind, 'ok')
			assert.equal(normalLookup.result.status, 'fallback')
			assert.equal(normalLookup.result.reason, 'http_error')
			assert.equal(normalLookup.result.httpStatus, 404)
			assert.equal(normalLookup.result.refreshCooldownSeconds, 3)

			const limiter = createRateLimiter({ maxRequests: 10, windowMs: 60000 })

			const explicitRefresh = await inspectWithRateLimit({
				target: 'fail-404.example/missing',
				bypassCache: true,
				getCached: (t) => inspector.getCached(t),
				inspect: (t, opts) => inspector.inspect(t, opts),
				rateLimiter: limiter
			})
			assert.equal(explicitRefresh.kind, 'ok')
			assert.equal(explicitRefresh.result.status, 'fallback')
			assert.equal(explicitRefresh.result.reason, 'http_error')
			assert.equal(explicitRefresh.result.httpStatus, 404)
			assert.equal(explicitRefresh.result.refreshCooldownSeconds, 3)

			// Once cooldown expires, getCached returns null again so retries fetch fresh upstream state.
			fakeNow += 4000
			assert.equal(inspector.getCached('fail-404.example/missing'), null)
		} finally {
			await new Promise((r) => server.close(() => r(null)))
		}
	})

	test('starts the 5s cooldown after a realistic 7.5s timeout finishes without weakening other site or burst limits', async () => {
		/** @type {Record<string, number>} */
		const hits = {}
		let fakeNow = 1766400000000
		let recoverTimeout = false

		const server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			const key = `${host}${path}`
			hits[key] = (hits[key] || 0) + 1

			if (host === 'slow-timeout.example' && path === '/' && !recoverTimeout) {
				// Simulate a realistic 7.5s upstream timeout on the fake clock before the 120ms real socket timeout fires.
				fakeNow += 7500
				const t = setTimeout(() => {
					if (!res.destroyed) {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html></html>')
					}
				}, 400)
				t.unref()
				res.on('close', () => clearTimeout(t))
				return
			}

			if (path === '/manifest.json') {
				res.writeHead(200, { 'content-type': 'application/manifest+json' })
				return res.end(
					JSON.stringify({
						name: `App ${host}`,
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				)
			}
			res.writeHead(200, { 'content-type': 'text/html' })
			res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
		})

		await new Promise((r) => server.listen(TEST_SERVER_PORT, '127.0.0.1', () => r(null)))

		class TimeoutAgent extends http.Agent {
			constructor() {
				super({ keepAlive: false })
			}
			/** @param {any} opts @param {(err: Error | null, socket?: any) => void} [cb] */
			createConnection(opts, cb) {
				opts.lookup(opts.host, { all: true }, (/** @type {Error | null} */ err) => {
					if (err) return cb?.(err)
					cb?.(null, net.connect({ host: '127.0.0.1', port: TEST_SERVER_PORT }))
				})
				return undefined
			}
		}

		try {
			const inspector = createManifestInspector({
				protocol: 'http:',
				lookup: async () => [{ address: PUBLIC_IP, family: 4 }],
				agent: new TimeoutAgent(),
				domainCooldownMs: 5 * 1000,
				timeoutMs: 120,
				now: () => fakeNow
			})

			const first = await inspector.inspect('slow-timeout.example')
			assert.equal(first.status, 'fallback')
			assert.equal(first.reason, 'timeout')
			assert.equal(hits['slow-timeout.example/'], 1)
			assert.equal(inspector.getCacheSize(), 0)

			// 1s after the 7.5s timeout finishes, clicking Check again must still be inside the 5s cooldown.
			fakeNow += 1000
			for (const bypassCache of [true, false]) {
				const retry = await inspector.inspect('slow-timeout.example', { bypassCache })
				assert.equal(hits['slow-timeout.example/'], 1, `bypassCache=${bypassCache} must not re-fetch during cooldown`)
				assert.equal(retry.status, 'fallback')
				assert.equal(retry.reason, 'timeout')
				assert.equal(retry.fetchedAt, first.fetchedAt)
				assert.equal(retry.refreshCooldownSeconds, 4)

				const report = buildCheckReport(retry, { target: 'slow-timeout.example' })
				assert.match(report.headline, /too long to respond/i)
				assert.equal(report.refreshCooldownSeconds, 4)
			}

			// Saved verdict during cooldown stays HTTP 200 on /check with a cooldown note (no Retry-After).
			const checkLoad = _createCheckLoad({
				inspect: (target, options) => inspector.inspect(target, options),
				getCached: (target) => inspector.getCached(target),
				rateLimiter: createRateLimiter({ maxRequests: 20, windowMs: 60000, now: () => fakeNow })
			})
			const cooldownReq = makeCheckEvent('?url=slow-timeout.example&refresh=1', { ip: '203.0.113.42' })
			const cooldownPage = await checkLoad(cooldownReq.event)
			assert.equal(cooldownPage?.state, 'result')
			assert.equal(cooldownReq.locals.responseStatus, undefined)
			assert.equal(cooldownReq.headers['retry-after'], undefined)
			assert.equal(cooldownPage?.report?.refreshCooldownSeconds, 4)

			// Other sites remain unaffected by slow-timeout.example's cooldown.
			const other = await inspector.inspect('other-site.example')
			assert.equal(other.status, 'ok')
			assert.equal(hits['other-site.example/'], 1)

			// Domain burst limit on distinct paths of the same domain still bounds upstream requests
			// and propagates as HTTP 429 with Retry-After through /check.
			assert.equal((await inspector.inspect('slow-timeout.example/a')).status, 'ok')
			assert.equal((await inspector.inspect('slow-timeout.example/b')).status, 'ok')
			assert.equal((await inspector.inspect('slow-timeout.example/c')).status, 'ok')
			const burstLimited = await inspector.inspect('slow-timeout.example/d')
			assert.equal(burstLimited.status, 'fallback')
			assert.equal(burstLimited.reason, 'rate_limited')
			assert.equal(hits['slow-timeout.example/d'] || 0, 0)

			const burstReq = makeCheckEvent('?url=slow-timeout.example/e', { ip: '203.0.113.42' })
			const burstPage = await checkLoad(burstReq.event)
			assert.equal(burstPage?.state, 'rate_limited')
			assert.equal(burstReq.locals.responseStatus, 429)
			assert.ok(Number(burstReq.headers['retry-after']) >= 1)
			assert.equal(burstReq.headers['cache-control'], 'no-store')
			assert.equal(burstPage?.retryAfterSeconds, Number(burstReq.headers['retry-after']))
			assert.equal(hits['slow-timeout.example/e'] || 0, 0)

			// Once 5s pass after the timeout finished, Check again fetches fresh upstream result.
			recoverTimeout = true
			fakeNow += 5000
			const recovered = await inspector.inspect('slow-timeout.example', { bypassCache: true })
			assert.equal(hits['slow-timeout.example/'], 2)
			assert.equal(recovered.status, 'ok')
			assert.equal(recovered.refreshCooldownSeconds, undefined)
		} finally {
			await new Promise((r) => server.close(() => r(null)))
		}
	})
})

describe('buildCheckReport wording & untrusted text sanitization', () => {
	test('uses accurate automatic-install-prompt wording, distinct no_manifest outcome, and platform-specific related-app results', () => {
		const installable = buildCheckReport(makeOkRecord('good.example'))
		assert.equal(installable.outcome, 'installable')
		assert.equal(installable.checkedAtLabel, '2026-12-22 12:34:56 UTC')
		assert.match(installable.headline, /install prompt criteria/i)
		assert.match(installable.summary, /automatic install prompt/i)
		assert.match(installable.summary, /user engagement/i)

		// no_manifest is its own non-definite outcome: never states what Chrome or Edge will do.
		const noManifest = buildCheckReport({
			status: 'fallback',
			domain: 'script-or-plain.example',
			reason: 'no_manifest',
			fetchedAt: '2026-12-22T12:34:56.000Z',
			pageUrl: 'https://script-or-plain.example/',
			manifestUrl: null,
			meta: { title: 'Example', description: null, themeColor: null, appleTouchIcon: null }
		})
		assert.equal(noManifest.outcome, 'no_manifest')
		assert.equal(noManifest.headline, 'We found no manifest link in the HTML we received')
		assert.match(noManifest.summary, /JavaScript|scripts/i)
		assert.match(noManifest.summary, /bot protection/i)
		assert.match(noManifest.summary, /Chrome DevTools → Application → Manifest/i)
		assert.doesNotMatch(noManifest.headline, /Chrome|Edge/i)
		assert.doesNotMatch(noManifest.summary, /Chrome and Edge will not/i)
		assert.equal(noManifest.requiredChecks.find((c) => c.id === 'manifest')?.status, 'unverified')

		// invalid_manifest stays not_installable without claiming site cannot be installed.
		const invalidManifest = buildCheckReport({
			status: 'fallback',
			domain: 'example.com',
			reason: 'invalid_manifest',
			fetchedAt: '2026-12-22T12:34:56.000Z',
			pageUrl: 'https://example.com/',
			manifestUrl: 'https://example.com/m.json',
			meta: { title: 'Example', description: null, themeColor: null, appleTouchIcon: null }
		})
		assert.equal(invalidManifest.outcome, 'not_installable')
		assert.doesNotMatch(invalidManifest.headline, /not installable in chrome or edge/i)
		assert.match(invalidManifest.summary, /manually from the browser menu/i)

		// prefer_related_applications: true + Google Play app is NOT plain green "installable".
		const playPreferredRecord = makeOkRecord('github.example')
		playPreferredRecord.manifest.preferRelatedApplications = true
		playPreferredRecord.manifest.relatedApplications = [
			{
				platform: 'play',
				id: 'com.github.android',
				url: 'https://play.google.com/store/apps/details?id=com.github.android'
			}
		]
		playPreferredRecord.checks.prefersRelatedAndroidApp = true
		playPreferredRecord.checks.prefersRelatedDesktopApp = false
		const playReport = buildCheckReport(playPreferredRecord)
		assert.equal(playReport.outcome, 'platform_limited')
		assert.match(playReport.headline, /desktop/i)
		assert.match(playReport.headline, /Android/i)
		assert.match(playReport.summary, /Play Store/i)
		assert.equal(playReport.platformResults.length, 2)
		assert.equal(playReport.platformResults[0].tone, 'pass')
		assert.equal(playReport.platformResults[1].tone, 'warn')
		assert.match(playReport.platformResults[1].detail, /Google Play/i)

		// rate_limited with retryAfterSeconds gives an explicit wait countdown.
		const waitReport = buildCheckReport({
			status: 'fallback',
			domain: 'busy.example',
			reason: 'rate_limited',
			retryAfterSeconds: 4,
			meta: {}
		})
		assert.equal(waitReport.outcome, 'could_not_check')
		assert.match(waitReport.headline, /Wait 4 seconds/i)
		assert.match(waitReport.summary, /4 seconds/i)

		// Missing pages (404 / 410) report page not found and suggest checking the address; other HTTP errors stay neutral.
		for (const httpStatus of [404, 410]) {
			const missing = buildCheckReport({
				status: 'fallback',
				domain: 'missing.example',
				reason: 'http_error',
				httpStatus,
				meta: {}
			})
			assert.equal(missing.outcome, 'could_not_check')
			assert.match(missing.headline, new RegExp(`Page not found \\(HTTP ${httpStatus}\\)`))
			assert.match(missing.summary, /check the address/i)
			assert.doesNotMatch(missing.headline, /blocked|rejected/i)
			assert.doesNotMatch(missing.summary, /blocked|rejected/i)
		}

		for (const httpStatus of [500, 503]) {
			const serverError = buildCheckReport({
				status: 'fallback',
				domain: 'error.example',
				reason: 'http_error',
				httpStatus,
				meta: {}
			})
			assert.equal(serverError.outcome, 'could_not_check')
			assert.match(serverError.headline, new RegExp(`HTTP ${httpStatus} error`, 'i'))
			assert.doesNotMatch(serverError.headline, /blocked|rejected/i)
			assert.doesNotMatch(serverError.summary, /blocked|rejected/i)
			assert.doesNotMatch(serverError.summary, /still open the site|install it manually/i)
		}

		const forbiddenError = buildCheckReport({
			status: 'fallback',
			domain: 'blocked.example',
			reason: 'http_error',
			httpStatus: 403,
			meta: {}
		})
		assert.equal(forbiddenError.outcome, 'could_not_check')
		assert.match(forbiddenError.headline, /HTTP 403 error/i)
		assert.match(forbiddenError.summary, /install it manually/i)

		const genericHttpError = buildCheckReport({
			status: 'fallback',
			domain: 'error.example',
			reason: 'http_error',
			meta: {}
		})
		assert.equal(genericHttpError.outcome, 'could_not_check')
		assert.doesNotMatch(genericHttpError.headline, /blocked|rejected/i)
		assert.doesNotMatch(genericHttpError.summary, /blocked|rejected/i)

		for (const reason of [
			'bot_challenge',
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
			assert.equal(res.outcome, 'could_not_check')
			assert.equal(res.requiredChecks.length, 0)
		}
	})

	test('preserves full normalized target for retries and reports effectiveDisplay from display_override', () => {
		const longTarget = `example.com/${'a'.repeat(350)}`
		const base = makeOkRecord('example.com')
		const report = buildCheckReport(base, { target: longTarget, hasPath: true })
		assert.equal(report.target, longTarget)
		assert.ok(report.targetLabel.length <= 320 && report.targetLabel.endsWith('…'))

		const overrideToBrowser = buildCheckReport(
			{
				...base,
				manifest: {
					...base.manifest,
					display: 'standalone',
					effectiveDisplay: 'browser',
					displayOverride: ['browser']
				},
				checks: { ...base.checks, hasInstallableDisplay: false, installable: false }
			},
			{ target: 'example.com' }
		)
		assert.equal(overrideToBrowser.displayMode, 'browser')
		const failDisplay = overrideToBrowser.requiredChecks.find((c) => c.id === 'display')
		assert.ok(failDisplay && failDisplay.summary.includes('"browser"'))

		const overrideToStandalone = buildCheckReport(
			{
				...base,
				manifest: {
					...base.manifest,
					display: 'browser',
					effectiveDisplay: 'window-controls-overlay',
					displayOverride: ['window-controls-overlay']
				},
				checks: { ...base.checks, hasInstallableDisplay: true, installable: true }
			},
			{ target: 'example.com' }
		)
		assert.equal(overrideToStandalone.displayMode, 'window-controls-overlay')
		const passDisplay = overrideToStandalone.requiredChecks.find((c) => c.id === 'display')
		assert.ok(passDisplay && passDisplay.summary.includes('(window-controls-overlay)'))
	})

	test('sanitizes control characters, bidi overrides, long strings, and unsafe URLs', () => {
		assert.equal(sanitizeText('Hello\u0000\u202EWorld\n\t  Test', 50), 'Hello World Test')
		const truncated = sanitizeText('a'.repeat(500), 80)
		assert.ok(truncated && truncated.length <= 80 && truncated.endsWith('…'))
		assert.equal(sanitizeDisplayUrl('javascript:alert(1)'), null)
		assert.equal(sanitizeDisplayUrl('data:text/html,<script>alert(1)</script>'), null)
		assert.equal(sanitizeDisplayUrl('https://example.com/manifest.json')?.href, 'https://example.com/manifest.json')
	})
})

describe('buildEmbedSnippets & snippet escaping', () => {
	test('generates safe iframe, HTML badge, Markdown badge, and QR SVG for every preset', () => {
		for (const preset of EMBED_PRESETS) {
			const snippets = buildEmbedSnippets('youtube.com', preset.id)
			assert.ok(snippets && preset.height >= 180)
			assert.ok(snippets.iframeHtml.includes(`height="${preset.height}"`))
			assert.ok(snippets.iframeHtml.includes('loading="lazy"'))
			assert.ok(snippets.iframeHtml.includes('src="https://www.installpwa.com/from/youtube.com/embed"'))
			assert.ok(snippets.badgeHtml.includes('href="https://www.installpwa.com/from/youtube.com"'))
			assert.ok(snippets.badgeHtml.includes('rel="noopener noreferrer nofollow"'))
			assert.equal(
				snippets.badgeMarkdown,
				'[![Install youtube.com as an app](https://www.installpwa.com/badge.svg)](https://www.installpwa.com/from/youtube.com)'
			)
			assert.ok(snippets.qrSvg.startsWith('<svg '))
		}
	})

	test('rejects hostile domains and escapes special characters cleanly', () => {
		for (const input of [
			'"><script>alert(1)</script>',
			'example.com" onload="alert(1)',
			'example.com](javascript:alert(1))',
			'127.0.0.1',
			'localhost',
			'internal.local',
			`${'a'.repeat(64)}.com`,
			''
		]) {
			assert.equal(buildEmbedSnippets(input), null)
		}
		assert.equal(buildEmbedSnippets('xn--mnchen-3ya.de')?.domain, 'xn--mnchen-3ya.de')
		assert.equal(escapeHtml('"<script>&\''), '&quot;&lt;script&gt;&amp;&#39;')
		assert.equal(escapeMarkdown('[x](y)`*_<>'), '\\[x\\]\\(y\\)\\`\\*\\_\\<\\>')
	})
})
