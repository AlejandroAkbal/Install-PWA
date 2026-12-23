import { redirect } from '@sveltejs/kit'
import { domainFromUrlInput, SITE_ORIGIN } from '$lib/domain.js'

const CANONICAL_URL = `${SITE_ORIGIN}/`
const TITLE = 'Install any website as an app'
const DESCRIPTION =
	'Learn how to install any website as an app on Android, iPhone, iPad, Windows, and Mac. Simple visual instructions for your users. For free.'
const IMAGE_URL = `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`

/** @type {import('./$types').PageServerLoad} */
export function load({ url, setHeaders }) {
	if (url.searchParams.has('website-url')) {
		setHeaders({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex' })
		const raw = (url.searchParams.get('website-url') ?? '').trim()
		const domain = domainFromUrlInput(raw)
		if (domain) {
			throw redirect(303, `/from/${encodeURIComponent(domain)}`)
		}

		return {
			title: TITLE,
			description: DESCRIPTION,
			canonicalUrl: CANONICAL_URL,
			imageUrl: IMAGE_URL,
			noindex: true,
			urlInput: raw.slice(0, 256),
			formError: 'Enter a valid website URL, such as youtube.com or https://youtube.com'
		}
	}

	setHeaders({ 'cache-control': 'public, max-age=3600, stale-while-revalidate=86400' })

	return {
		title: TITLE,
		description: DESCRIPTION,
		canonicalUrl: CANONICAL_URL,
		imageUrl: IMAGE_URL,
		noindex: false,
		urlInput: '',
		formError: ''
	}
}
