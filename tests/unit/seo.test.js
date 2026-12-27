import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { captureUrl } from '../../src/lib/data/devices.js'
import {
	GUIDES,
	GUIDES_LAST_VERIFIED,
	POPULAR_GUIDE_DOMAINS,
	shouldOmitTitleSuffix,
	TITLE_SUFFIX
} from '../../src/lib/data/guides.js'
import { buildHomeStructuredData, SITE_ORIGIN } from '../../src/lib/domain.js'
import { load as loadFromDomain } from '../../src/routes/(app)/from/[domain]/+page.js'
import { load as loadGuidesHub } from '../../src/routes/(app)/guides/+page.server.js'
import { load as loadGuide } from '../../src/routes/(app)/guides/[slug]/+page.server.js'

const ROUTES_ROOT = path.resolve(import.meta.dirname, '../../src/routes/(app)')
const SITEMAP_PATH = path.resolve(import.meta.dirname, '../../static/sitemap.xml')

/**
 * Walk src/routes/(app) and collect every static indexable route path (no [param] segments).
 * @param {string} dir
 * @param {string} prefix
 * @returns {string[]}
 */
function findStaticIndexableRoutes(dir, prefix = '') {
	/** @type {string[]} */
	const found = []
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (entry.name.startsWith('[')) continue
			found.push(...findStaticIndexableRoutes(path.join(dir, entry.name), `${prefix}/${entry.name}`))
		} else if (entry.name === '+page.svelte') {
			found.push(prefix || '/')
		}
	}
	return found.sort()
}

test('captureUrl requests sharp 2x captures for phone and wide sizes', () => {
	assert.equal(
		captureUrl('r34.app', 'phone'),
		'https://screenshot.akbal.dev/v1/capture?width=360&height=780&scale=2&url=https://r34.app/'
	)
	assert.equal(
		captureUrl('r34.app', 'wide'),
		'https://screenshot.akbal.dev/v1/capture?width=1024&height=715&scale=2&url=https://r34.app/'
	)
})

test('buildHomeStructuredData emits valid WebSite + WebApplication with free Offer and no FAQPage/HowTo', () => {
	const raw = buildHomeStructuredData()
	assert.equal(raw.includes('<'), false)
	assert.equal(raw.includes('FAQPage'), false)
	assert.equal(raw.includes('HowTo'), false)

	const nodes = JSON.parse(raw)
	assert.equal(Array.isArray(nodes), true)

	const website = nodes.find((/** @type {any} */ n) => n['@type'] === 'WebSite')
	assert.ok(website)
	assert.equal(website.name, 'Install PWA')
	assert.deepEqual(website.alternateName, ['InstallPWA', 'installpwa.com'])
	assert.equal(website.url, `${SITE_ORIGIN}/`)

	const app = nodes.find((/** @type {any} */ n) => n['@type'] === 'WebApplication')
	assert.ok(app)
	assert.equal(app.name, 'Install PWA')
	assert.equal(app.url, `${SITE_ORIGIN}/`)
	assert.deepEqual(app.offers, { '@type': 'Offer', price: '0', priceCurrency: 'USD' })
})

test('/from/[domain] loader uses accurate description and keeps title unchanged', () => {
	const data = /** @type {any} */ (
		loadFromDomain(
			/** @type {any} */ ({
				params: { domain: 'r34.app' },
				url: new URL('https://www.installpwa.com/from/r34.app'),
				setHeaders: () => {}
			})
		)
	)
	assert.equal(data.title, 'Install the r34.app web app')
	assert.equal('omitTitleSuffix' in data, false)
	assert.equal(
		data.description,
		'How to install r34.app as an app on iPhone, iPad, Android and computer. Follow the moving picture step by step. No app store and no file to download.'
	)
	assert.equal(data.description.includes('permissions'), false)
	assert.equal(data.description.includes('take up any space'), false)
})

test('shouldOmitTitleSuffix omits " – Install PWA" only when combined title exceeds 60 characters', () => {
	assert.equal(shouldOmitTitleSuffix('Short guide'), false)
	assert.equal(shouldOmitTitleSuffix('a'.repeat(60 - TITLE_SUFFIX.length)), false)
	assert.equal(shouldOmitTitleSuffix('a'.repeat(61 - TITLE_SUFFIX.length)), true)

	const hub = /** @type {any} */ (
		loadGuidesHub(
			/** @type {any} */ ({
				url: new URL('https://www.installpwa.com/guides'),
				setHeaders: () => {}
			})
		)
	)
	assert.equal(hub.omitTitleSuffix, shouldOmitTitleSuffix(hub.title))
	assert.equal(hub.omitTitleSuffix, true)

	for (const guide of GUIDES) {
		const loaded = /** @type {any} */ (
			loadGuide(
				/** @type {any} */ ({
					params: { slug: guide.slug },
					url: new URL(`https://www.installpwa.com/guides/${guide.slug}`),
					setHeaders: () => {}
				})
			)
		)
		assert.equal(loaded.omitTitleSuffix, shouldOmitTitleSuffix(guide.title), guide.slug)
		assert.equal(loaded.omitTitleSuffix, true, `${guide.slug} title + suffix exceeds 60 chars`)
	}
})

test('sitemap.xml includes every static indexable page, every guide slug, popular domains, and clean owner sites', () => {
	const xml = fs.readFileSync(SITEMAP_PATH, 'utf8')
	const urlBlocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1])
	assert.ok(urlBlocks.length > 0)

	const locs = urlBlocks.map((block) => {
		const loc = block.match(/<loc>(.*?)<\/loc>/)?.[1]
		const lastmod = block.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]
		assert.ok(loc, `missing <loc> in ${block}`)
		assert.match(lastmod ?? '', /^\d{4}-\d{2}-\d{2}$/, `invalid <lastmod> for ${loc}`)
		assert.equal(loc.includes('?'), false, `query string not allowed in sitemap: ${loc}`)
		assert.equal(loc.startsWith(SITE_ORIGIN), true, `unexpected origin: ${loc}`)
		return loc
	})

	assert.equal(new Set(locs).size, locs.length, 'sitemap.xml must not contain duplicate <loc> entries')

	for (const routePath of findStaticIndexableRoutes(ROUTES_ROOT)) {
		const expected = routePath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${routePath}`
		assert.equal(locs.includes(expected), true, `missing static indexable route in sitemap.xml: ${expected}`)
	}

	for (const guide of GUIDES) {
		const expected = `${SITE_ORIGIN}/guides/${guide.slug}`
		assert.equal(locs.includes(expected), true, `missing guide slug in sitemap.xml: ${expected}`)
	}

	for (const domain of [...POPULAR_GUIDE_DOMAINS, 'r34.app', 'hentaiporn.app']) {
		const expected = `${SITE_ORIGIN}/from/${domain}`
		assert.equal(locs.includes(expected), true, `missing /from/ page in sitemap.xml: ${expected}`)
	}

	for (const loc of locs) {
		assert.equal(loc.includes('/api/'), false, `API route in sitemap: ${loc}`)
		assert.equal(/\/from\/[^/]+\/embed$/.test(loc), false, `noindex embed route in sitemap: ${loc}`)
	}

	assert.equal(xml.includes(`<lastmod>${GUIDES_LAST_VERIFIED}</lastmod>`), true)
	assert.doesNotMatch(xml, /pornhub|xvideos|xnxx|xhamster|rule34|sankaku|kurosearch|r-34/i)
})
