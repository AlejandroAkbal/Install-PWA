import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import zlib from 'node:zlib'
import ipaddr from 'ipaddr.js'
import { normalizeDomain } from '../domain.js'

export const DEFAULT_TIMEOUT_MS = 7500
const MAX_REDIRECTS = 3
const MAX_CONNECT_ATTEMPTS = 4
const MAX_CONNECT_TIMEOUT_MS = 2000
const DEFAULT_MAX_BYTES = 256 * 1024
const ZLIB_CHUNK_SIZE = 16 * 1024
const MAX_PENDING_LOOKUPS = 16
let pendingLookups = 0

export const MOBILE_USER_AGENT =
	'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; InstallPWA-Inspect/1.0; +https://www.installpwa.com/)'
export const BOT_USER_AGENT = 'InstallPWA-Inspect/1.0 (+https://www.installpwa.com/)'

const IPV4_COMPAT_DOTTED = /^::(?=\d+\.\d+\.\d+\.\d+$)/
const FALLBACK_CONNECT_ERROR_CODES = new Set(['ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT'])

export class SsrfError extends Error {
	/** @param {string} code @param {string} message */
	constructor(code, message) {
		super(message)
		this.name = 'SsrfError'
		this.code = code
	}
}

class RetryableConnectError extends Error {
	/** @param {SsrfError} ssrfError */
	constructor(ssrfError) {
		super(ssrfError.message)
		this.ssrfError = ssrfError
	}
}

/** @param {unknown} err @returns {string | null} */
function getErrorCode(err) {
	if (!err || typeof err !== 'object') return null
	const withCode = /** @type {{ code?: unknown, errors?: unknown[] }} */ (err)
	if (typeof withCode.code === 'string') return withCode.code
	if (Array.isArray(withCode.errors)) {
		for (const nested of withCode.errors) {
			const code = getErrorCode(nested)
			if (code) return code
		}
	}
	return null
}

/**
 * Returns true if the IP address is non-public, reserved, private, scoped, or unparseable.
 * @param {string} ip
 * @returns {boolean}
 */
export function isBlockedIp(ip) {
	if (typeof ip !== 'string') return true
	const trimmed = ip.trim()
	if (!trimmed || trimmed.includes('%')) return true

	/** @type {import('ipaddr.js').IPv4 | import('ipaddr.js').IPv6} */
	let parsed
	try {
		parsed = ipaddr.parse(trimmed.replace(IPV4_COMPAT_DOTTED, '0:0:0:0:0:0:'))
	} catch {
		return true
	}

	if (parsed instanceof ipaddr.IPv4) return parsed.range() !== 'unicast'
	if (parsed instanceof ipaddr.IPv6) {
		// Only 2000::/3 is globally routable IPv6 unicast.
		return parsed.range() !== 'unicast' || (parsed.parts[0] & 0xe000) !== 0x2000
	}
	return true
}

/**
 * Validate a hop URL's scheme, credentials, port, and hostname.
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
		throw isBlockedIp(bareHost)
			? new SsrfError('BLOCKED_IP', `Blocked IP literal: ${bareHost}`)
			: new SsrfError('DISALLOWED_HOST', 'IP literal hosts are not allowed')
	}

	const hostname = normalizeDomain(bareHost)
	if (!hostname) throw new SsrfError('DISALLOWED_HOST', `Disallowed hostname: ${bareHost}`)
	return { url, hostname }
}

/**
 * @typedef {{ address: string, family: number }} LookupRecord
 * @typedef {(hostname: string, options: { all: true, verbatim: true }) => Promise<LookupRecord[]>} LookupAllFn
 * @typedef {(chunk: Buffer, meta: { status: number, headers: http.IncomingHttpHeaders, finalUrl: string }) => boolean | void} OnChunkFn
 */

/**
 * Resolve DNS once within remainingMs and validate every returned IP.
 * @param {string} hostname
 * @param {LookupAllFn} lookup
 * @param {number} remainingMs
 * @returns {Promise<LookupRecord[]>}
 */
