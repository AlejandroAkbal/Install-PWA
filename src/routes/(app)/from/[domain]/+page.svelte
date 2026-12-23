<script>
	import { onDestroy, onMount } from 'svelte'
	import { browser } from '$app/environment'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	$: ({ domain } = data)
	$: domainUrl = new URL(`https://${domain}`).toString()

	const device = detectDevice(browser ? navigator : {})
	let hydrated = browser && document.documentElement.dataset.hydrated === '1'

	onMount(() => {
		hydrated = true
	})

	let feedback = ''
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let feedbackTimer

	let bannerFeedback = ''
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let bannerFeedbackTimer

	let lastDomain = ''
	let actionGeneration = 0
	$: if (domain !== lastDomain) {
		lastDomain = domain
		actionGeneration += 1
		feedback = ''
		bannerFeedback = ''
		clearTimeout(feedbackTimer)
		clearTimeout(bannerFeedbackTimer)
	}

	onDestroy(() => {
		actionGeneration += 1
		clearTimeout(feedbackTimer)
		clearTimeout(bannerFeedbackTimer)
	})

	/**
	 * @param {string} message
	 */
	function showFeedback(message) {
		feedback = message
		clearTimeout(feedbackTimer)
		feedbackTimer = setTimeout(() => (feedback = ''), 3000)
	}

	async function writeClipboard() {
		try {
			if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
				return false
			}
			await navigator.clipboard.writeText(window.location.href)
			return true
		} catch {
			return false
		}
	}

	async function copyUrl() {
		const generation = actionGeneration
		const copied = await writeClipboard()
		if (generation !== actionGeneration) return
		showFeedback(copied ? 'URL copied to clipboard' : 'Could not copy URL. Copy it from the address bar.')
	}

	async function shareUrl() {
		const generation = actionGeneration
		if (typeof navigator.share === 'function') {
			try {
				await navigator.share({ title: `Install the ${domain} web app!`, url: window.location.href })
				return
			} catch (error) {
				if (generation !== actionGeneration) return
				if (error instanceof DOMException && error.name === 'AbortError') return
			}
		}

		if (generation !== actionGeneration) return
		const copied = await writeClipboard()
		if (generation !== actionGeneration) return
		showFeedback(
			copied
				? 'Sharing is unavailable here. URL copied to clipboard.'
				: 'Sharing is unavailable here. Copy the URL from the address bar.'
		)
	}

	async function copyLinkFromBanner() {
		const generation = actionGeneration
		const copied = await writeClipboard()
		if (generation !== actionGeneration) return
		bannerFeedback = copied ? 'Link copied to clipboard' : 'Could not copy the link. Copy it from the address bar.'
		clearTimeout(bannerFeedbackTimer)
		bannerFeedbackTimer = setTimeout(() => (bannerFeedback = ''), 3000)
	}
</script>

<main
	class="guide-main container mx-auto flex min-h-0 w-full flex-1 flex-col items-center px-3 py-0.5 sm:px-6 sm:py-1.5 md:py-2 lg:px-8"
