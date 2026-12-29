import { error, redirect } from '@sveltejs/kit'
import { getGuideBySlug, getRelatedGuides, shouldOmitTitleSuffix } from '../../../../lib/data/guides.js'
import { domainFromUrlInput, SITE_ORIGIN } from '../../../../lib/domain.js'

/** @type {import('./$types').PageServerLoad} */
export function load({ params, url, setHeaders }) {
	const guide = getGuideBySlug(params.slug)
	if (!guide) {
		setHeaders({ 'cache-control': 'no-store' })
		throw error(404, 'Guide not found')
	}

	const canonicalUrl = `${SITE_ORIGIN}/guides/${guide.slug}`
	const imageUrl = `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${canonicalUrl}`

	if (url.searchParams.has('site')) {
		setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex' })
		const raw = (url.searchParams.get('site') ?? '').trim()
		const domain = domainFromUrlInput(raw)
		if (domain) {
			throw redirect(303, `/from/${encodeURIComponent(domain)}#`)
		}

		return {
			guide,
			relatedGuides: getRelatedGuides(guide.slug),
			title: guide.title,
			omitTitleSuffix: shouldOmitTitleSuffix(guide.title),
			description: guide.metaDescription,
			canonicalUrl,
			imageUrl,
			noindex: true,
			siteInput: raw.slice(0, 256),
			siteError: 'Enter a valid public website address, such as youtube.com or https://youtube.com.'
		}
	}

	setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' })

	return {
		guide,
		relatedGuides: getRelatedGuides(guide.slug),
		title: guide.title,
		omitTitleSuffix: shouldOmitTitleSuffix(guide.title),
		description: guide.metaDescription,
		canonicalUrl,
		imageUrl,
		noindex: false,
		siteInput: '',
		siteError: null
	}
}
