import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { after, before, describe, test } from 'node:test'
import zlib from 'node:zlib'
import {
	createHtmlHeadParser,
	createManifestInspector,
	extractHtmlMeta,
	HTML_MAX_BYTES,
	parseManifest
} from '../../src/lib/server/manifest.js'

const PUBLIC_IP = '93.184.216.34'
const SERVER_PORT = 4212
const TRAP_PORT = 4213

class ManifestTestAgent extends http.Agent {
	/** @param {{ serverPort: number, trapPort: number }} ports */
	constructor(ports) {
		super({ keepAlive: false })
		this.ports = ports
	}

	/** @param {any} options @param {(err: Error | null, socket?: any) => void} [cb] */
	createConnection(options, cb) {
		options.lookup(options.host, { all: true }, (/** @type {Error | null} */ err, /** @type {any} */ addresses) => {
			if (err) return cb?.(err)
			const first = Array.isArray(addresses) ? addresses[0] : { address: addresses }
			const targetPort = first.address === PUBLIC_IP ? this.ports.serverPort : this.ports.trapPort
			cb?.(null, net.connect({ host: '127.0.0.1', port: targetPort }))
		})
		return undefined
	}
}

/** @param {() => void} fn @param {number} [samples] */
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

/** @param {string} token @param {number} targetBytes */
const repeatToBytes = (token, targetBytes) => token.repeat(Math.ceil(targetBytes / token.length)).slice(0, targetBytes)

const EMPTY_HTML_META = extractHtmlMeta('<html><head></head></html>', 'https://sample.example/')
const VALID_MANIFEST = {
	name: 'Criteria App',
	start_url: '/',
	display: 'standalone',
	icons: [{ src: '/144.png', sizes: '144x144', type: 'image/png' }]
}

/**
 * @param {Record<string, unknown>} data
 * @param {string} [manifestUrl]
 * @param {string} [pageUrl]
 * @param {ReturnType<typeof extractHtmlMeta>} [htmlMeta]
 */
function evalManifest(
	data,
	manifestUrl = 'https://sample.example/manifest.json',
	pageUrl = 'https://sample.example/',
	htmlMeta = EMPTY_HTML_META
) {
	const res = parseManifest(JSON.stringify(data), manifestUrl, pageUrl, htmlMeta)
	if (!res) throw new Error('Expected parsed manifest')
	return res
}

