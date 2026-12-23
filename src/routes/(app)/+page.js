import { SITE_ORIGIN } from '../../lib/domain.js'

export const prerender = true

/** @type {import('./$types').PageLoad} */
export function load() {
	const canonicalUrl = `${SITE_ORIGIN}/`

	return {
		title: 'Install any website as an app',
		description:
			'Learn how to install any website as an app on Android, iPhone, iPad, Windows, and Mac. Simple visual instructions for your users. For free.',
		canonicalUrl,
		imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${canonicalUrl}`
	}
}
