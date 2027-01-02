<script>
	import { onDestroy } from 'svelte'
	import { browser } from '$app/environment'
	import Glyph from '$lib/components/Glyph.svelte'
	import { buildSwitchBrowserUrl, getBrowserSwitchNotice } from '$lib/device.js'
	import { SITE_ORIGIN } from '$lib/domain.js'

	/** @type {string} */
	export let domain
	/** @type {import('$lib/device.js').DeviceInfo} */
	export let device
	/** @type {boolean} */
	export let hydrated = false
	/** @type {'full' | 'embed'} */
	export let mode = 'full'
	/** @type {string | null} */
	export let debugInApp = null
	/** @type {string | null} */
	export let debugBrowser = null

	$: notice = getBrowserSwitchNotice(device, {
		userAgent: browser ? navigator.userAgent : '',
		debugInApp,
		debugBrowser
	})

	$: shouldRender = mode === 'embed' ? hydrated && Boolean(notice) : !hydrated || Boolean(notice)

	$: rawTargetUrl =
		mode === 'embed' ? `https://${domain}/` : browser ? window.location.href : `${SITE_ORIGIN}/from/${domain}`

	$: switchUrl = notice ? buildSwitchBrowserUrl(rawTargetUrl, notice.effectiveDevice) : null

	let bannerFeedback = ''
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let bannerFeedbackTimer
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let switchFallbackTimer
	/** @type {(() => void) | null} */
	let stopSwitchWatch = null

	let lastDomain = ''
	let actionGeneration = 0
	$: if (domain !== lastDomain) {
		lastDomain = domain
		actionGeneration += 1
		bannerFeedback = ''
		clearTimeout(bannerFeedbackTimer)
		clearSwitchWatch()
	}

	function clearSwitchWatch() {
		clearTimeout(switchFallbackTimer)
		if (stopSwitchWatch) {
			stopSwitchWatch()
			stopSwitchWatch = null
		}
	}

	onDestroy(() => {
		actionGeneration += 1
		clearTimeout(bannerFeedbackTimer)
		clearSwitchWatch()
	})

	/** @param {string} text */
	async function copyText(text) {
		try {
			if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
				return false
			}
			await navigator.clipboard.writeText(text)
			return true
		} catch {
			return false
		}
	}

	/** @param {string} message */
	function showBannerFeedback(message) {
		bannerFeedback = message
		clearTimeout(bannerFeedbackTimer)
		bannerFeedbackTimer = setTimeout(() => (bannerFeedback = ''), 4000)
	}

	async function copyLinkFromBanner() {
		const generation = actionGeneration
		const copied = await copyText(rawTargetUrl)
		if (generation !== actionGeneration) return
		showBannerFeedback(copied ? 'Link copied to clipboard' : 'Could not copy the link. Copy it from the address bar.')
	}

	/**
	 * Keep the real `<a href="x-safari-https://...">` / `intent://` navigation untouched so
	 * iOS/Android receive an authentic user gesture, and only offer a quiet clipboard fallback
	 * if the page stays visible and focused (meaning a hardened WebView silently blocked the switch).
	 */
	function handleSwitchClick() {
		if (!browser || !notice) return
		clearSwitchWatch()
		const generation = actionGeneration
		const targetBrowser = notice.targetBrowser
		const fallbackUrl =
			mode === 'embed'
				? `https://${domain}/`
				: (() => {
						try {
							const clean = new URL(window.location.href)
							clean.searchParams.delete('inapp')
							clean.searchParams.delete('browser')
							return clean.toString()
						} catch {
							return rawTargetUrl
						}
					})()

		let switched = false
		const stopThisWatch = () => {
			document.removeEventListener('visibilitychange', markSwitched)
			window.removeEventListener('pagehide', markLeft)
			window.removeEventListener('blur', markLeft)
			if (stopSwitchWatch === stopThisWatch) stopSwitchWatch = null
		}
		const markSwitched = () => {
			if (document.hidden || document.visibilityState === 'hidden') {
				switched = true
				clearTimeout(switchFallbackTimer)
				stopThisWatch()
				if (generation === actionGeneration) bannerFeedback = ''
			}
		}
		const markLeft = () => {
			switched = true
			clearTimeout(switchFallbackTimer)
			stopThisWatch()
		}

		document.addEventListener('visibilitychange', markSwitched)
		window.addEventListener('pagehide', markLeft)
		window.addEventListener('blur', markLeft)
		stopSwitchWatch = stopThisWatch

		switchFallbackTimer = setTimeout(async () => {
			if (switched || document.hidden || generation !== actionGeneration) {
				stopThisWatch()
				return
			}
			const copied = await copyText(fallbackUrl)
			stopThisWatch()
			if (switched || document.hidden || generation !== actionGeneration) return
			showBannerFeedback(
				copied
					? `Didn't open ${targetBrowser}? Link copied — paste it in ${targetBrowser}.`
					: `Didn't open ${targetBrowser}? Tap Copy link and paste it in ${targetBrowser}.`
			)
		}, 1800)
	}
</script>

