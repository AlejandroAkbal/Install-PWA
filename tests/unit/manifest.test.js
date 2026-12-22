import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { after, before, describe, test } from 'node:test'
import zlib from 'node:zlib'
import {
	createManifestInspector,
	extractHtmlMeta,
	HTML_MAX_BYTES,
	parseManifest
} from '../../src/lib/server/manifest.js'

const PUBLIC_IP = '93.184.216.34'
const SERVER_PORT = 4212
const TRAP_PORT = 4213

class ManifestTestAgent extends http.Agent {
	/**
	 * @param {{ serverPort: number, trapPort: number }} ports
	 */
	constructor(ports) {
		super({ keepAlive: false })
		this.ports = ports
	}

	/**
	 * @param {any} options
	 * @param {(err: Error | null, socket?: any) => void} [cb]
	 * @returns {any}
	 */
	createConnection(options, cb) {
		options.lookup(options.host, { all: true }, (/** @type {Error | null} */ err, /** @type {any} */ addresses) => {
			if (err) {
				if (cb) cb(err)
				return
			}
			const first = Array.isArray(addresses) ? addresses[0] : { address: addresses }
			const targetPort = first.address === PUBLIC_IP ? this.ports.serverPort : this.ports.trapPort
			if (cb) cb(null, net.connect({ host: '127.0.0.1', port: targetPort }))
		})
		return undefined
	}
}

