import { redirect } from '@sveltejs/kit'
import { shouldOmitTitleSuffix } from '../../../lib/data/guides.js'
import { domainFromUrlInput, SITE_ORIGIN } from '../../../lib/domain.js'

const CANONICAL_URL = `${SITE_ORIGIN}/guides`
const TITLE = 'How to install a website as an app — Device guides'
const DESCRIPTION =
	'Step-by-step guides to install any website as an app on iPhone, iPad, Android, Samsung Browser, Mac, Windows, and from inside Instagram or TikTok.'
const IMAGE_URL = `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`

/** @type {import('./$types').PageServerLoad} */
export function load({ url, setHeaders }) {
	if (url?.searchParams.has('website-url')) {
		setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex' })
		const raw = (url.searchParams.get('website-url') ?? '').trim()
		const domain = domainFromUrlInput(raw)
		if (domain) {
			throw redirect(303, `/from/${encodeURIComponent(domain)}#`)
		}

		return {
			title: TITLE,
			omitTitleSuffix: shouldOmitTitleSuffix(TITLE),
			description: DESCRIPTION,
			canonicalUrl: CANONICAL_URL,
			imageUrl: IMAGE_URL,
			noindex: true,
			urlInput: raw.slice(0, 256),
			formError: 'Enter a valid website URL, such as youtube.com or https://youtube.com'
		}
	}

	setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' })

	return {
		title: TITLE,
		omitTitleSuffix: shouldOmitTitleSuffix(TITLE),
		description: DESCRIPTION,
		canonicalUrl: CANONICAL_URL,
		imageUrl: IMAGE_URL,
		noindex: false,
		urlInput: '',
		formError: ''
	}
}
