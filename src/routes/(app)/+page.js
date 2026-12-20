/** @type {import('./$types').PageLoad} */
export function load({ url, setHeaders }) {
	setHeaders({
		'cache-control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'
	})

	const canonical = new URL('/', url.origin).href

	return {
		title: 'Install any website as an app',
		description:
			'Learn how to install any website as an app on Android, iPhone, iPad, Windows, and Mac. Simple visual instructions for your users. For free.',
		imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${canonical}`
	}
}
