import { renderSVG } from 'uqr'
import { normalizeDomain, SITE_ORIGIN } from './domain.js'

export const DEFAULT_PREVIEW_DOMAIN = 'youtube.com'

/**
 * Tested iframe height presets matching /from/[domain]/embed's layout contract (>= 180 px high).
 * @type {ReadonlyArray<{ id: string, label: string, height: number, summary: string }>}
 */
export const EMBED_PRESETS = Object.freeze([
	{
		id: 'minimal',
		label: 'Minimal',
		height: 180,
		summary: '180 px high — compact steps for slim banners and modals'
	},
	{
		id: 'compact',
		label: 'Compact',
		height: 240,
		summary: '240 px high — preview + steps side by side on desktop, compact steps on phones'
	},
	{
		id: 'standard',
		label: 'Standard',
		height: 360,
		summary: '360 px high — live visual preview + steps on desktop and phones'
	},
	{
		id: 'large',
		label: 'Large',
		height: 560,
		summary: '560 px high — full tall visual preview + steps on every screen'
	}
])

export const DEFAULT_PRESET_ID = 'standard'

/** @param {string | null | undefined} presetId */
export function resolvePreset(presetId) {
	return EMBED_PRESETS.find((preset) => preset.id === presetId) || EMBED_PRESETS[2]
}

/**
 * Defense-in-depth HTML attribute & text escaper.
 * @param {string} value
 */
export function escapeHtml(value) {
	return value
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
}

/**
 * Defense-in-depth Markdown label escaper.
 * @param {string} value
 */
export function escapeMarkdown(value) {
	return value.replace(/[\\[\]()<>`*_]/g, '\\$&')
}

/**
 * Build an accessible, self-contained inline SVG "Install as App" pill badge.
 * @param {string} domain
 * @param {string} guideUrl
 */
function buildHtmlBadge(domain, guideUrl) {
	const safeDomain = escapeHtml(domain)
	const safeUrl = escapeHtml(guideUrl)
	return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer nofollow" aria-label="Install ${safeDomain} as an app" style="display:inline-block;text-decoration:none;"><svg xmlns="http://www.w3.org/2000/svg" width="188" height="44" viewBox="0 0 188 44" role="img" aria-hidden="true"><rect x="0.5" y="0.5" width="187" height="43" rx="9.5" fill="#0f172a" stroke="#334155"/><rect x="9" y="9" width="38" height="26" rx="6" fill="#1e293b" stroke="#334155" stroke-width="0.75"/><g transform="translate(13.5 16.5) scale(0.0566)"><path fill="#f8fafc" d="m376.82 158.24 14.79-37.4h42.71L414.05 64.1 439.4 0 512 192.77h-53.54l-12.41-34.53Z"/><path fill="#7ed4fc" d="M331.14 192.77 408.86 0h-51.52l-53.17 124.57L266.36 0h-39.61l-40.59 124.57-28.63-56.76-25.91 79.81 26.31 45.15h50.71l36.68-111.71 35 111.71Z"/><path fill="#f8fafc" d="M48.91 126.59h31.74a93.79 93.79 0 0 0 25.68-3.21l8.21-25.29 22.94-70.68a55.61 55.61 0 0 0-6-7.85Q113.84 0 79.8 0H0v192.77h48.91Zm42-82.24q6.9 6.94 6.9 18.59t-6.06 18.61q-6.65 7.64-24.5 7.64H48.91V37.4h18.48q16.61 0 23.53 6.95Z"/></g><text x="57" y="17.5" fill="#7ed4fc" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="8.5" font-weight="700" letter-spacing="0.09em">INSTALLPWA</text><text x="57" y="32" fill="#ffffff" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="14.5" font-weight="600">Install App</text><path d="M167 18v8m0 0-3-3m3 3 3-3m-6.5 6h7" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`
}

/**
 * Build iframe, HTML badge, Markdown badge, and QR SVG snippets for a validated domain.
 * Returns null if rawDomain is not a valid public hostname.
 * @param {string | null | undefined} rawDomain
 * @param {string | null | undefined} [presetId]
 */
export function buildEmbedSnippets(rawDomain, presetId = DEFAULT_PRESET_ID) {
	const domain = normalizeDomain(rawDomain)
	if (!domain) return null

	const preset = resolvePreset(presetId)
	const encodedDomain = encodeURIComponent(domain)
	const guidePath = `/from/${encodedDomain}`
	const embedPath = `/from/${encodedDomain}/embed`
	const guideUrl = `${SITE_ORIGIN}${guidePath}`
	const embedUrl = `${SITE_ORIGIN}${embedPath}`
	const safeDomain = escapeHtml(domain)
	const safeMdDomain = escapeMarkdown(domain)

	const iframeHtml = `<iframe src="${escapeHtml(embedUrl)}" title="How to install ${safeDomain} as an app" width="100%" height="${preset.height}" loading="lazy" style="border:0;max-width:100%;border-radius:12px;"></iframe>`
	const badgeHtml = buildHtmlBadge(domain, guideUrl)
	const badgeMarkdown = `[![Install ${safeMdDomain} as an app](${SITE_ORIGIN}/badge.svg)](${guideUrl})`
	const rawQrSvg = renderSVG(guideUrl, { border: 2 })
	const qrSvg = rawQrSvg.replace(
		'<svg ',
		`<svg width="180" height="180" role="img" aria-label="QR code to install ${safeDomain} as an app" `
	)

	return {
		domain,
		preset,
		guidePath,
		embedPath,
		guideUrl,
		embedUrl,
		iframeHtml,
		badgeHtml,
		badgeMarkdown,
		qrSvg,
		qrDataUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`
	}
}
