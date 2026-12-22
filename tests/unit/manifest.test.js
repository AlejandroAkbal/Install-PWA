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

/**
 * Measure minimum process CPU time (ms) across several samples via process.cpuUsage().
 * Taking the minimum removes single-sample V8 GC/JIT spikes while preserving true algorithmic cost.
 * @param {() => void} fn
 * @param {number} [samples]
 * @returns {number}
 */
function measureMinCpuMs(fn, samples = 3) {
	let best = Infinity
	for (let i = 0; i < samples; i++) {
		const start = process.cpuUsage()
		fn()
		const delta = process.cpuUsage(start)
		const ms = (delta.user + delta.system) / 1000
		if (ms < best) best = ms
	}
	return best
}

/**
 * Repeat token to exactly targetBytes characters.
 * @param {string} token
 * @param {number} targetBytes
 * @returns {string}
 */
function repeatToBytes(token, targetBytes) {
	return token.repeat(Math.ceil(targetBytes / token.length)).slice(0, targetBytes)
}

describe('extractHtmlMeta & parseManifest', () => {
	test('extracts manifest link, largest apple-touch-icon, theme-color, title, and description', () => {
		const html = `<!doctype html>
<html>
  <head>
    <!-- <link rel="manifest" href="/ignored-comment.json"> -->
    <noscript><img src="/pixel.gif"><link rel="manifest" href="/ignored-noscript.json"></noscript>
    <template><div><link rel="manifest" href="/ignored-template.json"></div></template>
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

	test('resolves manifest and apple-touch-icon against the first <base href> while keeping HTTP Link header on pageUrl', () => {
		const rootBase = extractHtmlMeta(
			'<html><head><base target="_blank"><base href="/"><base href="/ignored/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(rootBase.manifestUrl, 'https://sample.example/m.json')
		assert.equal(rootBase.appleTouchIcon, 'https://sample.example/apple.png')

		const relativeBase = extractHtmlMeta(
			'<html><head><base href="app/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(relativeBase.manifestUrl, 'https://sample.example/en/app/m.json')
		assert.equal(relativeBase.appleTouchIcon, 'https://sample.example/en/app/apple.png')

		const emptyBaseLocksFallback = extractHtmlMeta(
			'<html><head><base href=""><base href="/ignored/"><link rel="manifest" href="m.json"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(emptyBaseLocksFallback.manifestUrl, 'https://sample.example/en/m.json')

		const ignoredContainers = extractHtmlMeta(
			'<html><head><!-- <base href="/bad1/"> --><template><base href="/bad2/"></template><noscript><base href="/bad3/"></noscript><link rel="manifest" href="m.json"></head><body><base href="/bad4/"></body></html>',
			'https://sample.example/en/home'
		)
		assert.equal(ignoredContainers.manifestUrl, 'https://sample.example/en/m.json')

		const linkHeaderIgnoresBase = extractHtmlMeta(
			'<html><head><base href="/other/"></head></html>',
			'https://sample.example/en/home',
			'<m.json>; rel="manifest"'
		)
		assert.equal(linkHeaderIgnoresBase.manifestUrl, 'https://sample.example/en/m.json')
	})

	test('falls back to HTTP Link header for manifest', () => {
		const meta = extractHtmlMeta(
			'<html><head><title>Header App</title></head></html>',
			'https://header.example/',
			'</site.webmanifest>; rel="manifest"'
		)
		assert.equal(meta.manifestUrl, 'https://header.example/site.webmanifest')
	})

	test('parses BOM-prefixed manifest, evaluates Chromium installability and web.dev recommendations, and filters unsafe icon URLs', () => {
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
		assert.equal(parsed.checks.hasName, true)
		assert.equal(parsed.checks.hasValidStartUrl, true)
		assert.equal(parsed.checks.hasExplicitId, true)
		assert.equal(parsed.checks.hasInstallableDisplay, true)
		assert.equal(parsed.checks.hasInstallableIcon, true)
		assert.equal(parsed.checks.hasMaskableIcon, true)
		assert.equal(parsed.checks.hasAppleTouchIcon, true)
		assert.equal(parsed.checks.hasNarrowScreenshot, true)
		assert.equal(parsed.checks.hasWideScreenshot, true)
		assert.equal(parsed.checks.hasRichInstallScreenshots, true)
		assert.equal(parsed.checks.installable, true)
		assert.equal(parsed.recommendations.hasIcon192, true)
		assert.equal(parsed.recommendations.hasIcon512, false, 'maskable-only 512px icon does not satisfy purpose any')
	})

	test('enforces Chromium InstallableEvaluator rules for https, start_url, name, display, and prefer_related_applications', () => {
		const htmlMeta = extractHtmlMeta('<html><head></head></html>', 'https://sample.example/')
		const validManifest = {
			name: 'Criteria App',
			start_url: '/',
			display: 'standalone',
			icons: [{ src: '/144.png', sizes: '144x144', type: 'image/png' }]
		}

		const evalManifest = (
			/** @type {Record<string, unknown>} */ data,
			manifestUrl = 'https://sample.example/manifest.json',
			pageUrl = 'https://sample.example/'
		) => {
			const res = parseManifest(JSON.stringify(data), manifestUrl, pageUrl, htmlMeta)
			if (!res) throw new Error('Expected parsed manifest')
			return res
		}

		// Non-HTTPS page fails secure origin check.
		const httpPage = evalManifest(validManifest, 'http://sample.example/manifest.json', 'http://sample.example/')
		assert.equal(httpPage.checks.https, false)
		assert.equal(httpPage.checks.installable, false)

		// Missing start_url fails Chromium has_valid_specified_start_url().
		const missingStart = evalManifest({
			name: validManifest.name,
			display: validManifest.display,
			icons: validManifest.icons
		})
		assert.equal(missingStart.checks.hasValidStartUrl, false)
		assert.equal(missingStart.manifest.startUrl, 'https://sample.example/')
		assert.equal(missingStart.checks.installable, false)

		// Cross-origin start_url (explicit or via cross-origin CDN manifest) fails.
		const crossOriginStart = evalManifest({ ...validManifest, start_url: 'https://other.example/' })
		assert.equal(crossOriginStart.checks.hasValidStartUrl, false)
		assert.equal(crossOriginStart.checks.installable, false)

		const cdnRelativeStart = evalManifest(
			{ ...validManifest, start_url: '/' },
			'https://cdn.other.example/manifest.json',
			'https://sample.example/'
		)
		assert.equal(cdnRelativeStart.checks.hasValidStartUrl, false)
		assert.equal(cdnRelativeStart.checks.installable, false)

		const cdnSameOriginStart = evalManifest(
			{ ...validManifest, start_url: 'https://sample.example/' },
			'https://cdn.other.example/manifest.json',
			'https://sample.example/'
		)
		assert.equal(cdnSameOriginStart.checks.hasValidStartUrl, true)
		assert.equal(cdnSameOriginStart.checks.installable, true)

		// Missing or whitespace/control-only name and short_name fails.
		const noName = evalManifest({ ...validManifest, name: ' \t\r\n ' })
		assert.equal(noName.checks.hasName, false)
		assert.equal(noName.checks.installable, false)

		const shortNameOnly = evalManifest({ ...validManifest, name: '', short_name: 'Short' })
		assert.equal(shortNameOnly.checks.hasName, true)
		assert.equal(shortNameOnly.checks.installable, true)

		// prefer_related_applications: true fails; false passes.
		const preferRelated = evalManifest({ ...validManifest, prefer_related_applications: true })
		assert.equal(preferRelated.manifest.preferRelatedApplications, true)
		assert.equal(preferRelated.checks.installable, false)

		const preferFalse = evalManifest({ ...validManifest, prefer_related_applications: false })
		assert.equal(preferFalse.checks.installable, true)

		// Display and display_override rules.
		const omittedDisplay = evalManifest({ ...validManifest, display: undefined })
		assert.equal(omittedDisplay.checks.hasInstallableDisplay, false)
		assert.equal(omittedDisplay.checks.installable, false)

		const enhancedInDisplay = evalManifest({ ...validManifest, display: 'window-controls-overlay' })
		assert.equal(enhancedInDisplay.checks.hasInstallableDisplay, false)
		assert.equal(enhancedInDisplay.checks.installable, false)

		const browserOverride = evalManifest({ ...validManifest, display_override: ['browser', 'standalone'] })
		assert.equal(browserOverride.checks.hasInstallableDisplay, false)
		assert.equal(browserOverride.checks.installable, false)

		const unknownThenBrowser = evalManifest({
			...validManifest,
			display_override: ['future-mode', 'browser', 'standalone']
		})
		assert.equal(unknownThenBrowser.checks.hasInstallableDisplay, false)
		assert.equal(unknownThenBrowser.checks.installable, false)

		const wcoOverride = evalManifest({
			...validManifest,
			display: 'browser',
			display_override: ['window-controls-overlay', 'browser']
		})
		assert.equal(wcoOverride.checks.hasInstallableDisplay, true)
		assert.equal(wcoOverride.checks.installable, true)

		const tabbedOverride = evalManifest({ ...validManifest, display: 'browser', display_override: ['tabbed'] })
		assert.equal(tabbedOverride.checks.hasInstallableDisplay, true)
		assert.equal(tabbedOverride.checks.installable, true)

		const unknownOverrideFallback = evalManifest({
			...validManifest,
			display: 'standalone',
			display_override: ['future-mode']
		})
		assert.equal(unknownOverrideFallback.checks.hasInstallableDisplay, true)
		assert.equal(unknownOverrideFallback.checks.installable, true)
	})

	test('enforces Chromium ManifestIconSelector rules (144px min, square, PNG/SVG/WebP, purpose any) and reports 192/512 as recommendations', () => {
		const htmlMeta = extractHtmlMeta('<html><head><title>Check</title></head></html>', 'https://sample.example/')
		const checkIcons = (/** @type {unknown[]} */ icons) => {
			const res = parseManifest(
				JSON.stringify({
					name: 'Icon App',
					start_url: '/',
					display: 'standalone',
					icons
				}),
				'https://sample.example/manifest.json',
				'https://sample.example/',
				htmlMeta
			)
			if (!res) throw new Error('Expected parsed manifest')
			return res
		}

		// 144px square PNG is installable in Chromium, with 192/512 reported as recommendations.
		const min144 = checkIcons([{ src: '/144.png', sizes: '144x144' }])
		assert.equal(min144.checks.hasInstallableIcon, true)
		assert.equal(min144.checks.installable, true)
		assert.equal(min144.recommendations.hasIcon192, false)
		assert.equal(min144.recommendations.hasIcon512, false)

		// 143px is below Chromium's 144px minimum.
		const under144 = checkIcons([{ src: '/143.png', sizes: '143x143', type: 'image/png' }])
		assert.equal(under144.checks.hasInstallableIcon, false)
		assert.equal(under144.checks.installable, false)

		// 192px-only app (like Excalidraw) is installable, recommending 512px separately.
		const only192 = checkIcons([{ src: '/192.png', sizes: '192x192', type: 'image/png' }])
		assert.equal(only192.checks.hasInstallableIcon, true)
		assert.equal(only192.checks.installable, true)
		assert.equal(only192.recommendations.hasIcon192, true)
		assert.equal(only192.recommendations.hasIcon512, false)

		// Maskable-only, monochrome-only, and unrecognized-only purposes are rejected.
		const maskableOnly = checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }])
		assert.equal(maskableOnly.checks.hasInstallableIcon, false)
		assert.equal(maskableOnly.checks.installable, false)
		assert.equal(maskableOnly.checks.hasMaskableIcon, true)
		assert.equal(maskableOnly.recommendations.hasIcon192, false)
		assert.equal(maskableOnly.recommendations.hasIcon512, false)

		const monochromeOnly = checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' }])
		assert.equal(monochromeOnly.checks.hasInstallableIcon, false)
		assert.equal(monochromeOnly.checks.installable, false)
		assert.equal(monochromeOnly.manifest.bestIcon, null)

		const unknownPurpose = checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'badge' }])
		assert.equal(unknownPurpose.manifest.icons.length, 0)
		assert.equal(unknownPurpose.checks.hasInstallableIcon, false)
		assert.equal(unknownPurpose.checks.installable, false)

		// JPEG, GIF, ICO, unknown extensionless without type, and explicit JPEG with .png extension are rejected.
		for (const badIcon of [
			{ src: '/512.jpg', sizes: '512x512' },
			{ src: '/512.jpeg', sizes: '512x512', type: 'image/jpeg' },
			{ src: '/512.png', sizes: '512x512', type: 'image/jpeg' },
			{ src: '/512.gif', sizes: '512x512', type: 'image/gif' },
			{ src: '/512.ico', sizes: '512x512' },
			{ src: '/icon-no-ext', sizes: '512x512' }
		]) {
			const res = checkIcons([badIcon])
			assert.equal(res.checks.hasInstallableIcon, false, `Expected rejected icon: ${JSON.stringify(badIcon)}`)
			assert.equal(res.checks.installable, false)
		}

		// Explicit MIME type on extensionless URL, WebP extension, and SVG with sizes="any" are accepted.
		const explicitTypeNoExt = checkIcons([{ src: '/icon?id=1', sizes: '192x192', type: 'image/png' }])
		assert.equal(explicitTypeNoExt.checks.installable, true)

		const webpByExt = checkIcons([{ src: '/icon.webp?v=2', sizes: '144x144' }])
		assert.equal(webpByExt.checks.installable, true)

		const svgAny = checkIcons([{ src: '/icon.svg', sizes: 'any' }])
		assert.equal(svgAny.checks.installable, true)
		assert.equal(svgAny.recommendations.hasIcon192, true)
		assert.equal(svgAny.recommendations.hasIcon512, true)

		const svgMissingSizes = checkIcons([{ src: '/icon.svg', type: 'image/svg+xml' }])
		assert.equal(svgMissingSizes.checks.hasInstallableIcon, false)
		assert.equal(svgMissingSizes.checks.installable, false)

		// Non-square icons are rejected; mixed list accepts only the square size.
		const nonSquare = checkIcons([{ src: '/rect.png', sizes: '512x1024', type: 'image/png' }])
		assert.equal(nonSquare.checks.hasInstallableIcon, false)
		assert.equal(nonSquare.checks.installable, false)
		assert.equal(nonSquare.recommendations.hasIcon192, false)
		assert.equal(nonSquare.recommendations.hasIcon512, false)

		const mixedSizes = checkIcons([{ src: '/mix.png', sizes: '192x192 512x1024', type: 'image/png' }])
		assert.equal(mixedSizes.checks.hasInstallableIcon, true)
		assert.equal(mixedSizes.checks.installable, true)
		assert.equal(mixedSizes.recommendations.hasIcon192, true)
		assert.equal(mixedSizes.recommendations.hasIcon512, false)
	})

	test('validates rich-install screenshot bounds alongside usable assets', () => {
		const htmlMeta = extractHtmlMeta('<html><head><title>Check</title></head></html>', 'https://sample.example/')

		const invalidShots = parseManifest(
			JSON.stringify({
				name: 'Bad Shots',
				start_url: '/',
				display: 'standalone',
				icons: [{ src: '/icons/512.png', sizes: '512x512', purpose: 'any' }],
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

		if (!invalidShots) throw new Error('Expected parsed manifest')
		assert.equal(invalidShots.checks.hasWideScreenshot, false)
		assert.equal(invalidShots.checks.hasNarrowScreenshot, false)
		assert.equal(invalidShots.checks.hasRichInstallScreenshots, false)

		const validAssets = parseManifest(
			JSON.stringify({
				name: 'Usable Assets',
				start_url: '/',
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
		assert.equal(validAssets.checks.hasInstallableIcon, true)
		assert.equal(validAssets.checks.installable, true)
		assert.equal(validAssets.recommendations.hasIcon192, true)
		assert.equal(validAssets.recommendations.hasIcon512, true)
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

	test('parses 14 hostile HTML shapes with linear CPU growth (no quadratic stalls)', () => {
		/** @type {Array<[string, (n: number) => string]>} */
		const shapes = [
			['template', (n) => repeatToBytes('<template>', n)],
			['div_a', (n) => repeatToBytes('<div a>', n)],
			['nested_mixed', (n) => `<template>${repeatToBytes('<div><span><a><b>', n - 10)}`],
			['unclosed_comment', (n) => repeatToBytes('<!--', n)],
			['unclosed_quote', (n) => `<link href="${'a'.repeat(n - 12)}`],
			['long_attr_value', (n) => `<link href="${'a'.repeat(n - 14)}">`],
			['many_attrs', (n) => `<link ${repeatToBytes('a ', n - 7)}>`],
			['link_open', (n) => repeatToBytes('<link ', n)],
			['title_open', (n) => repeatToBytes('<title ', n)],
			['svg', (n) => repeatToBytes('<svg>', n)],
			['template_svg', (n) => `<template>${repeatToBytes('<svg>', n - 10)}`],
			['script', (n) => repeatToBytes('<script>', n)],
			['entities', (n) => `<title>${repeatToBytes('&amp;', n - 7)}`],
			['invalid_entities', (n) => `<title>${repeatToBytes('&notanentity;', n - 7)}`]
		]

		const SMALL = 64 * 1024
		const LARGE = 512 * 1024 // 8x SMALL: O(N) grows <= ~8x, O(N^2) grows ~64x

		// Warm up V8 JIT on a tiny input before measuring CPU growth ratios.
		for (const [, makePayload] of shapes) {
			extractHtmlMeta(makePayload(4096), 'https://hostile.example/')
		}

		for (const [name, makePayload] of shapes) {
			const smallInput = makePayload(SMALL)
			const largeInput = makePayload(LARGE)

			const cpuSmallMs = measureMinCpuMs(() => {
				extractHtmlMeta(smallInput, 'https://hostile.example/')
			})
			const cpuLargeMs = measureMinCpuMs(() => {
				extractHtmlMeta(largeInput, 'https://hostile.example/')
			})

			// An 8x size jump must never exhibit quadratic (~64x) CPU growth.
			const allowedMs = Math.max(cpuSmallMs * 20, 40)
			assert.ok(
				cpuLargeMs <= allowedMs,
				`Hostile shape "${name}" grew super-linearly: 64KB=${cpuSmallMs.toFixed(2)}ms, 512KB=${cpuLargeMs.toFixed(2)}ms (limit ${allowedMs.toFixed(2)}ms)`
			)
		}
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

			if (host === 'base-direct.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					res.end(
						'<!doctype html><html><head><base href="/static/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>'
					)
					return
				}
				if (path === '/static/m.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					res.end(
						JSON.stringify({
							name: 'Base Direct App',
							start_url: '/',
							display: 'standalone',
							icons: [{ src: 'icons/192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
					return
				}
			}

			if (host === 'base-redirect.example') {
				if (path === '/') {
					res.writeHead(302, { location: '/en/home' })
					res.end()
					return
				}
				if (path === '/en/home') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					res.end(
						'<!doctype html><html><head><base href="/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>'
					)
					return
				}
				if (path === '/m.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					res.end(
						JSON.stringify({
							name: 'Base Redirect App',
							start_url: '/en/home',
							display: 'standalone',
							icons: [{ src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
					return
				}
			}

			if (host === 'base-ssrf.example') {
				if (path === '/') {
					res.writeHead(302, { location: '/en/home' })
					res.end()
					return
				}
				if (path === '/en/home') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					res.end(
						'<!doctype html><html><head><base href="http://127.0.0.1/"><link rel="manifest" href="m.json"></head></html>'
					)
					return
				}
			}

			if (host === 'base-ssrf-dns.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					res.end(
						'<!doctype html><html><head><base href="http://private-target.example/"><link rel="manifest" href="m.json"></head></html>'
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
					res.end(JSON.stringify({ name: 'Coalesced', start_url: '/', display: 'standalone', icons: [] }))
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
					res.end(JSON.stringify({ name: 'Large Early App', start_url: '/', display: 'standalone', icons: [] }))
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
					res.end(JSON.stringify({ name: 'Deep Head App', start_url: '/', display: 'standalone', icons: [] }))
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

	const lookup = async (/** @type {string} */ hostname) => {
		if (hostname === 'private-target.example') {
			return [{ address: '10.0.0.1', family: 4 }]
		}
		return [{ address: PUBLIC_IP, family: 4 }]
	}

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
		assert.equal(result.checks.hasValidStartUrl, true)
		assert.equal(result.checks.hasInstallableIcon, true)
		assert.equal(result.checks.hasMaskableIcon, true)
		assert.equal(result.checks.hasAppleTouchIcon, true)
		assert.equal(result.recommendations.hasIcon192, true)
		assert.equal(result.recommendations.hasIcon512, true)
	})

	test('resolves <base href> with and without redirects while enforcing SSRF checks on base-resolved URLs', async () => {
		trapHits = 0
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const inspector = createManifestInspector({ protocol: 'http:', lookup, agent })

		const direct = await inspector.inspect('base-direct.example')
		assert.equal(direct.status, 'ok')
		assert.equal(direct.manifestUrl, 'http://base-direct.example/static/m.json')
		assert.equal(direct.meta.appleTouchIcon, 'http://base-direct.example/static/apple.png')
		assert.equal(direct.manifest.icons[0].src, 'http://base-direct.example/static/icons/192.png')

		const redirected = await inspector.inspect('base-redirect.example')
		assert.equal(redirected.status, 'ok')
		assert.equal(redirected.pageUrl, 'http://base-redirect.example/en/home')
		assert.equal(redirected.manifestUrl, 'http://base-redirect.example/m.json')
		assert.equal(redirected.meta.appleTouchIcon, 'http://base-redirect.example/apple.png')
		assert.equal(redirected.manifest.icons[0].src, 'http://base-redirect.example/assets/icon-192.png')

		const ssrfLiteral = await inspector.inspect('base-ssrf.example')
		assert.equal(ssrfLiteral.status, 'fallback')
		assert.equal(ssrfLiteral.reason, 'blocked')

		const ssrfDns = await inspector.inspect('base-ssrf-dns.example')
		assert.equal(ssrfDns.status, 'fallback')
		assert.equal(ssrfDns.reason, 'blocked')
		assert.equal(trapHits, 0)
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

		const throttled = await inspector.inspect('cache-a.example')
		assert.equal(throttled.status, 'fallback')
		assert.equal(throttled.reason, 'rate_limited')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 1)

		fakeNow += 15000
		const refreshed = await inspector.inspect('cache-a.example')
		assert.equal(refreshed.status, 'ok')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 2)
	})

	test('returns timeout and busy fallback records without throwing', async () => {
		const agent = new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT })
		const timeoutInspector = createManifestInspector({
			protocol: 'http:',
			lookup,
			agent,
			timeoutMs: 120
		})

		const timedOut = await timeoutInspector.inspect('slow-timeout.example')
		assert.equal(timedOut.status, 'fallback')
		assert.equal(timedOut.reason, 'timeout')

		const busyInspector = createManifestInspector({
			protocol: 'http:',
			lookup,
			agent,
			timeoutMs: 3000,
			maxConcurrentFetches: 1
		})

		const [first, second] = await Promise.all([
			busyInspector.inspect('slow-singleflight.example'),
			busyInspector.inspect('valid.example')
		])
		assert.equal(first.status, 'ok')
		assert.equal(second.status, 'fallback')
		assert.equal(second.reason, 'busy')
	})
})