async function resolveAndPin(hostname, lookup, remainingMs) {
	if (remainingMs <= 0) throw new SsrfError('TIMEOUT', 'Request timed out before DNS lookup')

	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer
	/** @type {LookupRecord[]} */
	let records
	try {
		const timeout = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new SsrfError('TIMEOUT', 'DNS lookup timed out')), remainingMs)
		})
		if (pendingLookups >= MAX_PENDING_LOOKUPS) {
			throw new SsrfError('TOO_MANY_PENDING_LOOKUPS', 'Too many pending DNS lookups')
		}
		pendingLookups++
		const pending = Promise.resolve()
			.then(() => lookup(hostname, { all: true, verbatim: true }))
			.finally(() => {
				pendingLookups--
			})
		pending.catch(() => {})
		records = /** @type {LookupRecord[]} */ (await Promise.race([pending, timeout]))
	} catch (err) {
		if (err instanceof SsrfError) throw err
		throw new SsrfError('DNS_LOOKUP_FAILED', `DNS lookup failed for ${hostname}`)
	} finally {
		if (timer !== undefined) clearTimeout(timer)
	}

	if (!Array.isArray(records) || records.length === 0) {
		throw new SsrfError('DNS_LOOKUP_FAILED', `No DNS records for ${hostname}`)
	}

	/** @type {LookupRecord[]} */
	const validated = []
	/** @type {Set<string>} */
	const seen = new Set()
	for (const record of records) {
		if (!record || typeof record.address !== 'string' || isBlockedIp(record.address)) {
			throw new SsrfError('BLOCKED_IP', `Resolved to blocked IP address for ${hostname}`)
		}
		const address = record.address.trim()
		if (seen.has(address)) continue
		seen.add(address)
		const family = record.family === 4 || record.family === 6 ? record.family : net.isIPv6(address) ? 6 : 4
		validated.push({ address, family })
	}
	return validated
}

/**
 * Execute a single HTTP(S) GET pinned to a pre-validated IP address.
 * @param {URL} url
 * @param {string} hostname
 * @param {LookupRecord} pinned
 * @param {{ accept: string, userAgent: string, maxBytes: number, remainingMs: number, connectTimeoutMs?: number, agent?: http.Agent | false, onChunk?: OnChunkFn }} opts
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }>}
 */
