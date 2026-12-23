import { registerHooks } from 'node:module'

registerHooks({
	load(url, context, nextLoad) {
		const loaded = nextLoad(url, context)
		if (url.includes('/build/server/chunks/') && loaded.source) {
			const text = typeof loaded.source === 'string' ? loaded.source : Buffer.from(loaded.source).toString('utf8')
			if (text.includes('"Guide not found"')) {
				return {
					...loaded,
					source: text.replace(
						'throw error(404, "Guide not found")',
						'if (params.slug === "__force_500__") throw new Error("SECRET_INTERNAL_STACK_12345"); throw error(404, "Guide not found")'
					)
				}
			}
		}
		return loaded
	}
})
