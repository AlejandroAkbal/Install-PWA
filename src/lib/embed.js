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
		summary: '180 px high — steps only, fits slim banners and modals'
	},
	{
		id: 'compact',
		label: 'Compact',
		height: 240,
		summary: '240 px high — steps only with extra breathing room'
	},
	{
		id: 'standard',
		label: 'Standard',
		height: 360,
		summary: '360 px high — preview + steps side by side on desktop'
	},
	{
		id: 'large',
		label: 'Large',
		height: 560,
		summary: '560 px high — full preview + steps on desktop and phones'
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
	return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer nofollow" aria-label="Install ${safeDomain} as an app" style="display:inline-block;text-decoration:none;"><svg xmlns="http://www.w3.org/2000/svg" width="176" height="44" viewBox="0 0 176 44" role="img" aria-hidden="true"><defs><linearGradient id="ipwa-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#7dd3fc"/><stop offset="100%" stop-color="#bef264"/></linearGradient></defs><rect width="176" height="44" rx="22" fill="#111827"/><rect x="1" y="1" width="174" height="42" rx="21" fill="none" stroke="url(#ipwa-g)" stroke-width="1.5"/><circle cx="24" cy="22" r="12" fill="url(#ipwa-g)"/><path d="M24 15.5v9m0 0-3.5-3.5M24 24.5l3.5-3.5M19 27.5h10" fill="none" stroke="#111827" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="45" y="26.5" fill="#ffffff" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="14" font-weight="600">Install as App</text></svg></a>`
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