>
	<!-- Head -->
	<section class="guide-head flex w-full max-w-5xl shrink-0 flex-col items-center gap-0.5 text-center">
		<div class="flex max-w-full items-center justify-center gap-2">
			<img
				alt="Favicon of '{domain}' domain"
				class="h-6 w-6 shrink-0 md:h-8 md:w-8"
				height="32"
				src="https://www.google.com/s2/favicons?domain={domain}"
				width="32"
			/>

			<h1
				class="truncate text-lg font-semibold leading-6 md:text-2xl"
				title={domain}
			>
				{domain}
			</h1>
		</div>

		<h2
			class="w-full text-xs leading-tight text-base-content/80 md:text-base"
			title={domain}
		>
			Learn how to install the
			<output>{domain}</output>
			PWA on your device in 3 simple steps
		</h2>
	</section>

	<InstallGuide
		{device}
		{domain}
		{domainUrl}
		mode="full"
	>
		<svelte:fragment slot="banner">
			{#if !hydrated || device.isWebView}
				<div
					class="webview-banner alert alert-warning flex w-full max-w-5xl shrink-0 flex-row items-center justify-between gap-2 px-3 py-1.5 text-left"
					role="status"
				>
					<div class="min-w-0">
						<p class="webview-banner-title text-[13px] font-semibold leading-snug sm:text-sm">
							Open this page in your browser to install
							<output
								class="inline-block max-w-full truncate align-bottom"
								title={domain}>{domain}</output
							>
						</p>
						<p class="webview-banner-body text-xs leading-snug sm:text-sm">
							You are in an in-app browser. Open the link in Safari or Chrome, or copy it and paste it there.
						</p>
						{#if bannerFeedback}
							<p class="webview-banner-feedback text-xs font-medium leading-tight">{bannerFeedback}</p>
						{/if}
					</div>
					<button
						class="btn no-animation btn-sm h-7 min-h-0 shrink-0 px-2.5 text-xs"
						type="button"
						on:click={copyLinkFromBanner}
					>
						Copy link
					</button>
				</div>
			{/if}
		</svelte:fragment>
	</InstallGuide>

	<section
		class="guide-footer mt-1 flex w-full max-w-5xl shrink-0 flex-col items-center gap-0.5 border-t border-base-200 pt-1 md:mt-3 md:pt-2.5"
	>
		<div class="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 md:gap-x-3">
			<h2 class="sr-only text-xs font-semibold min-[560px]:not-sr-only md:text-base">Found this useful?</h2>

			<div class="flex items-center gap-1.5 md:gap-2">
				<!-- Copy button -->
				<button
					class="btn btn-ghost btn-outline no-animation btn-sm h-7 min-h-0 gap-1 px-2 text-xs md:h-8 md:gap-1.5 md:px-2.5 md:text-sm"
					type="button"
					on:click={copyUrl}
				>
					<!-- Heroicon name: outline/clipboard-copy -->
					<svg
						aria-hidden="true"
						class="h-4 w-4"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						viewBox="0 0 24 24"
						xmlns="http://www.w3.org/2000/svg"
					>
						<path
							d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>

					Copy URL
				</button>

				<!-- Share button -->
				<button
					class="btn btn-ghost btn-outline no-animation btn-sm h-7 min-h-0 gap-1 px-2 text-xs md:h-8 md:gap-1.5 md:px-2.5 md:text-sm"
					type="button"
					on:click={shareUrl}
				>
					<!-- Heroicon name: outline/share -->
					<svg
						aria-hidden="true"
						class="h-4 w-4"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						viewBox="0 0 24 24"
						xmlns="http://www.w3.org/2000/svg"
					>
						<path
							d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>

					Share
				</button>

				<a
					class="link link-neutral whitespace-nowrap text-xs font-medium md:text-sm"
					href="/check"
				>
					Check PWA
				</a>
				<a
					class="link link-neutral whitespace-nowrap text-xs font-medium md:text-sm"
					href="/embed"
				>
					Embed
				</a>
			</div>
		</div>

		<p
			aria-live="polite"
			class="guide-footer-feedback min-h-[1rem] text-xs leading-4 text-base-content/80 md:text-sm"
			role="status"
		>
			{feedback}
		</p>
	</section>
</main>

<style>
	:global(html:not([data-hydrated='1']):not([data-webview='1'])) .webview-banner {
		display: none !important;
	}

	/* In-app WebView banner: compact below 720px height without shifting surrounding guide chrome. */
	@media (max-height: 720px) {
		.webview-banner {
			padding: 0.25rem 0.625rem;
			gap: 0.375rem;
		}

		.webview-banner-title,
		.webview-banner-body {
			font-size: 0.75rem;
			line-height: 1.2;
		}
	}

	/* Short viewports: compact chrome and single-line subtitle so preview and steps keep headroom. */
	@media (max-height: 520px) {
		.guide-main {
			padding-top: 0.125rem;
			padding-bottom: 0.125rem;
		}

		.guide-head {
			gap: 0.125rem;
		}

		.guide-head img {
			height: 1.125rem;
			width: 1.125rem;
		}

		.guide-head h1 {
			font-size: 1rem;
			line-height: 1.25rem;
		}

		.guide-head h2 {
			font-size: 0.75rem;
			line-height: 1.15;
		}

		.guide-footer {
			margin-top: 0.125rem;
			padding-top: 0.125rem;
			gap: 0;
		}

		.guide-footer button {
			height: 1.625rem;
			padding-left: 0.5rem;
			padding-right: 0.5rem;
			font-size: 0.75rem;
		}

		.guide-footer-feedback {
			min-height: 0;
		}

		.webview-banner {
			padding: 0.1875rem 0.5rem;
			border-radius: 0.5rem;
		}

		.webview-banner button {
			height: 1.5rem;
			padding-left: 0.375rem;
			padding-right: 0.375rem;
		}
	}

	/* Keep the subtitle on one line across short and compact-landscape heights. */
	@media (max-height: 520px), (max-width: 479px) and (max-height: 560px), (min-width: 600px) and (max-height: 659px) {
		.guide-head h2 {
			max-width: 100%;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}

	/* Very short or narrow compact viewports: keep the banner concise so steps and preview stay unclipped. */
	@media (max-height: 480px), (max-width: 479px) and (max-height: 560px), (max-width: 359px) and (max-height: 600px) {
		.webview-banner {
			padding: 0.1875rem 0.5rem;
			border-radius: 0.5rem;
		}

		.webview-banner button {
			height: 1.5rem;
			padding-left: 0.375rem;
			padding-right: 0.375rem;
		}

		.webview-banner-body {
			display: none;
		}

		.webview-banner-title output {
			max-width: 14ch;
		}
	}

	@media (max-height: 399px) {
		.guide-head {
			gap: 0;
		}

		.guide-head h1 {
			font-size: 0.875rem;
			line-height: 1.125rem;
		}

		.guide-footer {
			margin-top: 0;
		}

		.guide-footer button {
			height: 1.5rem;
		}

		.webview-banner {
			padding: 0.125rem 0.375rem;
			gap: 0.25rem;
		}

		.webview-banner-title {
			line-height: 1.15;
		}

		.webview-banner button {
			height: 1.375rem;
		}
	}
</style>