function requestPinned(url, hostname, pinned, opts) {
	return new Promise((resolve, reject) => {
		if (opts.remainingMs <= 0) {
			reject(new SsrfError('TIMEOUT', 'Request timed out'))
			return
		}

		const isHttps = url.protocol === 'https:'
		/** @type {import('node:net').LookupFunction} */
		const pinnedLookup = (_host, lookupOpts, cb) => {
			if (lookupOpts && lookupOpts.all) cb(null, [{ address: pinned.address, family: pinned.family }])
			else cb(null, pinned.address, pinned.family)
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
				'user-agent': opts.userAgent,
				accept: opts.accept,
				'accept-encoding': 'gzip, deflate, br'
			}
		}
		if (isHttps) reqOptions.servername = hostname

		let settled = false
		/** @type {http.IncomingMessage | null} */
		let activeRes = null
		/** @type {import('node:stream').Readable | null} */
		let activeStream = null
		/** @type {ReturnType<typeof setTimeout> | undefined} */
		let connectTimer

		const clearConnectTimer = () => {
			if (connectTimer !== undefined) {
				clearTimeout(connectTimer)
				connectTimer = undefined
			}
		}

		const cleanupStreams = () => {
			if (activeRes && activeStream && activeStream !== activeRes) activeRes.unpipe()
			if (activeStream && activeStream !== activeRes) activeStream.destroy()
			if (activeRes) activeRes.destroy()
			req.destroy()
		}

		/** @param {Error} err */
		const fail = (err) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			clearConnectTimer()
			cleanupStreams()
			reject(err)
		}

		/** @param {{ status: number, headers: http.IncomingHttpHeaders, body: Buffer }} result @param {boolean} [closeEarly] */
		const succeed = (result, closeEarly = false) => {
			if (settled) return
			settled = true
			clearTimeout(timer)
			clearConnectTimer()
			if (closeEarly) cleanupStreams()
			resolve(result)
		}

		const req = (isHttps ? https : http).request(reqOptions, (res) => {
			clearConnectTimer()
			activeRes = res
			const status = res.statusCode || 0

			if ((status >= 300 && status < 400) || (opts.onChunk && (status < 200 || status >= 400))) {
				succeed({ status, headers: res.headers, body: Buffer.alloc(0) }, true)
				return
			}

			if (!opts.onChunk) {
				const parsedLength = Number(res.headers['content-length'])
				if (
					typeof res.headers['content-length'] === 'string' &&
					Number.isFinite(parsedLength) &&
					parsedLength > opts.maxBytes
				) {
					fail(new SsrfError('RESPONSE_TOO_LARGE', `Response exceeds ${opts.maxBytes} bytes`))
					return
				}
			}

			res.on('aborted', () => fail(new SsrfError('REQUEST_FAILED', 'Upstream response aborted')))
			res.on('close', () => {
				if (!res.complete) fail(new SsrfError('REQUEST_FAILED', 'Upstream response closed prematurely'))
			})
			res.on('error', () => fail(new SsrfError('REQUEST_FAILED', 'Upstream response error')))

			const encoding = String(res.headers['content-encoding'] || '')
				.trim()
				.toLowerCase()
			/** @type {import('node:stream').Readable} */
			let stream = res
			if (encoding === 'gzip' || encoding === 'x-gzip')
				stream = res.pipe(zlib.createGunzip({ chunkSize: ZLIB_CHUNK_SIZE }))
			else if (encoding === 'deflate') stream = res.pipe(zlib.createInflate({ chunkSize: ZLIB_CHUNK_SIZE }))
			else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress({ chunkSize: ZLIB_CHUNK_SIZE }))
			activeStream = stream

			if (stream !== res) {
				let rawBytes = 0
				res.on('data', (chunk) => {
					if (settled) return
					rawBytes += chunk.length
					if (rawBytes > opts.maxBytes)
						fail(new SsrfError('RESPONSE_TOO_LARGE', `Response exceeds ${opts.maxBytes} bytes`))
				})
			}

			/** @type {Buffer[]} */
			const chunks = []
			let decodedBytes = 0

			stream.on('data', (chunk) => {
				if (settled) return
				const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
				const prevDecoded = decodedBytes
				decodedBytes += buf.length
				if (opts.onChunk) {
					const exceeded = decodedBytes > opts.maxBytes
					const slice = exceeded ? buf.subarray(0, Math.max(0, opts.maxBytes - prevDecoded)) : buf
					try {
						if (
							slice.length > 0 &&
							opts.onChunk(slice, { status, headers: res.headers, finalUrl: url.href }) === false
						) {
							succeed({ status, headers: res.headers, body: Buffer.alloc(0) }, true)
							return
						}
					} catch {
						fail(new SsrfError('REQUEST_FAILED', 'Failed to process upstream response'))
						return
					}
					if (exceeded) fail(new SsrfError('RESPONSE_TOO_LARGE', `Decoded response exceeds ${opts.maxBytes} bytes`))
					return
				}
				if (decodedBytes > opts.maxBytes) {
					fail(new SsrfError('RESPONSE_TOO_LARGE', `Decoded response exceeds ${opts.maxBytes} bytes`))
					return
				}
				chunks.push(buf)
			})

			stream.on('error', () => fail(new SsrfError('REQUEST_FAILED', 'Failed to read upstream response')))
			stream.on('end', () =>
				succeed({ status, headers: res.headers, body: opts.onChunk ? Buffer.alloc(0) : Buffer.concat(chunks) })
			)
		})

		const timer = setTimeout(() => fail(new SsrfError('TIMEOUT', 'Upstream request timed out')), opts.remainingMs)

		if (opts.connectTimeoutMs !== undefined && opts.connectTimeoutMs < opts.remainingMs) {
			connectTimer = setTimeout(() => {
				if (!activeRes) fail(new RetryableConnectError(new SsrfError('TIMEOUT', 'Upstream connection timed out')))
			}, opts.connectTimeoutMs)
			req.on('socket', (socket) => {
				if (!socket.connecting) clearConnectTimer()
				else socket.once('connect', clearConnectTimer)
			})
		}

		req.on('error', (err) => {
			const code = getErrorCode(err)
			if (!activeRes && code && FALLBACK_CONNECT_ERROR_CODES.has(code)) {
				fail(
					new RetryableConnectError(
						new SsrfError(code === 'ETIMEDOUT' ? 'TIMEOUT' : 'REQUEST_FAILED', 'Upstream connection failed')
					)
				)
				return
			}
			fail(new SsrfError('REQUEST_FAILED', 'Upstream connection failed'))
		})

		req.end()
	})
}