describe('extractHtmlMeta & parseManifest', () => {
	test('extracts manifest link, largest apple-touch-icon, theme-color, title, and description', () => {
		const html = `<!doctype html>
<html>
  <head>
    <!-- <link rel="manifest" href="/ignored-comment.json"> -->
    <title>Sample &amp; App</title>
    <meta name="description" content="Fast web app">
    <meta name="theme-color" content="#0f172a">
    <link rel="apple-touch-icon" sizes="120x120" href="/apple-120.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-180.png">
    <link href="/app.webmanifest" rel="manifest">
  </head>
  <body>
    <link rel="manifest" href="/ignored-body.json">
  </body>
</html>`

		const meta = extractHtmlMeta(html, 'https://sample.example/')
		assert.equal(meta.manifestUrl, 'https://sample.example/app.webmanifest')
		assert.equal(meta.appleTouchIcon, 'https://sample.example/apple-180.png')
		assert.equal(meta.themeColor, '#0f172a')
		assert.equal(meta.title, 'Sample & App')
		assert.equal(meta.description, 'Fast web app')
	})

	test('falls back to HTTP Link header for manifest', () => {
		const meta = extractHtmlMeta(
			'<html><head><title>Header App</title></head></html>',
			'https://header.example/',
			'</site.webmanifest>; rel="manifest"'
		)
		assert.equal(meta.manifestUrl, 'https://header.example/site.webmanifest')
	})

	test('parses BOM-prefixed manifest, evaluates installability checks, and filters unsafe icon URLs', () => {
		const raw = `\uFEFF${JSON.stringify({
			id: '/app',
			name: 'Example App',
			short_name: 'Example',
			start_url: '/?source=pwa',
			display: 'standalone',
			theme_color: '#112233',
			background_color: '#ffffff',
			icons: [
				{ src: 'javascript:alert(1)', sizes: '512x512' },
				{ src: '/icons/192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
				{ src: '/icons/512-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
			],
			screenshots: [
				{ src: '/shots/mobile.png', sizes: '390x844', form_factor: 'narrow', label: 'Mobile' },
				{ src: '/shots/desktop.png', sizes: '1280x720', form_factor: 'wide', label: 'Desktop' }
			]
		})}`

		const htmlMeta = extractHtmlMeta(
			'<html><head><link rel="apple-touch-icon" href="/apple.png"></head></html>',
			'https://sample.example/'
		)

		const parsed = parseManifest(
			raw,
			'https://sample.example/manifest.webmanifest',
			'https://sample.example/',
			htmlMeta
		)
		if (!parsed) throw new Error('Expected parsed manifest')
		assert.equal(parsed.manifest.id, 'https://sample.example/app')
		assert.equal(parsed.manifest.explicitId, true)
		assert.equal(parsed.manifest.name, 'Example App')
		assert.equal(parsed.manifest.shortName, 'Example')
		assert.equal(parsed.manifest.preferRelatedApplications, false)
		assert.equal(parsed.manifest.bestIcon, 'https://sample.example/icons/512-mask.png')
		assert.equal(parsed.manifest.icons.length, 2, 'javascript: icon URL must be dropped')
		assert.equal(parsed.checks.https, true)
		assert.equal(parsed.checks.hasManifest, true)
		assert.equal(parsed.checks.hasExplicitId, true)
		assert.equal(parsed.checks.hasInstallableDisplay, true)
		assert.equal(parsed.checks.hasIcon192, true)
		assert.equal(parsed.checks.hasIcon512, true)
		assert.equal(parsed.checks.hasMaskableIcon, true)
		assert.equal(parsed.checks.hasAppleTouchIcon, true)
		assert.equal(parsed.checks.hasNarrowScreenshot, true)
		assert.equal(parsed.checks.hasWideScreenshot, true)
		assert.equal(parsed.checks.hasRichInstallScreenshots, true)
		assert.equal(parsed.checks.installable, true)
	})

	test('marks installable false when prefer_related_applications is true or display_override resolves to browser', () => {
		const htmlMeta = extractHtmlMeta('<html><head></head></html>', 'https://sample.example/')
		const baseManifest = {
			name: 'Criteria App',
			start_url: '/',
			display: 'standalone',
			icons: [
				{ src: '/192.png', sizes: '192x192', type: 'image/png' },
				{ src: '/512.png', sizes: '512x512', type: 'image/png' }
			]
		}

		const preferRelated = parseManifest(
			JSON.stringify({ ...baseManifest, prefer_related_applications: true }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!preferRelated) throw new Error('Expected parsed manifest')
		assert.equal(preferRelated.manifest.preferRelatedApplications, true)
		assert.equal(preferRelated.checks.installable, false)

		const preferFalse = parseManifest(
			JSON.stringify({ ...baseManifest, prefer_related_applications: false }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!preferFalse) throw new Error('Expected parsed manifest')
		assert.equal(preferFalse.manifest.preferRelatedApplications, false)
		assert.equal(preferFalse.checks.installable, true)

		const browserOverride = parseManifest(
			JSON.stringify({ ...baseManifest, display_override: ['browser', 'standalone'] }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!browserOverride) throw new Error('Expected parsed manifest')
		assert.equal(browserOverride.checks.hasInstallableDisplay, false)
		assert.equal(browserOverride.checks.installable, false)

		const unknownThenBrowser = parseManifest(
			JSON.stringify({ ...baseManifest, display_override: ['future-mode', 'browser', 'standalone'] }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!unknownThenBrowser) throw new Error('Expected parsed manifest')
		assert.equal(unknownThenBrowser.checks.hasInstallableDisplay, false)
		assert.equal(unknownThenBrowser.checks.installable, false)

		const wcoOverride = parseManifest(
			JSON.stringify({ ...baseManifest, display: 'browser', display_override: ['window-controls-overlay', 'browser'] }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!wcoOverride) throw new Error('Expected parsed manifest')
		assert.equal(wcoOverride.checks.hasInstallableDisplay, true)
		assert.equal(wcoOverride.checks.installable, true)

		const unknownOverrideFallback = parseManifest(
			JSON.stringify({ ...baseManifest, display: 'standalone', display_override: ['future-mode'] }),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)
		if (!unknownOverrideFallback) throw new Error('Expected parsed manifest')
		assert.equal(unknownOverrideFallback.checks.hasInstallableDisplay, true)
		assert.equal(unknownOverrideFallback.checks.installable, true)
	})

	test('rejects monochrome-only icons and undersized/extreme screenshots from installability and rich install checks', () => {
		const htmlMeta = extractHtmlMeta('<html><head><title>Check</title></head></html>', 'https://sample.example/')

		const invalidAssets = parseManifest(
			JSON.stringify({
				name: 'Monochrome Only',
				display: 'standalone',
				icons: [{ src: '/icons/mono.png', sizes: '512x512', purpose: 'monochrome' }],
				screenshots: [
					{ src: '/shots/tiny.png', sizes: '2x1' },
					{ src: '/shots/tiny-wide.png', sizes: '2x1', form_factor: 'wide' },
					{ src: '/shots/too-big.png', sizes: '4000x2000', form_factor: 'wide' },
					{ src: '/shots/bad-ratio.png', sizes: '1000x320', form_factor: 'wide' },
					{ src: '/shots/missing-sizes.png', form_factor: 'narrow' }
				]
			}),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)

		if (!invalidAssets) throw new Error('Expected parsed manifest')
		assert.equal(invalidAssets.manifest.bestIcon, null)
		assert.equal(invalidAssets.checks.hasIcon192, false)
		assert.equal(invalidAssets.checks.hasIcon512, false)
		assert.equal(invalidAssets.checks.installable, false)
		assert.equal(invalidAssets.checks.hasWideScreenshot, false)
		assert.equal(invalidAssets.checks.hasNarrowScreenshot, false)
		assert.equal(invalidAssets.checks.hasRichInstallScreenshots, false)

		const validAssets = parseManifest(
			JSON.stringify({
				name: 'Usable Assets',
				display: 'standalone',
				icons: [{ src: '/icons/combo.png', sizes: '512x512', purpose: 'any monochrome' }],
				screenshots: [
					{ src: '/shots/mobile.png', sizes: '360x740' },
					{ src: '/shots/desktop.png', sizes: '1280x720' }
				]
			}),
			'https://sample.example/manifest.json',
			'https://sample.example/',
			htmlMeta
		)

		if (!validAssets) throw new Error('Expected parsed manifest')
		assert.equal(validAssets.checks.hasIcon192, true)
		assert.equal(validAssets.checks.hasIcon512, true)
		assert.equal(validAssets.checks.installable, true)
		assert.equal(validAssets.checks.hasNarrowScreenshot, true)
		assert.equal(validAssets.checks.hasWideScreenshot, true)
		assert.equal(validAssets.checks.hasRichInstallScreenshots, true)
	})

	test('sets hasExplicitId to false for cross-origin or invalid id values', () => {
		const htmlMeta = extractHtmlMeta('<html><head></head></html>', 'https://a.example/')

		const crossOrigin = parseManifest(
			JSON.stringify({
				id: 'https://evil.example/id',
				name: 'Cross Origin ID',
				start_url: '/start'
			}),
			'https://a.example/manifest.json',
			'https://a.example/',
			htmlMeta
		)
		if (!crossOrigin) throw new Error('Expected parsed manifest')
		assert.equal(crossOrigin.manifest.id, 'https://a.example/start')
		assert.equal(crossOrigin.manifest.explicitId, false)
		assert.equal(crossOrigin.checks.hasExplicitId, false)

		const invalidId = parseManifest(
			JSON.stringify({
				id: 'javascript:alert(1)',
				name: 'Invalid Scheme ID',
				start_url: '/start'
			}),
			'https://a.example/manifest.json',
			'https://a.example/',
			htmlMeta
		)
		if (!invalidId) throw new Error('Expected parsed manifest')
		assert.equal(invalidId.manifest.id, 'https://a.example/start')
		assert.equal(invalidId.manifest.explicitId, false)
		assert.equal(invalidId.checks.hasExplicitId, false)
	})

	test('decodes numeric and named HTML entities cleanly and parses RFC 8288 Link headers with commas', () => {
		const html = `<!doctype html>
<html>
  <head>
    <title>Idea &#x1F4A1; &#8212; Code &#123;A&nbsp;B&#125; &amp;lt;ok&gt; &copy;</title>
    <meta name="description" content="Fast &mdash; reliable &apos;web&apos;&hellip; &#0;">
  </head>
</html>`

		const linkHeader = [
			'</decoy.json>; title="; rel=manifest"; rel="preload", </style.css>; title="Main, \\"Quoted\\"; v1"; rel="stylesheet"',
			'</assets/v1,2/site.webmanifest>; title="One, Two"; rel="preload manifest"'
		]

		const meta = extractHtmlMeta(html, 'https://header.example/', linkHeader)
		assert.equal(meta.title, 'Idea \u{1F4A1} \u2014 Code {A\u00a0B} &lt;ok> \u00a9')
		assert.equal(meta.description, "Fast \u2014 reliable 'web'\u2026 \uFFFD")
		assert.equal(meta.manifestUrl, 'https://header.example/assets/v1,2/site.webmanifest')
	})
})

describe('createManifestInspector against real local servers', () => {
	/** @type {http.Server} */
	let server
	/** @type {http.Server} */
	let trapServer
	let trapHits = 0
	/** @type {Record<string, number>} */
	const hostHits = {}

	before(async () => {
		server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			const key = `${host}${path}`
			hostHits[key] = (hostHits[key] || 0) + 1

			if (
				host === 'valid.example' ||
				host === 'cache-a.example' ||
				host === 'cache-b.example' ||
				host === 'cache-c.example'
			) {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					res.end(
						`<!doctype html><html><head><title>${host}</title><link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/apple.png"></head><body><script>navigator.serviceWorker.register('/sw.js')</script></body></html>`
					)
					return
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					res.end(
						JSON.stringify({
							id: '/',
							name: `App for ${host}`,
							short_name: 'ValidApp',
							start_url: '/',
							display: 'standalone',
							icons: [
								{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
								{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
							]
						})
					)
					return
				}
			}

			if (host === 'slow-singleflight.example') {
				if (path === '/') {
					setTimeout(() => {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
					}, 80)
					return
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/json' })
					res.end(JSON.stringify({ name: 'Coalesced', display: 'standalone', icons: [] }))
					return
				}
			}

			if (host === 'nomanifest.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				res.end('<html><head><title>Plain Site</title></head><body>Hello</body></html>')
				return
			}

			if (host === 'badjson.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
					return
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				res.end('{not-valid-json')
				return
			}

			if (host === 'ssrf-manifest.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					res.end('<html><head><link rel="manifest" href="http://127.0.0.1/manifest.json"></head></html>')
					return
				}
			}

			if (host === 'huge-manifest.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
					return
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				res.end(`{"name":"${'a'.repeat(150 * 1024)}"}`)
				return
			}

			if (host === 'large-early-link.example') {
				if (path === '/') {
					const head =
						'<!doctype html><html><head><title>Large Early</title><link rel="manifest" href="/manifest.json"></head>'
					const body = `<body>${'x'.repeat(2 * 1024 * 1024)}</body></html>`
					const full = Buffer.from(head + body)
					res.writeHead(200, {
						'content-type': 'text/html; charset=utf-8',
						'content-length': String(full.length)
					})
					res.end(full)
					return
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					res.end(JSON.stringify({ name: 'Large Early App', display: 'standalone', icons: [] }))
					return
				}
			}

			if (host === 'deep-head-850kb.example') {
				if (path === '/') {
					const padding = `<style>${'a{color:#000}'.repeat(67000)}</style>`
					const head = `<!doctype html><html><head><title>Deep Head</title>${padding}<link rel="manifest" href="/manifest.json"></head>`
					const body = `<body>${'y'.repeat(1024 * 1024)}</body></html>`
					const gzipped = zlib.gzipSync(Buffer.from(head + body))
					res.writeHead(200, {
						'content-type': 'text/html; charset=utf-8',
						'content-encoding': 'gzip'
					})
					res.end(gzipped)
					return
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					res.end(JSON.stringify({ name: 'Deep Head App', display: 'standalone', icons: [] }))
					return
				}
			}

			if (host === 'oversized-head.example') {
				const hugeHead = `<!doctype html><html><head>${'z'.repeat(HTML_MAX_BYTES + 64 * 1024)}<link rel="manifest" href="/manifest.json"></head></html>`
				res.writeHead(200, {
					'content-type': 'text/html',
					'content-encoding': 'gzip'
				})
				res.end(zlib.gzipSync(Buffer.from(hugeHead)))
				return
			}

			if (host === 'slow-timeout.example') {
				const timer = setTimeout(() => {
					if (!res.destroyed) {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html></html>')
					}
				}, 1500)
				timer.unref()
				res.on('close', () => clearTimeout(timer))
				return
			}

			res.writeHead(404)
			res.end('not found')
		})

		trapServer = http.createServer((_req, res) => {
			trapHits += 1
			res.writeHead(200, { 'content-type': 'application/json' })
			res.end('{"name":"SECRET"}')
		})

		await new Promise((resolve) => server.listen(SERVER_PORT, '127.0.0.1', () => resolve(undefined)))
		await new Promise((resolve) => trapServer.listen(TRAP_PORT, '127.0.0.1', () => resolve(undefined)))
	})

	after(async () => {
		await new Promise((resolve) => server.close(() => resolve(undefined)))
		await new Promise((resolve) => trapServer.close(() => resolve(undefined)))
	})

	const lookup = async () => [{ address: PUBLIC_IP, family: 4 }]

	test('fetches and parses a valid manifest from a real local server', async () => {
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({ protocol: 'http:', lookup, agent })

		const result = await inspector.inspect('valid.example')
		assert.equal(result.status, 'ok')
		assert.equal(result.domain, 'valid.example')
		assert.equal(result.manifestUrl, 'http://valid.example/manifest.json')
		assert.equal(result.manifest.name, 'App for valid.example')
		assert.equal(result.manifest.shortName, 'ValidApp')
		assert.equal(result.checks.hasManifest, true)
		assert.equal(result.checks.hasIcon192, true)
		assert.equal(result.checks.hasIcon512, true)
		assert.equal(result.checks.hasMaskableIcon, true)
		assert.equal(result.checks.hasAppleTouchIcon, true)
	})

	test('streams large HTML pages with early manifest links and links ~850 KB into <head>, while capping oversized heads', async () => {
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({ protocol: 'http:', lookup, agent })

		const early = await inspector.inspect('large-early-link.example')
		assert.equal(early.status, 'ok')
		assert.equal(early.manifest.name, 'Large Early App')
		assert.equal(early.meta.title, 'Large Early')

		const deep = await inspector.inspect('deep-head-850kb.example')
		assert.equal(deep.status, 'ok')
		assert.equal(deep.manifest.name, 'Deep Head App')
		assert.equal(deep.meta.title, 'Deep Head')

		const oversized = await inspector.inspect('oversized-head.example')
		assert.equal(oversized.status, 'fallback')
		assert.equal(oversized.reason, 'response_too_large')
	})

	test('returns graceful fallback records for missing, malformed, oversized, and SSRF-blocked manifests', async () => {
		trapHits = 0
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({ protocol: 'http:', lookup, agent })

		const noManifest = await inspector.inspect('nomanifest.example')
		assert.equal(noManifest.status, 'fallback')
		assert.equal(noManifest.reason, 'no_manifest')
		assert.equal(noManifest.meta.title, 'Plain Site')

		const badJson = await inspector.inspect('badjson.example')
		assert.equal(badJson.status, 'fallback')
		assert.equal(badJson.reason, 'invalid_manifest')

		const ssrfManifest = await inspector.inspect('ssrf-manifest.example')
		assert.equal(ssrfManifest.status, 'fallback')
		assert.equal(ssrfManifest.reason, 'blocked')
		assert.equal(trapHits, 0)

		const hugeManifest = await inspector.inspect('huge-manifest.example')
		assert.equal(hugeManifest.status, 'fallback')
		assert.equal(hugeManifest.reason, 'response_too_large')
	})

	test('coalesces concurrent requests with single-flight deduplication', async () => {
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({ protocol: 'http:', lookup, agent })
		const beforeHits = hostHits['slow-singleflight.example/'] || 0

		const results = await Promise.all(Array.from({ length: 8 }, () => inspector.inspect('slow-singleflight.example')))

		for (const result of results) {
			assert.equal(result.status, 'ok')
			assert.equal(result.manifest.name, 'Coalesced')
		}
		assert.equal((hostHits['slow-singleflight.example/'] || 0) - beforeHits, 1)
	})

	test('bounds LRU cache size, honors TTL, and enforces per-domain cooldown after eviction', async () => {
		let fakeNow = 100000
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({
			protocol: 'http:',
			lookup,
			agent,
			maxEntries: 2,
			hitTtlMs: 60000,
			domainCooldownMs: 10000,
			now: () => fakeNow
		})

		const beforeA = hostHits['cache-a.example/'] || 0
		await inspector.inspect('cache-a.example')
		await inspector.inspect('cache-a.example')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 1, 'second call should hit cache')
		assert.equal(inspector.getCacheSize(), 1)

		await inspector.inspect('cache-b.example')
		await inspector.inspect('cache-c.example')
		assert.equal(inspector.getCacheSize(), 2, 'LRU cache must never exceed maxEntries')

		// cache-a.example was evicted, and cooldown (10s) has not elapsed yet -> throttled without upstream fetch.
		const throttled = await inspector.inspect('cache-a.example')
		assert.equal(throttled.status, 'fallback')
		assert.equal(throttled.reason, 'rate_limited')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 1)

		// Advance clock past cooldown -> upstream fetch succeeds again.
		fakeNow += 15000
		const refreshed = await inspector.inspect('cache-a.example')
		assert.equal(refreshed.status, 'ok')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 2)
	})

	test('returns timeout and busy fallback records without throwing', async () => {
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({
			protocol: 'http:',
			lookup,
			agent,
			timeoutMs: 120,
			maxConcurrentFetches: 1
		})

		const timedOut = await inspector.inspect('slow-timeout.example')
		assert.equal(timedOut.status, 'fallback')
		assert.equal(timedOut.reason, 'timeout')

		const [first, second] = await Promise.all([
			inspector.inspect('slow-singleflight.example'),
			inspector.inspect('valid.example')
		])
		assert.equal(first.status, 'ok')
		assert.equal(second.status, 'fallback')
		assert.equal(second.reason, 'busy')
	})
})
