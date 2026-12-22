import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import zlib from 'node:zlib'
import ipaddr from 'ipaddr.js'
import { normalizeDomain } from '../domain.js'

export const DEFAULT_TIMEOUT_MS = 3500
const MAX_REDIRECTS = 3
const DEFAULT_MAX_BYTES = 256 * 1024

const USER_AGENT = 'InstallPWA-Inspect/1.0 (+https://www.installpwa.com)'
const IPV4_COMPAT_DOTTED = /^::(?=\d+\.\d+\.\d+\.\d+$)/

export class SsrfError extends Error {
	/**
	 * @param {string} code
	 * @param {string} message
	 */
	constructor(code, message) {
		super(message)
		this.name = 'SsrfError'
		this.code = code
	}
}

/**
 * Returns true if the IP address is non-public, reserved, private, or unparseable.
 * Fails closed on any malformed input or scoped address.
 * @param {string} ip
 * @returns {boolean}
 */
export function isBlockedIp(ip) {
	if (typeof ip !== 'string') return true
	const trimmed = ip.trim()
	if (!trimmed || trimmed.includes('%')) return true

	const normalized = trimmed.replace(IPV4_COMPAT_DOTTED, '0:0:0:0:0:0:')

	/** @type {import('ipaddr.js').IPv4 | import('ipaddr.js').IPv6} */
	let parsed
	try {
		parsed = ipaddr.parse(normalized)
	} catch {
		return true
	}

	if (parsed instanceof ipaddr.IPv4) {
		return parsed.range() !== 'unicast'
	}

	if (parsed instanceof ipaddr.IPv6) {
		if (parsed.range() !== 'unicast') return true
		// Only 2000::/3 is globally routable IPv6 unicast.
		return (parsed.parts[0] & 0xe000) !== 0x2000
	}

	return true
}

/**
 * Validate a hop URL's scheme, port, credentials, and hostname.
 * @param {string} rawUrl
 * @returns {{ url: URL, hostname: string }}
 */
export function validateHopUrl(rawUrl) {
	/** @type {URL} */
	let url
	try {
		url = new URL(rawUrl)
	} catch {
		throw new SsrfError('INVALID_URL', 'Malformed URL')
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new SsrfError('DISALLOWED_PROTOCOL', `Disallowed protocol: ${url.protocol}`)
	}

	if (url.username || url.password) {
		throw new SsrfError('INVALID_URL', 'Credentials in URL are not allowed')
	}

	const allowedPort =
		url.port === '' ||
		(url.protocol === 'http:' && url.port === '80') ||
		(url.protocol === 'https:' && url.port === '443')
	if (!allowedPort) {
		throw new SsrfError('DISALLOWED_PORT', `Disallowed port: ${url.port}`)
	}

	const bareHost = url.hostname
		.replace(/^\[|\]$/g, '')
		.replace(/\.$/, '')
		.toLowerCase()
	if (net.isIP(bareHost) !== 0) {
		if (isBlockedIp(bareHost)) {
			throw new SsrfError('BLOCKED_IP', `Blocked IP literal: ${bareHost}`)
		}
		throw new SsrfError('DISALLOWED_HOST', 'IP literal hosts are not allowed')
	}

	const normalizedHost = normalizeDomain(bareHost)
	if (!normalizedHost) {
		throw new SsrfError('DISALLOWED_HOST', `Disallowed hostname: ${bareHost}`)
	}

	return { url, hostname: normalizedHost }
}

/**
 * @typedef {{ address: string, family: number }} LookupRecord
 * @typedef {(hostname: string, options: { all: true, verbatim: true }) => Promise<LookupRecord[]>} LookupAllFn
 */

/**
 * Resolve DNS once within remainingMs, validate every returned IP, and return the pinned record.
 * @param {string} hostname
 * @param {LookupAllFn} lookup
 * @param {number} remainingMs
 * @returns {Promise<LookupRecord>}
 */
