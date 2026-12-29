import { error, redirect } from '@sveltejs/kit'
import { normalizeDomain, SITE_ORIGIN } from '../../../../lib/domain.js'

/** @type {import('./$types').PageLoad} */
export function load({ url, params, setHeaders }) {
	const domain = normalizeDomain(params.domain)

	if (!domain) {
		setHeaders({
			'cache-control': 'no-store'
		})
		error(400, 'Invalid website domain')
	}

	if (params.domain !== domain) {
		redirect(301, `/from/${domain}${url.search}`)
	}

	// Cache for 1 hour, revalidate every 24 hours
	setHeaders({
		'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
	})

	const canonicalUrl = `${SITE_ORIGIN}/from/${domain}`

	return {
		title: `Install the ${domain} web app`,
		description: `How to install ${domain} as an app on iPhone, iPad, Android and computer. Follow the moving picture step by step. No app store and no file to download.`,
		canonicalUrl,
		imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${canonicalUrl}`,
		domain
	}
}