describe('extractHtmlMeta & parseManifest', () => {
	test('extracts head metadata, honors first <base href>, decodes entities, and parses RFC 8288 Link headers', () => {
		const html = `\uFEFF<!doctype html>
<html>
  <head>
    <!-- <link rel="manifest" href="/ignored-comment.json"> -->
    <noscript><img src="/pixel.gif"><link rel="manifest" href="/ignored-noscript.json"></noscript>
    <template><div><link rel="manifest" href="/ignored-template.json"></div></template>
    <style>body { color: #000; }</style>
    <script>const x = "<b>ok</b>";</script>
    <title>Idea &#x1F4A1; &#8212; Code &#123;A&nbsp;B&#125; &amp;lt;ok&gt; &copy;</title>
    <meta name="description" content="Fast &mdash; reliable &apos;web&apos;&hellip; &#0;">
    <meta name="theme-color" content="#0f172a">
    <link rel="apple-touch-icon" sizes="120x120" href="/apple-120.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-180.png">
    <link href="/app.webmanifest" rel="manifest">
  </head>
  <body><link rel="manifest" href="/ignored-body.json"></body>
</html>`

		const meta = extractHtmlMeta(html, 'https://sample.example/')
		assert.equal(meta.manifestUrl, 'https://sample.example/app.webmanifest')
		assert.equal(meta.appleTouchIcon, 'https://sample.example/apple-180.png')
		assert.equal(meta.themeColor, '#0f172a')
		assert.equal(meta.title, 'Idea \u{1F4A1} \u2014 Code {A\u00a0B} &lt;ok> \u00a9')
		assert.equal(meta.description, "Fast \u2014 reliable 'web'\u2026 \uFFFD")

		const rootBase = extractHtmlMeta(
			'<html><head><base target="_blank"><base href="/"><base href="/ignored/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(rootBase.manifestUrl, 'https://sample.example/m.json')
		assert.equal(rootBase.appleTouchIcon, 'https://sample.example/apple.png')

		const relBase = extractHtmlMeta(
			'<html><head><base href="app/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(relBase.manifestUrl, 'https://sample.example/en/app/m.json')
		assert.equal(relBase.appleTouchIcon, 'https://sample.example/en/app/apple.png')

		const emptyBase = extractHtmlMeta(
			'<html><head><base href=""><base href="/ignored/"><link rel="manifest" href="m.json"></head></html>',
			'https://sample.example/en/home'
		)
		assert.equal(emptyBase.manifestUrl, 'https://sample.example/en/m.json')

		const ignoredContainers = extractHtmlMeta(
			'<html><head><!-- <base href="/b1/"> --><template><base href="/b2/"></template><noscript><base href="/b3/"></noscript><link rel="manifest" href="m.json"></head><body><base href="/b4/"></body></html>',
			'https://sample.example/en/home'
		)
		assert.equal(ignoredContainers.manifestUrl, 'https://sample.example/en/m.json')

		const linkHeader = [
			'</decoy.json>; title="; rel=manifest"; rel="preload", </style.css>; title="Main, \\"Quoted\\"; v1"; rel="stylesheet"',
			'</assets/v1,2/site.webmanifest>; title="One, Two"; rel="preload manifest"'
		]
		const fromHeader = extractHtmlMeta(
			'<html><head><base href="/other/"></head></html>',
			'https://header.example/en/home',
			linkHeader
		)
		assert.equal(fromHeader.manifestUrl, 'https://header.example/assets/v1,2/site.webmanifest')
	})

	test('ends <head> on direct text or non-whitespace entities', () => {
		const directText = extractHtmlMeta(
			'<html><head><title>Title</title>Hello<link rel="manifest" href="/late.json"></head></html>',
			'https://sample.example/'
		)
		assert.equal(directText.title, 'Title')
		assert.equal(directText.manifestUrl, null)

		const directEntity = extractHtmlMeta(
			'<html><head>&nbsp;<link rel="manifest" href="/late.json"></head></html>',
			'https://sample.example/'
		)
		assert.equal(directEntity.manifestUrl, null)

		const whitespaceOk = extractHtmlMeta(
			'<html><head> \t\r\n <link rel="manifest" href="/ok.json"></head></html>',
			'https://sample.example/'
		)
		assert.equal(whitespaceOk.manifestUrl, 'https://sample.example/ok.json')
	})

	test('respects media on theme-color and prefers light or unconditional values', () => {
		const darkThenLight = extractHtmlMeta(
			'<html><head><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#fff"></head></html>',
			'https://sample.example/'
		)
		assert.equal(darkThenLight.themeColor, '#fff')

		const darkThenUncond = extractHtmlMeta(
			'<html><head><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000"><meta name="theme-color" content="#eee"></head></html>',
			'https://sample.example/'
		)
		assert.equal(darkThenUncond.themeColor, '#eee')

		const printThenLight = extractHtmlMeta(
			'<html><head><meta name="theme-color" media="print" content="#111"><meta name="theme-color" media="screen and (prefers-color-scheme: light)" content="#222"></head></html>',
			'https://sample.example/'
		)
		assert.equal(printThenLight.themeColor, '#222')

		const notDark = extractHtmlMeta(
			'<html><head><meta name="theme-color" media="not (prefers-color-scheme: dark)" content="#333"></head></html>',
			'https://sample.example/'
		)
		assert.equal(notDark.themeColor, '#333')

		const darkOnly = extractHtmlMeta(
			'<html><head><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000"></head></html>',
			'https://sample.example/'
		)
		assert.equal(darkOnly.themeColor, null)
	})

	test('parses BOM-prefixed manifest, evaluates Chromium InstallableEvaluator rules, and keeps prefer_related_applications informational', () => {
		const htmlMeta = extractHtmlMeta(
			'<html><head><link rel="apple-touch-icon" href="/apple.png"></head></html>',
			'https://sample.example/'
		)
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
		const parsed = parseManifest(
			raw,
			'https://sample.example/manifest.webmanifest',
			'https://sample.example/',
			htmlMeta
		)
		if (!parsed) throw new Error('Expected parsed manifest')
		assert.equal(parsed.manifest.id, 'https://sample.example/app')
		assert.equal(parsed.manifest.explicitId, true)
		assert.equal(parsed.manifest.bestIcon, 'https://sample.example/icons/512-mask.png')
		assert.equal(parsed.manifest.icons.length, 2)
		assert.equal(parsed.checks.installable, true)
		assert.equal(parsed.checks.hasRichInstallScreenshots, true)
		assert.equal(parsed.recommendations.hasIcon192, true)
		assert.equal(parsed.recommendations.hasIcon512, false)

		// Non-HTTPS fails.
		assert.equal(
			evalManifest(VALID_MANIFEST, 'http://sample.example/m.json', 'http://sample.example/').checks.installable,
			false
		)

		// Missing or cross-origin start_url fails; empty and same-origin start_url pass per Chromium ManifestParser.
		assert.equal(
			evalManifest({ name: 'A', display: 'standalone', icons: VALID_MANIFEST.icons }).checks.installable,
			false
		)
		assert.equal(evalManifest({ ...VALID_MANIFEST, start_url: 'https://other.example/' }).checks.installable, false)
		assert.equal(
			evalManifest(VALID_MANIFEST, 'https://cdn.other.example/m.json', 'https://sample.example/').checks.installable,
			false
		)
		assert.equal(
			evalManifest(
				{ ...VALID_MANIFEST, start_url: 'https://sample.example/' },
				'https://cdn.other.example/m.json',
				'https://sample.example/'
			).checks.installable,
			true
		)
		const emptyStart = evalManifest(
			{ ...VALID_MANIFEST, start_url: '' },
			'https://sample.example/sub/manifest.json',
			'https://sample.example/'
		)
		assert.equal(emptyStart.checks.hasValidStartUrl, true)
		assert.equal(emptyStart.checks.installable, true)
		assert.equal(emptyStart.manifest.startUrl, 'https://sample.example/sub/manifest.json')
		assert.equal(emptyStart.manifest.scope, 'https://sample.example/sub/')

		const queryScope = evalManifest(
			{ ...VALID_MANIFEST, start_url: '/app/start', scope: '/app/?x=1#section' },
			'https://sample.example/manifest.json',
			'https://sample.example/app/'
		)
		assert.equal(queryScope.manifest.scope, 'https://sample.example/app/')

		const whitespaceStart = evalManifest(
			{ ...VALID_MANIFEST, start_url: '   ' },
			'https://sample.example/sub/manifest.json',
			'https://sample.example/'
		)
		assert.equal(whitespaceStart.checks.hasValidStartUrl, true)
		assert.equal(whitespaceStart.checks.installable, true)
		assert.equal(whitespaceStart.manifest.startUrl, 'https://sample.example/sub/manifest.json')

		const crossOriginEmptyStart = evalManifest(
			{ ...VALID_MANIFEST, start_url: '' },
			'https://cdn.other.example/m.json',
			'https://sample.example/'
		)
		assert.equal(crossOriginEmptyStart.checks.hasValidStartUrl, false)
		assert.equal(crossOriginEmptyStart.checks.installable, false)
		assert.equal(crossOriginEmptyStart.manifest.startUrl, 'https://sample.example/')

		// Empty id is still ignored (Chromium ParseId passes ignore_empty_string=true).
		const emptyId = evalManifest({ ...VALID_MANIFEST, id: '', start_url: '/app' })
		assert.equal(emptyId.checks.hasExplicitId, false)
		assert.equal(emptyId.manifest.id, 'https://sample.example/app')

		// Name / short_name rules.
		assert.equal(evalManifest({ ...VALID_MANIFEST, name: ' \t\r\n ' }).checks.installable, false)
		assert.equal(evalManifest({ ...VALID_MANIFEST, name: '', short_name: 'Short' }).checks.installable, true)

		// Chromium CheckInstallability does not reject prefer_related_applications: true (e.g. Mastodon, Spotify),
		// but AppBannerManager defers to supported related store apps per platform ("play" on Android, "chrome_web_store" on desktop).
		const preferRelated = evalManifest({ ...VALID_MANIFEST, prefer_related_applications: true })
		assert.equal(preferRelated.manifest.preferRelatedApplications, true)
		assert.equal(preferRelated.checks.installable, true)
		assert.equal(preferRelated.checks.prefersRelatedAndroidApp, false)
		assert.equal(preferRelated.checks.prefersRelatedDesktopApp, false)

		const preferRelatedPlay = evalManifest({
			...VALID_MANIFEST,
			prefer_related_applications: true,
			related_applications: [
				{
					platform: 'play',
					url: 'https://play.google.com/store/apps/details?id=com.example.app',
					id: 'com.example.app'
				},
				{ platform: 'itunes', url: 'https://apps.apple.com/app/id123' }
			]
		})
		assert.equal(preferRelatedPlay.checks.installable, true)
		assert.equal(preferRelatedPlay.checks.prefersRelatedAndroidApp, true)
		assert.equal(preferRelatedPlay.checks.prefersRelatedDesktopApp, false)
		assert.equal(preferRelatedPlay.manifest.relatedApplications.length, 2)

		// Entries missing both id and url are ignored per Chromium ManifestParser::ParseRelatedApplications.
		const preferRelatedEmptyPlay = evalManifest({
			...VALID_MANIFEST,
			prefer_related_applications: true,
			related_applications: [{ platform: 'play' }]
		})
		assert.equal(preferRelatedEmptyPlay.checks.prefersRelatedAndroidApp, false)
		assert.equal(preferRelatedEmptyPlay.manifest.relatedApplications.length, 0)

		const preferRelatedCws = evalManifest({
			...VALID_MANIFEST,
			prefer_related_applications: true,
			related_applications: [{ platform: 'chrome_web_store', id: 'abcdefghijklmnop' }]
		})
		assert.equal(preferRelatedCws.checks.prefersRelatedAndroidApp, false)
		assert.equal(preferRelatedCws.checks.prefersRelatedDesktopApp, true)

		const relatedPlayNotPreferred = evalManifest({
			...VALID_MANIFEST,
			prefer_related_applications: false,
			related_applications: [{ platform: 'play', id: 'com.example.app' }]
		})
		assert.equal(relatedPlayNotPreferred.checks.prefersRelatedAndroidApp, false)

		// Display & display_override rules.
		assert.equal(evalManifest({ ...VALID_MANIFEST, display: undefined }).checks.installable, false)
		assert.equal(evalManifest({ ...VALID_MANIFEST, display: 'window-controls-overlay' }).checks.installable, false)
		const overrideToBrowser = evalManifest({ ...VALID_MANIFEST, display_override: ['browser', 'standalone'] })
		assert.equal(overrideToBrowser.checks.installable, false)
		assert.equal(overrideToBrowser.manifest.effectiveDisplay, 'browser')
		assert.equal(
			evalManifest({ ...VALID_MANIFEST, display_override: ['future', 'browser', 'standalone'] }).checks.installable,
			false
		)
		const overrideToWco = evalManifest({
			...VALID_MANIFEST,
			display: 'browser',
			display_override: ['window-controls-overlay', 'browser']
		})
		assert.equal(overrideToWco.checks.installable, true)
		assert.equal(overrideToWco.manifest.effectiveDisplay, 'window-controls-overlay')
		assert.equal(
			evalManifest({ ...VALID_MANIFEST, display: 'browser', display_override: ['tabbed'] }).checks.installable,
			true
		)
		assert.equal(
			evalManifest({ ...VALID_MANIFEST, display: 'standalone', display_override: ['future'] }).checks.installable,
			true
		)

		// Cross-origin or invalid id falls back to start_url with explicitId=false.
		for (const badId of ['https://evil.example/id', 'javascript:alert(1)']) {
			const res = evalManifest({ ...VALID_MANIFEST, id: badId, start_url: '/start' })
			assert.equal(res.manifest.id, 'https://sample.example/start')
			assert.equal(res.checks.hasExplicitId, false)
		}
	})

	test('enforces Chromium ManifestIconSelector rules and screenshot bounds', () => {
		const checkIcons = (/** @type {unknown[]} */ icons) => evalManifest({ ...VALID_MANIFEST, icons })

		assert.equal(checkIcons([{ src: '/144.png', sizes: '144x144' }]).checks.installable, true)
		assert.equal(checkIcons([{ src: '/143.png', sizes: '143x143', type: 'image/png' }]).checks.installable, false)

		const only192 = checkIcons([{ src: '/192.png', sizes: '192x192', type: 'image/png' }])
		assert.equal(only192.checks.installable, true)
		assert.equal(only192.recommendations.hasIcon192, true)
		assert.equal(only192.recommendations.hasIcon512, false)

		assert.equal(
			checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]).checks.installable,
			false
		)
		assert.equal(
			checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' }]).checks.installable,
			false
		)
		assert.equal(
			checkIcons([{ src: '/512.png', sizes: '512x512', type: 'image/png', purpose: 'badge' }]).manifest.icons.length,
			0
		)

		for (const badIcon of [
			{ src: '/512.jpg', sizes: '512x512' },
			{ src: '/512.jpeg', sizes: '512x512', type: 'image/jpeg' },
			{ src: '/512.png', sizes: '512x512', type: 'image/jpeg' },
			{ src: '/512.gif', sizes: '512x512', type: 'image/gif' },
			{ src: '/512.ico', sizes: '512x512' },
			{ src: '/icon-no-ext', sizes: '512x512' },
			{ src: '/icon.svg', type: 'image/svg+xml' },
			{ src: '/rect.png', sizes: '512x1024', type: 'image/png' }
		]) {
			assert.equal(
				checkIcons([badIcon]).checks.installable,
				false,
				`Expected rejected icon: ${JSON.stringify(badIcon)}`
			)
		}

		assert.equal(checkIcons([{ src: '/icon?id=1', sizes: '192x192', type: 'image/png' }]).checks.installable, true)
		assert.equal(checkIcons([{ src: '/icon.webp?v=2', sizes: '144x144' }]).checks.installable, true)
		const svgAny = checkIcons([{ src: '/icon.svg', sizes: 'any' }])
		assert.equal(svgAny.checks.installable, true)
		assert.equal(svgAny.recommendations.hasIcon512, true)

		const mixedSizes = checkIcons([{ src: '/mix.png', sizes: '192x192 512x1024', type: 'image/png' }])
		assert.equal(mixedSizes.recommendations.hasIcon192, true)
		assert.equal(mixedSizes.recommendations.hasIcon512, false)

		const invalidShots = evalManifest({
			...VALID_MANIFEST,
			screenshots: [
				{ src: '/s1.png', sizes: '2x1' },
				{ src: '/s2.png', sizes: '4000x2000', form_factor: 'wide' },
				{ src: '/s3.png', sizes: '1000x320', form_factor: 'wide' },
				{ src: '/s4.png', form_factor: 'narrow' }
			]
		})
		assert.equal(invalidShots.checks.hasRichInstallScreenshots, false)
	})

	test('runs every check on full untruncated icons, sizes, screenshots, display_override, and start_url before shortening output', () => {
		const longSizes = '16x16 20x20 24x24 29x29 32x32 40x40 48x48 58x58 64x64 72x72 96x96 128x128 192x192 512x512'
		const fromLongSizes = evalManifest({
			...VALID_MANIFEST,
			icons: [{ src: '/multi.png', sizes: longSizes, type: 'image/png' }]
		})
		assert.equal(fromLongSizes.checks.hasInstallableIcon, true)
		assert.equal(fromLongSizes.checks.installable, true)
		assert.equal(fromLongSizes.recommendations.hasIcon192, true)
		assert.equal(fromLongSizes.recommendations.hasIcon512, true)
		assert.ok((fromLongSizes.manifest.icons[0].sizes || '').length <= 64)

		const manyIcons = [
			...Array.from({ length: 32 }, (_, i) => ({ src: `/small-${i}.png`, sizes: '44x44', type: 'image/png' })),
			{ src: '/big-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
		]
		const fromManyIcons = evalManifest({ ...VALID_MANIFEST, icons: manyIcons })
		assert.equal(fromManyIcons.checks.hasInstallableIcon, true)
		assert.equal(fromManyIcons.checks.hasMaskableIcon, true)
		assert.equal(fromManyIcons.checks.installable, true)
		assert.equal(fromManyIcons.recommendations.hasIcon512, true)
		assert.equal(fromManyIcons.manifest.bestIcon, 'https://sample.example/big-512.png')
		assert.equal(fromManyIcons.manifest.icons.length, 32)

		const manyShots = [
			...Array.from({ length: 16 }, (_, i) => ({ src: `/bad-${i}.png`, sizes: '10x10' })),
			{ src: '/valid-wide.png', sizes: `${'10x10 '.repeat(12)}1280x720`, form_factor: 'wide' }
		]
		const fromManyShots = evalManifest({ ...VALID_MANIFEST, screenshots: manyShots })
		assert.equal(fromManyShots.checks.hasWideScreenshot, true)
		assert.equal(fromManyShots.checks.hasRichInstallScreenshots, true)
		assert.equal(fromManyShots.manifest.screenshots.length, 16)

		const deepOverride = evalManifest({
			...VALID_MANIFEST,
			display: 'browser',
			display_override: [...Array.from({ length: 9 }, (_, i) => `future-${i}`), 'standalone']
		})
		assert.equal(deepOverride.checks.hasInstallableDisplay, true)
		assert.equal(deepOverride.checks.installable, true)
		assert.equal(deepOverride.manifest.displayOverride.length, 8)

		const longStartUrl = `https://sample.example/app?p=${'a'.repeat(600)}`
		const fromLongStart = evalManifest({ ...VALID_MANIFEST, start_url: longStartUrl })
		assert.equal(fromLongStart.checks.hasValidStartUrl, true)
		assert.equal(fromLongStart.manifest.startUrl, longStartUrl)
	})

	test('decodes non-UTF-8 HTML using Content-Type charset and BOM, falling back to UTF-8 on unknown labels', () => {
		// "価格.com" in Shift_JIS: 価 = 0x89 0xBF, 格 = 0x8A 0x69
		const sjisBytes = Buffer.concat([
			Buffer.from('<!doctype html><html><head><title>', 'ascii'),
			Buffer.from([0x89, 0xbf, 0x8a, 0x69]),
			Buffer.from('.com</title><meta name="description" content="', 'ascii'),
			Buffer.from([0x89, 0xbf, 0x8a, 0x69]),
			Buffer.from('"></head></html>', 'ascii')
		])
		const sjisMeta = extractHtmlMeta(sjisBytes, 'https://kakaku.example/', undefined, 'text/html; Charset=shift_jis')
		assert.equal(sjisMeta.title, '価格.com')
		assert.equal(sjisMeta.description, '価格')

		// Quoted parameter decoy before real charset parameter.
		const quotedDecoy = extractHtmlMeta(
			sjisBytes,
			'https://kakaku.example/',
			undefined,
			'text/html; foo="a; charset=windows-1252"; charset="shift_jis"'
		)
		assert.equal(quotedDecoy.title, '価格.com')

		// "Café — €10" in Windows-1252: é=0xE9, —=0x97, €=0x80
		const win1252Bytes = Buffer.concat([
			Buffer.from('<html><head><title>', 'ascii'),
			Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x20, 0x97, 0x20, 0x80, 0x31, 0x30]),
			Buffer.from('</title></head></html>', 'ascii')
		])
		const win1252Meta = extractHtmlMeta(
			win1252Bytes,
			'https://cafe.example/',
			undefined,
			'text/html; charset="windows-1252"'
		)
		assert.equal(win1252Meta.title, 'Café — €10')

		// Unknown or unsupported charset labels fall back to UTF-8 without throwing.
		const utf8Bytes = Buffer.from('<html><head><title>UTF-8 — 日本語</title></head></html>', 'utf8')
		for (const ct of [
			'text/html; charset=nonexistent-encoding-xyz',
			'text/html; charset=replacement',
			'text/html; mycharset=shift_jis'
		]) {
			const fallbackMeta = extractHtmlMeta(utf8Bytes, 'https://fallback.example/', undefined, ct)
			assert.equal(fallbackMeta.title, 'UTF-8 — 日本語', `Failed fallback for ${ct}`)
		}

		// BOM overrides Content-Type per WHATWG HTML spec (UTF-8 BOM and UTF-16LE BOM).
		const utf8BomBytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), utf8Bytes])
		const utf8BomMeta = extractHtmlMeta(
			utf8BomBytes,
			'https://bom.example/',
			undefined,
			'text/html; charset=windows-1252'
		)
		assert.equal(utf8BomMeta.title, 'UTF-8 — 日本語')

		const utf16LeBytes = Buffer.concat([
			Buffer.from([0xff, 0xfe]),
			Buffer.from('<html><head><title>UTF-16 日本語</title></head></html>', 'utf16le')
		])
		const utf16LeMeta = extractHtmlMeta(utf16LeBytes, 'https://bom16.example/', undefined, 'text/html')
		assert.equal(utf16LeMeta.title, 'UTF-16 日本語')
	})

	test('prescans first 1024 bytes for meta charset and http-equiv per WHATWG order without backtracking', () => {
		const sjisTitle = Buffer.from([0x89, 0xbf, 0x8a, 0x69]) // "価格" in Shift_JIS

		// <meta charset> only (no header charset).
		const metaCharsetOnly = Buffer.concat([
			Buffer.from('<!doctype html><html><head><meta charset="shift_jis"><title>', 'ascii'),
			sjisTitle,
			Buffer.from('.com</title><meta name="description" content="', 'ascii'),
			sjisTitle,
			Buffer.from('"></head></html>', 'ascii')
		])
		const fromMetaCharset = extractHtmlMeta(metaCharsetOnly, 'https://meta-charset.example/', undefined, 'text/html')
		assert.equal(fromMetaCharset.title, '価格.com')
		assert.equal(fromMetaCharset.description, '価格')

		// <meta http-equiv="Content-Type" content="..."> only, including single-quoted charset and reversed attribute order.
		const metaHttpEquivOnly = Buffer.concat([
			Buffer.from(
				'<html><head><meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS"><title>',
				'ascii'
			),
			sjisTitle,
			Buffer.from('</title></head></html>', 'ascii')
		])
		assert.equal(
			extractHtmlMeta(metaHttpEquivOnly, 'https://http-equiv.example/', undefined, 'text/html').title,
			'価格'
		)

		const metaReversedSingleQuoted = Buffer.concat([
			Buffer.from(
				'<html><head><meta content="text/html; charset=\'shift_jis\'" http-equiv="content-type"><title>',
				'ascii'
			),
			sjisTitle,
			Buffer.from('</title></head></html>', 'ascii')
		])
		assert.equal(
			extractHtmlMeta(metaReversedSingleQuoted, 'https://http-equiv2.example/', undefined, 'text/html').title,
			'価格'
		)

		// Commented-out meta tag and content without http-equiv="content-type" are ignored.
		const commentAndMissingPragma = Buffer.concat([
			Buffer.from(
				'<html><head><!-- <meta charset="windows-1252"> --><meta content="text/html; charset=windows-1252"><meta charset="shift_jis"><title>',
				'ascii'
			),
			sjisTitle,
			Buffer.from('</title></head></html>', 'ascii')
		])
		assert.equal(
			extractHtmlMeta(commentAndMissingPragma, 'https://comment-meta.example/', undefined, 'text/html').title,
			'価格'
		)

		// HTTP header charset disagrees with meta tag: header wins per WHATWG order.
		const win1252WithSjisMeta = Buffer.concat([
			Buffer.from('<html><head><meta charset="shift_jis"><title>', 'ascii'),
			Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x20, 0x97, 0x20, 0x80, 0x31, 0x30]),
			Buffer.from('</title></head></html>', 'ascii')
		])
		assert.equal(
			extractHtmlMeta(win1252WithSjisMeta, 'https://header-wins.example/', undefined, 'text/html; charset=windows-1252')
				.title,
			'Café — €10'
		)

		// Invalid/unknown header charset falls through to valid meta charset.
		assert.equal(
			extractHtmlMeta(
				metaCharsetOnly,
				'https://bad-header-meta.example/',
				undefined,
				'text/html; charset=nonexistent-xyz'
			).title,
			'価格.com'
		)

		// Meta UTF-16 maps to UTF-8 and replacement/invalid meta labels fall back to UTF-8 safely.
		const utf8WithUtf16Meta = Buffer.from(
			'<html><head><meta charset="utf-16"><title>UTF-8 — 日本語</title></head></html>',
			'utf8'
		)
		assert.equal(
			extractHtmlMeta(utf8WithUtf16Meta, 'https://meta-utf16.example/', undefined, 'text/html').title,
			'UTF-8 — 日本語'
		)
		const utf8WithReplacementMeta = Buffer.from(
			'<html><head><meta charset="replacement"><meta charset="hz-gb-2312"><title>UTF-8 — 日本語</title></head></html>',
			'utf8'
		)
		assert.equal(
			extractHtmlMeta(utf8WithReplacementMeta, 'https://meta-repl.example/', undefined, 'text/html').title,
			'UTF-8 — 日本語'
		)

		// Page shorter than 1024 bytes with no meta charset still decodes as UTF-8 without losing data.
		const shortUtf8 = Buffer.from('<html><head><title>短いページ</title></head></html>', 'utf8')
		assert.ok(shortUtf8.length < 1024)
		assert.equal(extractHtmlMeta(shortUtf8, 'https://short.example/', undefined, 'text/html').title, '短いページ')

		// Meta tag starting after byte 1024 or straddling byte 1024 is ignored (decoded as UTF-8).
		const after1024 = Buffer.from(
			`<html><head>${' '.repeat(1024)}<meta charset="shift_jis"><title>UTF-8 日本語</title></head></html>`,
			'utf8'
		)
		assert.equal(extractHtmlMeta(after1024, 'https://late-meta.example/', undefined, 'text/html').title, 'UTF-8 日本語')

		const straddlePrefix = `<html><head>${' '.repeat(1004)}`
		assert.equal(Buffer.byteLength(straddlePrefix, 'ascii'), 1016)
		const straddle1024 = Buffer.from(
			`${straddlePrefix}<meta charset="shift_jis"><title>UTF-8 Straddle 日本語</title></head></html>`,
			'utf8'
		)
		assert.equal(
			extractHtmlMeta(straddle1024, 'https://straddle-meta.example/', undefined, 'text/html').title,
			'UTF-8 Straddle 日本語'
		)

		// Hostile 1024-byte prefixes (classic regex backtracking traps & malformed tags) stay fast and bounded.
		const hostilePrefixes = [
			`<meta http-equiv="content-type" content="${'charset '.repeat(120)}">`,
			`<meta http-equiv="content-type" content="text/html; ${'charset='.repeat(120)}">`,
			`<meta ${'a="b" '.repeat(165)}>`,
			`<!--${' '.repeat(1020)}`,
			`<meta charset="${'a'.repeat(1020)}`,
			`${'>'.repeat(1024)}`
		]
		for (const prefix of hostilePrefixes) {
			const payload = Buffer.from(`${prefix}<title>Safe Title</title></head></html>`, 'utf8')
			const cpuMs = measureMinCpuMs(() =>
				extractHtmlMeta(payload, 'https://hostile-meta.example/', undefined, 'text/html')
			)
			assert.ok(cpuMs < 20, `Hostile 1024-byte prefix took ${cpuMs.toFixed(2)}ms`)
		}
	})

	test('parses hostile HTML shapes with linear CPU growth and stops early on 1.5 MB repeated manifest links (< 150 ms)', () => {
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

		for (const [, makePayload] of shapes) extractHtmlMeta(makePayload(4096), 'https://hostile.example/')

		for (const [name, makePayload] of shapes) {
			const smallInput = makePayload(64 * 1024)
			const largeInput = makePayload(512 * 1024)
			const cpuSmallMs = measureMinCpuMs(() => extractHtmlMeta(smallInput, 'https://hostile.example/'))
			const cpuLargeMs = measureMinCpuMs(() => extractHtmlMeta(largeInput, 'https://hostile.example/'))
			const allowedMs = Math.max(cpuSmallMs * 20, 40)
			assert.ok(
				cpuLargeMs <= allowedMs,
				`Hostile "${name}" grew super-linearly: 64KB=${cpuSmallMs.toFixed(2)}ms, 512KB=${cpuLargeMs.toFixed(2)}ms`
			)
		}

		// 1.5 MB repeated manifest links must stop early well under 150 ms CPU.
		const repeatedManifests = repeatToBytes('<link rel="manifest" href="/m.json">', HTML_MAX_BYTES)
		assert.equal(
			extractHtmlMeta(repeatedManifests, 'https://hostile.example/').manifestUrl,
			'https://hostile.example/m.json'
		)
		const repeatedCpuMs = measureMinCpuMs(() => {
			extractHtmlMeta(repeatedManifests, 'https://hostile.example/')
		})
		assert.ok(
			repeatedCpuMs < 150,
			`Expected < 150ms CPU on 1.5MB repeated manifest links, got ${repeatedCpuMs.toFixed(2)}ms`
		)
	})
})