async function resolveAndPin(hostname, lookup, remainingMs) {
	if (remainingMs <= 0) {
		throw new SsrfError('TIMEOUT', 'Request timed out before DNS lookup')
	}

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer
	/** @type {LookupRecord[]} */
	let records
	try {
		const lookupPromise = Promise.resolve(lookup(hostname, { all: true, verbatim: true }))
		const timeoutPromise = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new SsrfError('TIMEOUT', 'DNS lookup timed out')), remainingMs)
		})
		records = /** @type {LookupRecord[]} */ (await Promise.race([lookupPromise, timeoutPromise]))
	} catch (err) {
		if (err instanceof SsrfError) throw err
		throw new SsrfError('DNS_LOOKUP_FAILED', `DNS lookup failed for ${hostname}`)
	} finally {
		if (timer !== undefined) clearTimeout(timer)
	}

	if (!Array.isArray(records) || records.length === 0) {
		throw new SsrfError('DNS_LOOKUP_FAILED', `No DNS records for ${hostname}`)
	}

	for (const record of records) {
		if (!record || typeof record.address !== 'string' || isBlockedIp(record.address)) {
			throw new SsrfError('BLOCKED_IP', `Resolved to blocked IP address for ${hostname}`)
		}
	}

	const first = records[0]
	const family = first.family === 4 || first.family === 6 ? first.family : net.isIPv6(first.address) ? 6 : 4
	return { address: first.address, family }
}

/**
 * Execute a single HTTP(S) GET pinned to a pre-validated IP address.
 * @param {URL} url
 * @param {string} hostname
 * @param {LookupRecord} pinned
 * @param {{ accept: string, maxBytes: number, remainingMs: number, agent?: http.Agent | false }} opts
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }>}
 */
function requestPinned(url, hostname, pinned, opts) {
	return new Promise((resolve, reject) => {
		if (opts.remainingMs <= 0) {
			reject(new SsrfError('TIMEOUT', 'Request timed out'))
			return
		}

		const isHttps = url.protocol === 'https:'
		const transport = isHttps ? https : http

		/** @type {import('node:net').LookupFunction} */
		const pinnedLookup = (_host, lookupOpts, cb) => {
			if (lookupOpts && lookupOpts.all) {
				cb(null, [{ address: pinned.address, family: pinned.family }])
				return
			}
			cb(null, pinned.address, pinned.family)
		}

		/** @type {https.RequestOptions} */
		const reqOptions = {
			protocol: url.protocol,
			hostname,
			port: url.port ? Number(url.port) : isHttps ? 443 : 80,
			path: url.pathname + url.search,
			method: 'GET',
			lookup: pinnedLookup,
			agent: opts.agent !== undefined ? opts.agent : false,
			headers: {
				host: url.host,
				'user-agent': USER_AGENT,
				accept: opts.accept,
				'accept-encoding': 'gzip, deflate, br'
			}
		}

		if (isHttps) {
			reqOptions.servername = hostname
		}

		let settled = false
		/** @type {http.IncomingMessage | null} */
		let activeRes = null
		/** @type {import('node:stream').Readable | null} */
		let activeStream = null

		/** @param {Error} err */
		const fail = (err) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			if (activeStream && activeStream !== activeRes) activeStream.destroy()
			if (activeRes) activeRes.destroy()
			req.destroy()
			reject(err)
		}

		/** @param {{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }} result */
		const succeed = (result) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			resolve(result)
		}

		const req = transport.request(reqOptions, (res) => {
			activeRes = res
			const status = res.statusCode || 0

			if (status >= 300 && status < 400) {
				res.destroy()
				succeed({ status, headers: res.headers, body: Buffer.alloc(0) })
				return
			}

			const contentLength = res.headers['content-length']
			if (typeof contentLength === 'string') {
				const parsedLength = Number(contentLength)
				if (Number.isFinite(parsedLength) && parsedLength > opts.maxBytes) {
					fail(new SsrfError('RESPONSE_TOO_LARGE', `Response exceeds ${opts.maxBytes} bytes`))
					return
				}
			}

			res.on('aborted', () => {
				fail(new SsrfError('REQUEST_FAILED', 'Upstream response aborted'))
			})

			res.on('close', () => {
				if (!res.complete) {
					fail(new SsrfError('REQUEST_FAILED', 'Upstream response closed prematurely'))
				}
			})

			res.on('error', () => {
				fail(new SsrfError('REQUEST_FAILED', 'Upstream response error'))
			})

			const encoding = String(res.headers['content-encoding'] || '')
				.trim()
				.toLowerCase()

			/** @type {import('node:stream').Readable} */
			let stream = res
			if (encoding === 'gzip' || encoding === 'x-gzip') {
				stream = res.pipe(zlib.createGunzip())
			} else if (encoding === 'deflate') {
				stream = res.pipe(zlib.createInflate())
			} else if (encoding === 'br') {
				stream = res.pipe(zlib.createBrotliDecompress())
			}
			activeStream = stream

			if (stream !== res) {
				let rawBytes = 0
				res.on('data', (chunk) => {
					rawBytes += chunk.length
					if (rawBytes > opts.maxBytes) {
						fail(new SsrfError('RESPONSE_TOO_LARGE', `Response exceeds ${opts.maxBytes} bytes`))
					}
				})
			}

			/** @type {Buffer[]} */
			const chunks = []
			let decodedBytes = 0

			stream.on('data', (chunk) => {
				if (settled) return
				const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
				decodedBytes += buf.length
				if (decodedBytes > opts.maxBytes) {
					fail(new SsrfError('RESPONSE_TOO_LARGE', `Decoded response exceeds ${opts.maxBytes} bytes`))
					return
				}
				chunks.push(buf)
			})

			stream.on('error', () => {
				fail(new SsrfError('REQUEST_FAILED', 'Failed to read upstream response'))
			})

			stream.on('end', () => {
				succeed({ status, headers: res.headers, body: Buffer.concat(chunks) })
			})
		})

		const timer = setTimeout(() => {
			fail(new SsrfError('TIMEOUT', 'Upstream request timed out'))
		}, opts.remainingMs)

		req.on('error', () => {
			fail(new SsrfError('REQUEST_FAILED', 'Upstream connection failed'))
		})

		req.end()
	})
}

