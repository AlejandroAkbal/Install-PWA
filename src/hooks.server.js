/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const response = await resolve(event, {
		preload: ({ type, path }) =>
			type === 'js' || type === 'css' || (type === 'font' && path.includes('inter-latin-wght-normal'))
	})
	const status = event.locals.responseStatus && !event.isDataRequest ? event.locals.responseStatus : response.status
	if (status >= 400 || (event.locals.responseStatus && !event.isDataRequest)) {
		const headers = new Headers(response.headers)
		if (status >= 400) {
			headers.set('cache-control', 'no-store')
			if (!headers.has('x-robots-tag')) headers.set('x-robots-tag', 'noindex')
		}
		return new Response(response.body, { status, headers })
	}
	return response
}

/** @type {import('@sveltejs/kit').HandleServerError} */
export function handleError({ error, status, message }) {
	if (status >= 500) {
		console.error(error)
		return { message: 'Internal Error' }
	}
	return { message }
}
