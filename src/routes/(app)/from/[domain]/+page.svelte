<script>
	import { onDestroy } from 'svelte'
	import { browser } from '$app/environment'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	const { domain } = data

	export const domainUrl = new URL(`https://${domain}`).toString()

	const device = detectDevice(browser ? navigator : {})

	let feedback = ''
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let feedbackTimer

	onDestroy(() => clearTimeout(feedbackTimer))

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
		const copied = await writeClipboard()
		showFeedback(copied ? 'URL copied to clipboard' : 'Could not copy URL. Copy it from the address bar.')
	}

	async function shareUrl() {
		if (typeof navigator.share === 'function') {
			try {
				await navigator.share({ title: `Install the ${domain} web app!`, url: window.location.href })
				return
			} catch (error) {
				if (error instanceof DOMException && error.name === 'AbortError') return
			}
		}

		const copied = await writeClipboard()
		showFeedback(
			copied
				? 'Sharing is unavailable here. URL copied to clipboard.'
				: 'Sharing is unavailable here. Copy the URL from the address bar.'
		)
	}

	let bannerFeedback = ''

	async function copyLinkFromBanner() {
		const copied = await writeClipboard()
		bannerFeedback = copied ? 'Link copied to clipboard' : 'Could not copy the link. Copy it from the address bar.'
	}
</script>

<main class="container mx-auto flex w-full flex-col items-center px-4 py-2 sm:px-6 md:py-3 lg:px-8">
	{#if device.isWebView}
		<div
			class="alert alert-warning mb-3 flex w-full max-w-5xl flex-col items-start justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
			role="status"
		>
			<div>
				<p class="text-sm font-semibold">Open this page in your browser to install {domain}</p>
				<p class="text-sm">
					You are in an in-app browser. Open the link in Safari or Chrome, or copy it and paste it there.
					{#if bannerFeedback}
						<span class="font-medium">{bannerFeedback}</span>
					{/if}
				</p>
			</div>
			<button
				class="btn btn-sm shrink-0"
				type="button"
				on:click={copyLinkFromBanner}
			>
				Copy link
			</button>
		</div>
	{/if}

	<!-- Head -->
	<section class="flex w-full max-w-5xl flex-col items-center gap-1 text-center">
		<div class="flex max-w-full items-center justify-center gap-2.5">
			<img
				alt="Favicon of '{domain}' domain"
				class="h-8 w-8 shrink-0 md:h-9 md:w-9"
				height="36"
				src="https://www.google.com/s2/favicons?domain={domain}"
				width="36"
			/>

			<h1 class="truncate text-xl font-semibold md:text-2xl">
				{domain}
			</h1>
		</div>

		<h2 class="text-sm leading-snug text-base-content/80 md:text-base">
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
	/>

	<section class="mt-3 flex w-full max-w-5xl flex-col items-center gap-1 border-t border-base-200 pt-2.5 md:mt-4">
		<div class="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
			<h2 class="text-sm font-semibold md:text-base">Found this useful?</h2>

			<div class="flex gap-2">
				<!-- Copy button -->
				<button
					class="btn btn-ghost btn-outline btn-sm gap-1.5"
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
					class="btn btn-ghost btn-outline btn-sm gap-1.5"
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
			</div>
		</div>

		<p
			aria-live="polite"
			class="min-h-[1.25rem] text-sm text-base-content/80"
			role="status"
		>
			{feedback}
		</p>
	</section>
</main>