/** @param {LookupRecord[]} records @returns {LookupRecord[]} */
function selectConnectCandidates(records) {
	if (records.length <= MAX_CONNECT_ATTEMPTS) return records
	const selected = records.slice(0, MAX_CONNECT_ATTEMPTS)
	const firstFamily = selected[0].family
	if (!selected.some((r) => r.family !== firstFamily)) {
		const alt = records.find((r) => r.family !== firstFamily)
		if (alt) selected[selected.length - 1] = alt
	}
	return selected
}

/**
 * Try up to MAX_CONNECT_ATTEMPTS validated DNS records in order on connection-level failures within deadline.
 * @param {URL} url
 * @param {string} hostname
 * @param {LookupRecord[]} pinnedRecords
 * @param {{ accept: string, userAgent: string, maxBytes: number, deadline: number, agent?: http.Agent | false, onChunk?: OnChunkFn }} opts
 */
async function requestWithFallback(url, hostname, pinnedRecords, opts) {
	const candidates = selectConnectCandidates(pinnedRecords)
	/** @type {SsrfError | null} */
	let lastError = null

	for (let i = 0; i < candidates.length; i++) {
		const remainingMs = opts.deadline - Date.now()
		if (remainingMs <= 0) throw new SsrfError('TIMEOUT', 'Upstream request timed out')

		const remainingCount = candidates.length - i
		const connectTimeoutMs =
			remainingCount > 1
				? Math.max(1, Math.min(MAX_CONNECT_TIMEOUT_MS, Math.floor(remainingMs / remainingCount)))
				: undefined

		try {
			return await requestPinned(url, hostname, candidates[i], {
				accept: opts.accept,
				userAgent: opts.userAgent,
				maxBytes: opts.maxBytes,
				remainingMs,
				connectTimeoutMs,
				agent: opts.agent,
				onChunk: opts.onChunk
			})
		} catch (err) {
			if (err instanceof RetryableConnectError) {
				lastError = err.ssrfError
				continue
			}
			throw err
		}
	}

	throw lastError || new SsrfError('REQUEST_FAILED', 'Upstream connection failed')
}

/**
 * SSRF-safe GET with DNS pinning, per-hop redirect validation, size cap, and total timeout.
 * @param {string} rawUrl
 * @param {{
 *   maxBytes?: number,
 *   timeoutMs?: number,
 *   accept?: string,
 *   userAgent?: string,
 *   lookup?: LookupAllFn,
 *   agent?: http.Agent | false,
 *   onChunk?: OnChunkFn
 * }} [options]
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer, finalUrl: string }>}
 */
export async function safeFetch(rawUrl, options = {}) {
	const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
	const accept = options.accept || '*/*'
	const userAgent = options.userAgent || MOBILE_USER_AGENT
	const lookup = options.lookup || ((host, opts) => dns.lookup(host, opts))
	const deadline = Date.now() + timeoutMs

	/** @type {Set<string>} */
	const visited = new Set()
	let currentUrl = rawUrl

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		const { url, hostname } = validateHopUrl(currentUrl)
		if (visited.has(url.href)) throw new SsrfError('REDIRECT_LOOP', 'Redirect loop detected')
		visited.add(url.href)

		const pinnedRecords = await resolveAndPin(hostname, lookup, deadline - Date.now())
		const res = await requestWithFallback(url, hostname, pinnedRecords, {
			accept,
			userAgent,
			maxBytes,
			deadline,
			agent: options.agent,
			onChunk: options.onChunk
		})

		if (res.status >= 300 && res.status < 400) {
			const location = Array.isArray(res.headers.location) ? res.headers.location[0] : res.headers.location
			if (!location) return { status: res.status, headers: res.headers, body: res.body, finalUrl: url.href }
			if (hop === MAX_REDIRECTS) throw new SsrfError('TOO_MANY_REDIRECTS', `Exceeded ${MAX_REDIRECTS} redirects`)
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
