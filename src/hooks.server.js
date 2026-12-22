/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const response = await resolve(event)
	if (event.locals.responseStatus && !event.isDataRequest) {
		return new Response(response.body, {
			status: event.locals.responseStatus,
			headers: response.headers
		})
	}
	return response
}
