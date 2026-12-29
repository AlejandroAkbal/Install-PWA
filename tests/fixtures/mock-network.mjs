import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'

const FIXTURE_PUBLIC_IP = '93.184.216.34'
const FIXTURE_PORT = Number(process.env.FIXTURE_UPSTREAM_PORT || 4215)

const dnsMod = /** @type {any} */ (dns)
const origLookup = dnsMod.lookup.bind(dnsMod)
dnsMod.lookup = async (/** @type {string} */ hostname, /** @type {any} */ options) => {
	const host = String(hostname || '').toLowerCase()
	if (host === 'private-dns.example') {
		const rec = { address: '10.0.0.1', family: 4 }
		return options && options.all ? [rec] : rec
	}
	if (host === 'nxdomain.example') {
		const err = Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' })
		throw err
	}
	if (host.endsWith('.example') || host === 'xn--mnchen-3ya.de') {
		const rec = { address: FIXTURE_PUBLIC_IP, family: 4 }
		return options && options.all ? [rec] : rec
	}
	return origLookup(hostname, options)
}

const httpsMod = /** @type {any} */ (https)
const origHttpsRequest = httpsMod.request.bind(httpsMod)
httpsMod.request = (/** @type {any} */ options, /** @type {any} */ cb) => {
	const host =
		typeof options === 'object' && options ? String(options.hostname || options.host || '').toLowerCase() : ''
	if (host.endsWith('.example') || host === 'xn--mnchen-3ya.de') {
		const httpOpts = {
			...options,
			protocol: 'http:',
			hostname: '127.0.0.1',
			port: FIXTURE_PORT,
			lookup: undefined,
			servername: undefined
		}
		return http.request(httpOpts, cb)
	}
	return origHttpsRequest(options, cb)
}