describe('createManifestInspector against real local servers', () => {
	/** @type {http.Server} */
	let server
	/** @type {http.Server} */
	let trapServer
	let trapHits = 0
	let failTimeoutOnce = true
	/** @type {Record<string, number>} */
	const hostHits = {}

	before(async () => {
		server = http.createServer((req, res) => {
			const host = String(req.headers.host || '').split(':')[0]
			const path = req.url || '/'
			hostHits[`${host}${path}`] = (hostHits[`${host}${path}`] || 0) + 1

			if (['valid.example', 'cache-a.example', 'cache-b.example', 'cache-c.example'].includes(host)) {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					return res.end(
						`<!doctype html><html><head><title>${host}</title><link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/apple.png"></head><body></body></html>`
					)
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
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
				}
			}

			if (host === 'base-direct.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end(
						'<!doctype html><html><head><base href="/static/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>'
					)
				}
				if (path === '/static/m.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
							name: 'Base Direct App',
							start_url: '/',
							display: 'standalone',
							icons: [{ src: 'icons/192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
				}
			}

			if (host === 'base-redirect.example') {
				if (path === '/') {
					res.writeHead(302, { location: '/en/home' })
					return res.end()
				}
				if (path === '/en/home') {
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end(
						'<!doctype html><html><head><base href="/"><link rel="manifest" href="m.json"><link rel="apple-touch-icon" href="apple.png"></head></html>'
					)
				}
				if (path === '/m.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
							name: 'Base Redirect App',
							start_url: '/en/home',
							display: 'standalone',
							icons: [{ src: 'assets/icon-192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
				}
			}

			if (host === 'base-ssrf.example') {
				if (path === '/') {
					res.writeHead(302, { location: '/en/home' })
					return res.end()
				}
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<!doctype html><html><head><base href="http://127.0.0.1/"><link rel="manifest" href="m.json"></head></html>'
				)
			}

			if (host === 'base-ssrf-dns.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<!doctype html><html><head><base href="http://private-target.example/"><link rel="manifest" href="m.json"></head></html>'
				)
			}

			if (host === 'slow-singleflight.example') {
				if (path === '/') {
					setTimeout(() => {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
					}, 80)
					return
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				return res.end(JSON.stringify({ name: 'Coalesced', start_url: '/', display: 'standalone', icons: [] }))
			}

			if (host === 'flaky-timeout.example') {
				if (path === '/') {
					if (failTimeoutOnce) {
						failTimeoutOnce = false
						const t = setTimeout(() => {
							if (!res.destroyed) {
								res.writeHead(200, { 'content-type': 'text/html' })
								res.end('<html></html>')
							}
						}, 1500)
						t.unref()
						res.on('close', () => clearTimeout(t))
						return
					}
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end('<html><head><link rel="manifest" href="/manifest.json"></head></html>')
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				return res.end(
					JSON.stringify({
						name: 'Recovered',
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				)
			}

			if (host === 'repeated-manifest-stream.example') {
				if (path === '/') {
					const full = Buffer.from('<link rel="manifest" href="/manifest.json">'.repeat(50000))
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': String(full.length) })
					return res.end(full)
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				return res.end(JSON.stringify({ name: 'Early Stop', start_url: '/', display: 'standalone', icons: [] }))
			}

			if (host === 'desktop-only-manifest.example') {
				const ua = String(req.headers['user-agent'] || '')
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end(
						ua.includes('Mobile')
							? '<html><head><title>Mobile Shell</title></head></html>'
							: '<html><head><title>Desktop</title><link rel="manifest" href="/manifest.json"></head></html>'
					)
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				return res.end(
					JSON.stringify({
						name: 'Desktop Fallback App',
						start_url: '/',
						display: 'standalone',
						icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
					})
				)
			}

			if (host === 'shift-jis-split.example') {
				res.socket?.setNoDelay(true)
				res.writeHead(200, { 'content-type': 'text/html; Charset=shift_jis' })
				// Split Shift_JIS character 価 (0x89 0xBF) across two chunks.
				const part1 = Buffer.concat([Buffer.from('<!doctype html><html><head><title>', 'ascii'), Buffer.from([0x89])])
				const part2 = Buffer.concat([
					Buffer.from([0xbf, 0x8a, 0x69]),
					Buffer.from('.com</title><meta name="description" content="', 'ascii'),
					Buffer.from([0x89, 0xbf, 0x8a, 0x69]),
					Buffer.from('"></head></html>', 'ascii')
				])
				res.write(part1)
				setTimeout(() => res.end(part2), 15)
				return
			}

			if (host === 'windows-1252.example') {
				res.writeHead(200, { 'content-type': 'text/html; charset=windows-1252' })
				return res.end(
					Buffer.concat([
						Buffer.from('<html><head><title>', 'ascii'),
						Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x20, 0x97, 0x20, 0x80, 0x31, 0x30]),
						Buffer.from('</title></head></html>', 'ascii')
					])
				)
			}

			if (host === 'unknown-charset.example') {
				res.writeHead(200, { 'content-type': 'text/html; charset=totally-invalid-charset' })
				return res.end(Buffer.from('<html><head><title>Fallback — 日本語</title></head></html>', 'utf8'))
			}

			if (host === 'utf16-bom-split.example') {
				res.socket?.setNoDelay(true)
				res.writeHead(200, { 'content-type': 'text/html; charset=windows-1252' })
				const body = Buffer.from('<html><head><title>Split BOM 日本語</title></head></html>', 'utf16le')
				res.write(Buffer.from([0xff]))
				setTimeout(() => res.end(Buffer.concat([Buffer.from([0xfe]), body])), 15)
				return
			}

			if (host === 'meta-charset-split.example') {
				res.socket?.setNoDelay(true)
				res.writeHead(200, { 'content-type': 'text/html' })
				// Split <meta charset="shift_jis"> across chunks, plus a short (< 1024 byte) total response.
				const part1 = Buffer.from('<!doctype html><html><head><meta char', 'ascii')
				const part2 = Buffer.from('set="shift_jis"><title>', 'ascii')
				const part3 = Buffer.concat([
					Buffer.from([0x89, 0xbf, 0x8a, 0x69]),
					Buffer.from(' Split</title></head></html>', 'ascii')
				])
				res.write(part1)
				setTimeout(() => {
					res.write(part2)
					setTimeout(() => res.end(part3), 15)
				}, 15)
				return
			}

			if (host === 'meta-short-under-1024.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					Buffer.concat([
						Buffer.from(
							'<html><head><meta http-equiv="Content-Type" content="text/html; charset=Shift_JIS"><title>',
							'ascii'
						),
						Buffer.from([0x88, 0xa2, 0x95, 0x94, 0x8a, 0xb0]), // "阿部寛" in Shift_JIS
						Buffer.from('</title></head></html>', 'ascii')
					])
				)
			}

			if (host === 'slow-short-no-meta.example') {
				res.socket?.setNoDelay(true)
				res.writeHead(200, { 'content-type': 'text/html' })
				res.write(Buffer.from('<html><head><title>Slow ', 'utf8'))
				setTimeout(() => {
					res.write(Buffer.from('短い', 'utf8'))
					setTimeout(() => res.end(Buffer.from('</title></head></html>', 'utf8')), 15)
				}, 15)
				return
			}

			if (host === 'meta-header-disagree.example') {
				res.writeHead(200, { 'content-type': 'text/html; charset=windows-1252' })
				return res.end(
					Buffer.concat([
						Buffer.from('<html><head><meta charset="shift_jis"><title>', 'ascii'),
						Buffer.from([0x43, 0x61, 0x66, 0xe9]),
						Buffer.from('</title></head></html>', 'ascii')
					])
				)
			}

			if (host === 'meta-after-1024.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					Buffer.from(
						`<html><head>${' '.repeat(1024)}<meta charset="shift_jis"><title>UTF-8 After 1024 日本語</title></head></html>`,
						'utf8'
					)
				)
			}

			if (host === 'stall-single-chunk-body.example') {
				res.socket?.setNoDelay(true)
				res.writeHead(200, { 'content-type': 'text/html' })
				// One chunk enters body scanning and exceeds the 16,384-char budget, then stalls without closing.
				res.write(`<html><head></head><body>${' '.repeat(20000)}`)
				const t = setTimeout(() => {
					if (!res.destroyed) res.end('</body></html>')
				}, 1500)
				t.unref()
				res.on('close', () => clearTimeout(t))
				return
			}

			if (
				host === 'short-open-head.example' ||
				host === 'short-open-body.example' ||
				host === 'short-open-meta-decoy.example'
			) {
				if (path === '/') {
					res.socket?.setNoDelay(true)
					res.writeHead(200, { 'content-type': 'text/html' })
					if (host === 'short-open-head.example') {
						// Under 1024 bytes, no charset, connection stays open indefinitely after </head>.
						res.write(
							'<!doctype html><html><head><title>Short Open Head</title><link rel="manifest" href="/manifest.json"></head>'
						)
					} else if (host === 'short-open-body.example') {
						// Under 1024 bytes, no charset, no </head>, <body arrives in a second chunk without > and never closes.
						res.write(
							'<!doctype html><html><head><title>Short Open Body</title><link rel="manifest" href="/manifest.json">'
						)
						const t = setTimeout(() => {
							if (!res.destroyed) res.write('<body class="app"')
						}, 15)
						t.unref()
						res.on('close', () => clearTimeout(t))
					} else {
						// Decoy </head> and <body> inside comment/template/script before <meta charset="shift_jis">, never closes.
						res.write(
							Buffer.concat([
								Buffer.from(
									'<html><head><!-- </head><body> --><template><body></head></template><script>const s="</head><body>";</script><meta charset="shift_jis"><title>',
									'ascii'
								),
								Buffer.from([0x89, 0xbf, 0x8a, 0x69]),
								Buffer.from('</title><link rel="manifest" href="/manifest.json"></head>', 'ascii')
							])
						)
					}
					return
				}
				if (path === '/manifest.json') {
					res.writeHead(200, { 'content-type': 'application/manifest+json' })
					return res.end(
						JSON.stringify({
							name: `App for ${host}`,
							start_url: '/',
							display: 'standalone',
							icons: [{ src: '/192.png', sizes: '192x192', type: 'image/png' }]
						})
					)
				}
			}

			if (host === 'manifest-timeout.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
					return res.end(
						'<html><head><title>Timeout Page</title><meta name="description" content="Timeout desc"><meta name="theme-color" content="#123456"><link rel="apple-touch-icon" href="/apple-t.png"><link rel="manifest" href="/slow-manifest.json"></head></html>'
					)
				}
				const t = setTimeout(() => {
					if (!res.destroyed) {
						res.writeHead(200, { 'content-type': 'application/json' })
						res.end('{}')
					}
				}, 1500)
				t.unref()
				res.on('close', () => clearTimeout(t))
				return
			}

			if (host === 'manifest-dns-error.example') {
				res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
				return res.end(
					'<html><head><title>DNS Error Page</title><meta name="description" content="DNS desc"><meta name="theme-color" content="#654321"><link rel="apple-touch-icon" href="/apple-d.png"><link rel="manifest" href="http://nxdomain-manifest.example/manifest.json"></head></html>'
				)
			}

			if (host === 'nomanifest.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end('<html><head><title>Plain Site</title></head><body>Hello</body></html>')
			}

			if (host === 'script-manifest.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<html><head><title>Script App</title><script>const l=document.createElement("link");l.rel="manifest";l.href="/manifest.json";document.head.appendChild(l);</script></head><body><p>App</p></body></html>'
				)
			}

			if (host === 'challenge-200.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<!DOCTYPE html><html><head><title>Verify</title><script>document.forms[0].requestSubmit()</script></head><body><form hidden method="GET" action="/"><input type="hidden" name="solution" /><input type="hidden" name="js_challenge" value="1"/></form></body></html>'
				)
			}

			if (host === 'prose-challenge.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<!DOCTYPE html><html><head><title>Blog</title></head><body><p>How js_challenge forms work in browsers.</p></body></html>'
				)
			}

			if (host === 'http-error.example') {
				res.writeHead(503, { 'content-type': 'text/plain' })
				return res.end('Service Unavailable')
			}

			if (host === 'not-found-404.example') {
				res.writeHead(404, { 'content-type': 'text/html' })
				return res.end('<html><head><title>Not Found</title></head><body>404</body></html>')
			}

			if (host === 'gone-410.example') {
				res.writeHead(410, { 'content-type': 'text/html' })
				return res.end('<html><head><title>Gone</title></head><body>410</body></html>')
			}

			if (host === 'amzn-waf-retry.example') {
				const ua = String(req.headers['user-agent'] || '')
				if (ua.includes('Mobile')) {
					res.writeHead(202, { 'content-type': 'text/html', 'x-amzn-waf-action': 'challenge' })
					return res.end(
						'<html><head><title>WAF Challenge</title></head><body><div id="challenge"></div></body></html>'
					)
				}
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end(
					'<html><head><title>Real Storefront</title><link rel="apple-touch-icon" href="/real-apple.png"></head><body>Shop</body></html>'
				)
			}

			if (host === 'amzn-waf-always.example') {
				res.writeHead(202, { 'content-type': 'text/html', 'x-amzn-waf-action': 'challenge' })
				return res.end('<html><head><title>WAF Challenge</title></head><body><div id="challenge"></div></body></html>')
			}

			if (host === 'badjson.example' || host === 'huge-manifest.example') {
				if (path === '/') {
					res.writeHead(200, { 'content-type': 'text/html' })
					return res.end(
						'<html><head><title>Oversized Page</title><meta name="description" content="Oversized desc"><meta name="theme-color" content="#abcdef"><link rel="apple-touch-icon" href="/apple-h.png"><link rel="manifest" href="/manifest.json"></head></html>'
					)
				}
				res.writeHead(200, { 'content-type': 'application/json' })
				return res.end(host === 'badjson.example' ? '{not-valid-json' : `{"name":"${'a'.repeat(150 * 1024)}"}`)
			}

			if (host === 'ssrf-manifest.example') {
				res.writeHead(200, { 'content-type': 'text/html' })
				return res.end('<html><head><link rel="manifest" href="http://127.0.0.1/manifest.json"></head></html>')
			}

			if (host === 'large-early-link.example' || host === 'deep-head-850kb.example') {
				if (path === '/') {
					if (host === 'large-early-link.example') {
						const full = Buffer.from(
							`<!doctype html><html><head><title>Large Early</title><link rel="manifest" href="/manifest.json"></head><body>${'x'.repeat(2 * 1024 * 1024)}</body></html>`
						)
						res.writeHead(200, { 'content-type': 'text/html', 'content-length': String(full.length) })
						return res.end(full)
					}
					const padding = `<style>${'a{color:#000}'.repeat(67000)}</style>`
					const gzipped = zlib.gzipSync(
						Buffer.from(
							`<!doctype html><html><head><title>Deep Head</title>${padding}<link rel="manifest" href="/manifest.json"></head><body>${'y'.repeat(1024 * 1024)}</body></html>`
						)
					)
					res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' })
					return res.end(gzipped)
				}
				res.writeHead(200, { 'content-type': 'application/manifest+json' })
				return res.end(
					JSON.stringify({
						name: host === 'large-early-link.example' ? 'Large Early App' : 'Deep Head App',
						start_url: '/',
						display: 'standalone',
						icons: []
					})
				)
			}

			if (host === 'oversized-head.example') {
				const hugeHead = `<!doctype html><html><head><style>${'z'.repeat(HTML_MAX_BYTES + 64 * 1024)}</style><link rel="manifest" href="/manifest.json"></head></html>`
				res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' })
				return res.end(zlib.gzipSync(Buffer.from(hugeHead)))
			}

			if (host === 'slow-timeout.example') {
				const t = setTimeout(() => {
					if (!res.destroyed) {
						res.writeHead(200, { 'content-type': 'text/html' })
						res.end('<html></html>')
					}
				}, 1500)
				t.unref()
				res.on('close', () => clearTimeout(t))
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
		if (hostname === 'nxdomain-manifest.example') {
			const err = Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
			throw err
		}
		return hostname === 'private-target.example'
			? [{ address: '10.0.0.1', family: 4 }]
			: [{ address: PUBLIC_IP, family: 4 }]
	}

	const makeInspector = (/** @type {Record<string, unknown>} */ opts = {}) =>
		createManifestInspector({
			protocol: 'http:',
			lookup,
			agent: new ManifestTestAgent({ serverPort: SERVER_PORT, trapPort: TRAP_PORT }),
			...opts
		})

	test('fetches valid manifests and resolves <base href> while enforcing SSRF protection', async () => {
		trapHits = 0
		const inspector = makeInspector()

		const valid = await inspector.inspect('valid.example')
		assert.equal(valid.status, 'ok')
		assert.equal(valid.manifest.name, 'App for valid.example')
		assert.equal(valid.checks.hasInstallableIcon, true)
		assert.equal(valid.checks.hasAppleTouchIcon, true)
		assert.equal(valid.recommendations.hasIcon512, true)

		const direct = await inspector.inspect('base-direct.example')
		assert.equal(direct.status, 'ok')
		assert.equal(direct.manifestUrl, 'http://base-direct.example/static/m.json')
		assert.equal(direct.meta.appleTouchIcon, 'http://base-direct.example/static/apple.png')
		assert.equal(direct.manifest.icons[0].src, 'http://base-direct.example/static/icons/192.png')

		const redirected = await inspector.inspect('base-redirect.example')
		assert.equal(redirected.status, 'ok')
		assert.equal(redirected.pageUrl, 'http://base-redirect.example/en/home')
		assert.equal(redirected.manifestUrl, 'http://base-redirect.example/m.json')

		const desktopFallback = await inspector.inspect('desktop-only-manifest.example')
		assert.equal(desktopFallback.status, 'ok')
		assert.equal(desktopFallback.manifest.name, 'Desktop Fallback App')

		for (const domain of ['base-ssrf.example', 'base-ssrf-dns.example', 'ssrf-manifest.example']) {
			const res = await inspector.inspect(domain)
			assert.equal(res.status, 'fallback')
			assert.equal(res.reason, 'blocked')
			assert.equal(res.checks.installable, null)
		}
		assert.equal(trapHits, 0)
	})

	test('streams large HTML pages, stops early on repeated manifest links, and caps oversized heads', async () => {
		const inspector = makeInspector()

		const early = await inspector.inspect('large-early-link.example')
		assert.equal(early.status, 'ok')
		assert.equal(early.manifest.name, 'Large Early App')

		const deep = await inspector.inspect('deep-head-850kb.example')
		assert.equal(deep.status, 'ok')
		assert.equal(deep.manifest.name, 'Deep Head App')

		// 2.1 MB of repeated manifest links exceeds HTML_MAX_BYTES if not stopped early.
		const repeated = await inspector.inspect('repeated-manifest-stream.example')
		assert.equal(repeated.status, 'ok')
		assert.equal(repeated.manifest.name, 'Early Stop')

		const oversized = await inspector.inspect('oversized-head.example')
		assert.equal(oversized.status, 'fallback')
		assert.equal(oversized.reason, 'response_too_large')
	})

	test('decodes Shift_JIS (split multi-byte chunks), Windows-1252, UTF-16 BOM, and unknown charset over HTTP', async () => {
		const inspector = makeInspector({ domainCooldownMs: 0 })

		const sjis = await inspector.inspect('shift-jis-split.example')
		assert.equal(sjis.status, 'fallback')
		assert.equal(sjis.reason, 'no_manifest')
		assert.equal(sjis.meta.title, '価格.com')
		assert.equal(sjis.meta.description, '価格')

		const win1252 = await inspector.inspect('windows-1252.example')
		assert.equal(win1252.meta.title, 'Café — €10')

		const unknown = await inspector.inspect('unknown-charset.example')
		assert.equal(unknown.meta.title, 'Fallback — 日本語')

		const bomSplit = await inspector.inspect('utf16-bom-split.example')
		assert.equal(bomSplit.meta.title, 'Split BOM 日本語')

		const metaSplit = await inspector.inspect('meta-charset-split.example')
		assert.equal(metaSplit.meta.title, '価格 Split')

		const metaShort = await inspector.inspect('meta-short-under-1024.example')
		assert.equal(metaShort.meta.title, '阿部寛')

		const slowShort = await inspector.inspect('slow-short-no-meta.example')
		assert.equal(slowShort.meta.title, 'Slow 短い')

		const headerDisagree = await inspector.inspect('meta-header-disagree.example')
		assert.equal(headerDisagree.meta.title, 'Café')

		const after1024 = await inspector.inspect('meta-after-1024.example')
		assert.equal(after1024.meta.title, 'UTF-8 After 1024 日本語')
	})

	test('decides charset once </head> or <body arrives on short never-closing responses without timing out', async () => {
		const inspector = makeInspector({ timeoutMs: 400, domainCooldownMs: 0 })

		const shortHead = await inspector.inspect('short-open-head.example')
		assert.equal(shortHead.status, 'ok')
		assert.equal(shortHead.manifest.name, 'App for short-open-head.example')
		assert.equal(shortHead.meta.title, 'Short Open Head')

		const shortBody = await inspector.inspect('short-open-body.example')
		assert.equal(shortBody.status, 'ok')
		assert.equal(shortBody.manifest.name, 'App for short-open-body.example')
		assert.equal(shortBody.meta.title, 'Short Open Body')

		const decoyMeta = await inspector.inspect('short-open-meta-decoy.example')
		assert.equal(decoyMeta.status, 'ok')
		assert.equal(decoyMeta.manifest.name, 'App for short-open-meta-decoy.example')
		assert.equal(decoyMeta.meta.title, '価格')
	})

	test('enforces the body challenge scan budget within the transition chunk before stalling', async () => {
		// Deterministic direct parser check without socket chunking variance.
		const singleChunkParser = createHtmlHeadParser('https://stall.example/', 'text/html')
		assert.equal(singleChunkParser.write(Buffer.from(`<html><head></head><body>${' '.repeat(20000)}`)), false)
		assert.equal(singleChunkParser.finish().isBotChallenge, false)

		// Challenge input straddling the 16,384-char body boundary must classify identically across chunkings.
		const head = '<html><head></head><body>'
		const pad = ' '.repeat(16360)
		const challenge = '<form><input type="hidden" name="js_challenge" value="1"></form>'
		const fullHtml = `${head}${pad}${challenge}`

		const oneChunk = createHtmlHeadParser('https://challenge.example/', 'text/html')
		oneChunk.write(Buffer.from(fullHtml))
		assert.equal(oneChunk.finish().isBotChallenge, true)

		const splitBeforeTag = createHtmlHeadParser('https://challenge.example/', 'text/html')
		splitBeforeTag.write(Buffer.from(head))
		splitBeforeTag.write(Buffer.from(pad))
		splitBeforeTag.write(Buffer.from(challenge.slice(0, 20)))
		splitBeforeTag.write(Buffer.from(challenge.slice(20)))
		assert.equal(splitBeforeTag.finish().isBotChallenge, true)

		// Challenge starting past the 16,384-char budget must not trigger regardless of chunking.
		const pastBudgetHtml = `${head}${' '.repeat(16390)}${challenge}`
		const pastOneChunk = createHtmlHeadParser('https://late.example/', 'text/html')
		pastOneChunk.write(Buffer.from(pastBudgetHtml))
		assert.equal(pastOneChunk.finish().isBotChallenge, false)

		const pastSplit = createHtmlHeadParser('https://late.example/', 'text/html')
		pastSplit.write(Buffer.from(head))
		pastSplit.write(Buffer.from(' '.repeat(16390)))
		pastSplit.write(Buffer.from(challenge))
		assert.equal(pastSplit.finish().isBotChallenge, false)

		// Oversized challenge tag whose identifying attributes finish in budget while `>` falls past the 2,048-char tail.
		const oversizedHead = `${head}${' '.repeat(16200)}<form><input type="hidden" name="js_challenge"`
		const oversizedTail = `${' '.repeat(2300)} value="1"></form>`
		const oversizedWhole = createHtmlHeadParser('https://oversized.example/', 'text/html')
		oversizedWhole.write(Buffer.from(oversizedHead + oversizedTail))
		assert.equal(oversizedWhole.finish().isBotChallenge, true)

		const oversizedSplit = createHtmlHeadParser('https://oversized.example/', 'text/html')
		oversizedSplit.write(Buffer.from(oversizedHead + oversizedTail.slice(0, 2250)))
		oversizedSplit.write(Buffer.from(oversizedTail.slice(2250)))
		assert.equal(oversizedSplit.finish().isBotChallenge, true)

		// Required attribute finishing past the 16,384 + 2,048 bound must not trigger regardless of chunking.
		const lateAttrHead = `${head}${' '.repeat(16200)}<form><input type="hidden"${' '.repeat(2300)}`
		const lateAttrTail = ' name="js_challenge" value="1"></form>'
		const lateAttrWhole = createHtmlHeadParser('https://late-attr.example/', 'text/html')
		lateAttrWhole.write(Buffer.from(lateAttrHead + lateAttrTail))
		assert.equal(lateAttrWhole.finish().isBotChallenge, false)

		const lateAttrSplit = createHtmlHeadParser('https://late-attr.example/', 'text/html')
		lateAttrSplit.write(Buffer.from(lateAttrHead))
		lateAttrSplit.write(Buffer.from(lateAttrTail))
		assert.equal(lateAttrSplit.finish().isBotChallenge, false)

		// Entity-only body input stops at the 16,384-char budget without waiting for the 18,432-char fallback.
		const entityParser = createHtmlHeadParser('https://entities.example/', 'text/html')
		assert.equal(entityParser.write(Buffer.from(`${head}${'&amp;'.repeat(3300)}`)), false)
		assert.equal(entityParser.finish().isBotChallenge, false)

		const inspector = makeInspector({ timeoutMs: 400, domainCooldownMs: 0 })
		const res = await inspector.inspect('stall-single-chunk-body.example')
		assert.equal(res.status, 'fallback')
		assert.equal(res.reason, 'no_manifest')
	})

	test('preserves parsed page data when manifest fetch throws (timeout, DNS error, oversized manifest)', async () => {
		const inspector = makeInspector({ timeoutMs: 250, domainCooldownMs: 0 })

		const timedOut = await inspector.inspect('manifest-timeout.example')
		assert.equal(timedOut.status, 'fallback')
		assert.equal(timedOut.reason, 'timeout')
		assert.equal(timedOut.pageUrl, 'http://manifest-timeout.example/')
		assert.equal(timedOut.manifestUrl, 'http://manifest-timeout.example/slow-manifest.json')
		assert.equal(timedOut.meta.title, 'Timeout Page')
		assert.equal(timedOut.meta.description, 'Timeout desc')
		assert.equal(timedOut.meta.themeColor, '#123456')
		assert.equal(timedOut.meta.appleTouchIcon, 'http://manifest-timeout.example/apple-t.png')

		const dnsErr = await inspector.inspect('manifest-dns-error.example')
		assert.equal(dnsErr.status, 'fallback')
		assert.equal(dnsErr.reason, 'dns_error')
		assert.equal(dnsErr.pageUrl, 'http://manifest-dns-error.example/')
		assert.equal(dnsErr.manifestUrl, 'http://nxdomain-manifest.example/manifest.json')
		assert.equal(dnsErr.meta.title, 'DNS Error Page')
		assert.equal(dnsErr.meta.description, 'DNS desc')
		assert.equal(dnsErr.meta.themeColor, '#654321')
		assert.equal(dnsErr.meta.appleTouchIcon, 'http://manifest-dns-error.example/apple-d.png')

		const huge = await inspector.inspect('huge-manifest.example')
		assert.equal(huge.status, 'fallback')
		assert.equal(huge.reason, 'response_too_large')
		assert.equal(huge.pageUrl, 'http://huge-manifest.example/')
		assert.equal(huge.manifestUrl, 'http://huge-manifest.example/manifest.json')
		assert.equal(huge.meta.title, 'Oversized Page')
		assert.equal(huge.meta.description, 'Oversized desc')
		assert.equal(huge.meta.themeColor, '#abcdef')
		assert.equal(huge.meta.appleTouchIcon, 'http://huge-manifest.example/apple-h.png')
	})

	test('reports null (unknown) for installable, checks, and recommendations on all fallback records', async () => {
		const inspector = makeInspector({ timeoutMs: 120, domainCooldownMs: 0 })

		const cases = [
			['nomanifest.example', 'no_manifest'],
			['script-manifest.example', 'no_manifest'],
			['prose-challenge.example', 'no_manifest'],
			['challenge-200.example', 'bot_challenge'],
			['http-error.example', 'http_error'],
			['badjson.example', 'invalid_manifest'],
			['ssrf-manifest.example', 'blocked'],
			['huge-manifest.example', 'response_too_large'],
			['slow-timeout.example', 'timeout']
		]

		for (const [domain, expectedReason] of cases) {
			const res = await inspector.inspect(domain)
			assert.equal(res.status, 'fallback')
			assert.equal(res.reason, expectedReason)
			assert.notEqual(res.checks.installable, false)
			for (const [key, val] of Object.entries(res.checks)) {
				assert.equal(val, null, `Expected checks.${key} to be null on ${expectedReason}, got ${val}`)
			}
			assert.equal(res.recommendations.hasIcon192, null)
			assert.equal(res.recommendations.hasIcon512, null)
		}
	})

	test('coalesces concurrent requests, bounds LRU cache, and enforces per-domain cooldown', async () => {
		let fakeNow = 100000
		const inspector = makeInspector({ maxEntries: 2, hitTtlMs: 60000, domainCooldownMs: 10000, now: () => fakeNow })

		const beforeSf = hostHits['slow-singleflight.example/'] || 0
		const sfResults = await Promise.all(Array.from({ length: 8 }, () => inspector.inspect('slow-singleflight.example')))
		for (const r of sfResults) assert.equal(r.status, 'ok')
		assert.equal((hostHits['slow-singleflight.example/'] || 0) - beforeSf, 1)

		const beforeA = hostHits['cache-a.example/'] || 0
		await inspector.inspect('cache-a.example')
		await inspector.inspect('cache-a.example')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 1)
		assert.ok(inspector.getCached('cache-a.example'))

		await inspector.inspect('cache-b.example')
		await inspector.inspect('cache-c.example')
		assert.equal(inspector.getCacheSize(), 2)

		const throttled = await inspector.inspect('cache-a.example')
		assert.equal(throttled.status, 'fallback')
		assert.equal(throttled.reason, 'rate_limited')

		fakeNow += 15000
		const refreshed = await inspector.inspect('cache-a.example')
		assert.equal(refreshed.status, 'ok')
		assert.equal((hostHits['cache-a.example/'] || 0) - beforeA, 2)

		// Busy cap returns fallback without throwing.
		const busyInspector = makeInspector({ timeoutMs: 3000, maxConcurrentFetches: 1 })
		const [first, second] = await Promise.all([
			busyInspector.inspect('slow-singleflight.example'),
			busyInspector.inspect('valid.example')
		])
		assert.equal(first.status, 'ok')
		assert.equal(second.status, 'fallback')
		assert.equal(second.reason, 'busy')
	})

	test('treats x-amzn-waf-action: challenge on HTTP 202 as a bot challenge so retry result is used', async () => {
		const inspector = makeInspector({ domainCooldownMs: 0 })

		const retried = await inspector.inspect('amzn-waf-retry.example')
		assert.equal(retried.status, 'fallback')
		assert.equal(retried.reason, 'no_manifest')
		assert.equal(retried.meta.title, 'Real Storefront')
		assert.equal(retried.meta.appleTouchIcon, 'http://amzn-waf-retry.example/real-apple.png')

		const alwaysChallenged = await inspector.inspect('amzn-waf-always.example')
		assert.equal(alwaysChallenged.status, 'fallback')
		assert.equal(alwaysChallenged.reason, 'bot_challenge')
	})

	test('preserves HTTP status on http_error fallback records (404, 410, 503)', async () => {
		const inspector = makeInspector({ domainCooldownMs: 0 })

		for (const [domain, status] of [
			['not-found-404.example', 404],
			['gone-410.example', 410],
			['http-error.example', 503]
		]) {
			const res = await inspector.inspect(/** @type {string} */ (domain))
			assert.equal(res.status, 'fallback')
			assert.equal(res.reason, 'http_error')
			assert.equal(res.httpStatus, status)
		}
	})

	test('does not cache timeout failures so a subsequent retry succeeds', async () => {
		failTimeoutOnce = true
		const retryInspector = makeInspector({ timeoutMs: 120, domainCooldownMs: 0 })
		const firstAttempt = await retryInspector.inspect('flaky-timeout.example')
		assert.equal(firstAttempt.status, 'fallback')
		assert.equal(firstAttempt.reason, 'timeout')
		assert.equal(retryInspector.getCacheSize(), 0)

		const secondAttempt = await retryInspector.inspect('flaky-timeout.example')
		assert.equal(secondAttempt.status, 'ok')
		assert.equal(secondAttempt.manifest.name, 'Recovered')
	})

	test('maps pending DNS lookup cap to busy without caching it', async () => {
		/** @type {Array<() => void>} */
		const releases = []
		const stalledLookup = () =>
			new Promise((resolve) => {
				releases.push(() => resolve([{ address: PUBLIC_IP, family: 4 }]))
			})
		const stalledInspector = makeInspector({ lookup: stalledLookup, timeoutMs: 15, domainCooldownMs: 0 })
		try {
			let sawBusy = false
			for (let i = 0; i < 20; i++) {
				const res = await stalledInspector.inspect(`stalled-dns-${i}.example`)
				assert.equal(res.status, 'fallback')
				if (res.reason === 'busy') {
					sawBusy = true
					break
				}
				assert.equal(res.reason, 'timeout')
			}
			assert.equal(sawBusy, true)
			assert.equal(stalledInspector.getCacheSize(), 0)
		} finally {
			for (const release of releases) release()
			await new Promise((resolve) => setTimeout(resolve, 10))
		}
		const recovered = await makeInspector({ domainCooldownMs: 0 }).inspect('valid.example')
		assert.equal(recovered.status, 'ok')
	})
})
