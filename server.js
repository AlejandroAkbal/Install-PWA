import { server } from './build/index.js'

// Websites often load the embed in a sandboxed iframe, which has no origin of its own.
// The browser then only runs our scripts and fonts when they are open to every origin.
server.server.prependListener('request', (request, response) => {
	if (/^\/(_app|fonts)\//.test(request.url)) response.setHeader('access-control-allow-origin', '*')
})
