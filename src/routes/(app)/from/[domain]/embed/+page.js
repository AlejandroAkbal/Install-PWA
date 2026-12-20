import { error, redirect } from '@sveltejs/kit'
import { normalizeDomain } from '$lib/domain.js'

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
		redirect(301, `/from/${domain}/embed${url.search}`)
	}

	// Cache for 1 hour, revalidate every 24 hours
	setHeaders({
		'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
	})

	return {
		domain
	}
}
