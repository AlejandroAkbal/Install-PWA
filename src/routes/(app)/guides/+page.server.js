import { SITE_ORIGIN } from '../../../lib/domain.js'

const CANONICAL_URL = `${SITE_ORIGIN}/guides`

/** @type {import('./$types').PageServerLoad} */
export function load({ setHeaders }) {
	setHeaders({ 'cache-control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400' })

	return {
		title: 'How to install a website as an app — Device guides',
		description:
			'Step-by-step guides to install any website as an app on iPhone, iPad, Android, Samsung Internet, Mac, Windows, and from inside Instagram or TikTok.',
		canonicalUrl: CANONICAL_URL,
		imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`
	}
}
