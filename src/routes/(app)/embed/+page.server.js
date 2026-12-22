import { domainFromUrlInput, SITE_ORIGIN } from '../../../lib/domain.js'
import { buildEmbedSnippets, DEFAULT_PRESET_ID, DEFAULT_PREVIEW_DOMAIN, resolvePreset } from '../../../lib/embed.js'

const CANONICAL_URL = `${SITE_ORIGIN}/embed`
const DEFAULT_TITLE = 'Embed PWA Install Guide & Badge'
const DEFAULT_DESCRIPTION =
	'Generate a free live-preview install guide iframe, self-contained HTML and Markdown "Install as App" badge, and QR code for any website.'

/** @type {import('./$types').PageServerLoad} */
export function load({ url, setHeaders }) {
	const hasQuery = url.search.length > 0
	const rawDomain = url.searchParams.get('domain') ?? url.searchParams.get('url')
	const preset = resolvePreset(url.searchParams.get('size'))

	if (!hasQuery) {
		setHeaders({
			'cache-control': 'public, max-age=3600, stale-while-revalidate=86400'
		})
		return {
			title: DEFAULT_TITLE,
			description: DEFAULT_DESCRIPTION,
			canonicalUrl: CANONICAL_URL,
			imageUrl: `https://screenshot.akbal.dev/v1/capture?width=1200&height=630&delay=2&mime_type=jpeg&url=${CANONICAL_URL}`,
			noindex: false,
			isSample: true,
			inputValue: '',
			presetId: DEFAULT_PRESET_ID,
			errorMessage: null,
			snippets: buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, DEFAULT_PRESET_ID)
		}
	}

	setHeaders({
		'cache-control': 'no-store',
		'x-robots-tag': 'noindex'
	})

	const trimmed = (rawDomain || '').trim()
	if (!trimmed) {
		return {
			title: DEFAULT_TITLE,
			description: DEFAULT_DESCRIPTION,
			canonicalUrl: CANONICAL_URL,
			imageUrl: undefined,
			noindex: true,
			isSample: true,
			inputValue: '',
			presetId: preset.id,
			errorMessage: null,
			snippets: buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, preset.id)
		}
	}

	const domain = domainFromUrlInput(trimmed)
	if (!domain) {
		return {
			title: DEFAULT_TITLE,
			description: DEFAULT_DESCRIPTION,
			canonicalUrl: CANONICAL_URL,
			imageUrl: undefined,
			noindex: true,
			isSample: false,
			inputValue: trimmed.slice(0, 256),
			presetId: preset.id,
			errorMessage:
				'Enter a valid public website domain, such as youtube.com or https://youtube.com/path. Invalid, local, or private addresses cannot be embedded.',
			snippets: null
		}
	}

	return {
		title: `Embed install guide for ${domain}`,
		description: `Copy a ready-made install guide iframe, Install as App badge, or QR code for ${domain}.`,
		canonicalUrl: CANONICAL_URL,
		imageUrl: undefined,
		noindex: true,
		isSample: false,
		inputValue: domain,
		presetId: preset.id,
		errorMessage: null,
		snippets: buildEmbedSnippets(domain, preset.id)
	}
}