/**
 * Default Node DNS lookup returning all records verbatim.
 * @type {LookupAllFn}
 */
function defaultLookup(hostname, options) {
	return dns.lookup(hostname, options)
}

/**
 * SSRF-safe GET with DNS pinning, per-hop redirect validation, size cap, and total timeout.
 * @param {string} rawUrl
 * @param {{
 *   maxBytes?: number,
 *   timeoutMs?: number,
 *   accept?: string,
 *   lookup?: LookupAllFn,
 *   agent?: http.Agent | false
 * }} [options]
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer, finalUrl: string }>}
 */
export async function safeFetch(rawUrl, options = {}) {
	const maxBytes = options.maxBytes !== undefined ? options.maxBytes : DEFAULT_MAX_BYTES
	const timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : DEFAULT_TIMEOUT_MS
	const accept = options.accept || '*/*'
	const lookup = options.lookup || defaultLookup
	const deadline = Date.now() + timeoutMs

	/** @type {Set<string>} */
	const visited = new Set()
	let currentUrl = rawUrl

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const { url, hostname } = validateHopUrl(currentUrl)

		if (visited.has(url.href)) {
			throw new SsrfError('REDIRECT_LOOP', 'Redirect loop detected')
		}
		visited.add(url.href)

		const pinned = await resolveAndPin(hostname, lookup, deadline - Date.now())
		const res = await requestPinned(url, hostname, pinned, {
			accept,
			maxBytes,
			remainingMs: deadline - Date.now(),
			agent: options.agent
		})

		if (res.status >= 300 && res.status < 400) {
			const rawLocation = res.headers.location
			const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation
			if (!location) {
				return { status: res.status, headers: res.headers, body: res.body, finalUrl: url.href }
			}
			if (hop === MAX_REDIRECTS) {
				throw new SsrfError('TOO_MANY_REDIRECTS', `Exceeded ${MAX_REDIRECTS} redirects`)
			}
			try {
				currentUrl = new URL(location, url).href
			} catch {
				throw new SsrfError('INVALID_URL', 'Malformed redirect location')
			}
			continue
		}

		return { status: res.status, headers: res.headers, body: res.body, finalUrl: url.href }
	}

	throw new SsrfError('TOO_MANY_REDIRECTS', `Exceeded ${MAX_REDIRECTS} redirects`)
}