{#if shouldRender}
	<div
		class="webview-banner"
		class:is-embed-banner={mode === 'embed'}
		role="status"
	>
		<div class="webview-banner-copy min-w-0 flex-1">
			<p class="webview-banner-title">
				<span class="webview-banner-prefix">
					{#if notice}
						{notice.titlePrefix}
					{:else}
						Open in Safari to install
					{/if}
				</span>
				<output title={domain}>{domain}</output>
			</p>
			<p class="webview-banner-body">
				{#if notice}
					{notice.body}
					{#if notice.showHelpLink && mode === 'full'}
						<a
							class="webview-banner-link"
							href="/guides/in-app-browsers">Help</a
						>
					{/if}
				{:else}
					Switch browsers to install, or copy this link.
					{#if mode === 'full'}
						<a
							class="webview-banner-link"
							href="/guides/in-app-browsers">Help</a
						>
					{/if}
				{/if}
			</p>
			{#if bannerFeedback}
				<p class="webview-banner-feedback">{bannerFeedback}</p>
			{/if}
		</div>

		<div class="webview-banner-actions">
			{#if !hydrated || switchUrl}
				<a
					class="webview-banner-primary ds-focus"
					href={switchUrl ?? rawTargetUrl}
					rel={switchUrl ? undefined : 'noopener noreferrer'}
					target={mode === 'embed' ? '_top' : undefined}
					on:click={handleSwitchClick}
				>
					<span>{notice ? notice.ctaLabel : 'Open in browser'}</span>
					<Glyph name="external" />
				</a>
			{/if}
			<button
				class="webview-banner-button ds-focus"
				type="button"
				on:click={copyLinkFromBanner}>Copy link</button
			>
		</div>
	</div>
{/if}

<style>
	:global(html:not([data-hydrated='1']):not([data-webview='1']):not([data-switch-browser='1'])) .webview-banner {
		display: none;
	}

	.webview-banner {
		grid-area: banner;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
		margin-bottom: 0.5rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--border);
		border-left: 3px solid #d97706;
		border-radius: var(--radius-control);
		background: var(--bg-subtle);
		color: var(--ink-secondary);
		font-size: 0.75rem;
		line-height: 1.3;
		text-align: left;
	}

	.is-embed-banner {
		margin-bottom: 0.4rem;
		padding: 0.4rem 0.65rem;
	}

	.webview-banner-title {
		display: flex;
		align-items: baseline;
		gap: 0.28em;
		min-width: 0;
		color: var(--ink);
		font-size: 0.8125rem;
		font-weight: 600;
		white-space: nowrap;
	}

	.webview-banner-prefix {
		flex-shrink: 0;
	}

	.webview-banner-title output {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.webview-banner-body {
		margin-top: 0.125rem;
		color: var(--ink-muted);
	}

	@media (max-width: 559px) and (min-height: 601px) {
		.webview-banner-body {
			min-height: 2.6em;
		}
	}

	.webview-banner-link {
		margin-left: 0.35rem;
		color: var(--ink);
		font-weight: 600;
		text-decoration: underline;
		text-decoration-color: rgba(15, 23, 42, 0.35);
		text-underline-offset: 2px;
	}

	.webview-banner-link:hover {
		text-decoration-color: var(--ink);
	}

	.webview-banner-actions {
		display: flex;
		flex-shrink: 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}

	.webview-banner-primary {
		--glyph: 11px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		min-height: 30px;
		padding: 0 11px;
		border: 1px solid var(--ink);
		border-radius: var(--radius-control);
		background: var(--ink);
		color: #ffffff;
		font-size: 0.75rem;
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease;
	}

	.webview-banner-primary:hover {
		border-color: #1e293b;
		background: #1e293b;
	}

	.webview-banner-button {
		flex-shrink: 0;
		min-height: 30px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
		background: #ffffff;
		color: var(--ink);
		font-size: 0.75rem;
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease;
	}

	.webview-banner-button:hover {
		border-color: var(--ink);
		background: var(--bg-muted);
	}

	.webview-banner-feedback {
		margin-top: 0.25rem;
		color: var(--ink);
		font-weight: 600;
	}

	@media (min-width: 560px) {
		.webview-banner {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
			gap: 0.75rem;
		}

		.webview-banner-body {
			min-height: 1.3em;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.webview-banner-primary {
			min-width: 112px;
		}
	}

	/* Short windows: the title and actions say enough, so the steps and picture keep their room. */
	@media (max-height: 600px) {
		.webview-banner {
			gap: 0.3rem;
			margin-bottom: 0.375rem;
			padding: 0.25rem 0.625rem;
		}

		.webview-banner-body {
			display: none;
		}

		.webview-banner-title output {
			max-width: 14ch;
		}

		.webview-banner-primary,
		.webview-banner-button {
			min-height: 26px;
			padding: 0 9px;
			font-size: 0.7rem;
		}
	}

	/* Minimal (180px) and Compact (240px) embeds reserve all vertical space for steps and credit. */
	@media (max-height: 259px) {
		.webview-banner.is-embed-banner {
			display: none;
		}
	}
</style>
