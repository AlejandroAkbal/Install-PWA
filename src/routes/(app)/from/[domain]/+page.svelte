<script>
	import { onDestroy, onMount } from 'svelte'
	import { browser } from '$app/environment'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { GUIDES } from '$lib/data/guides.js'

	const GUIDE_LINK =
		'font-medium text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	$: ({ domain } = data)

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

<InstallGuide
	{device}
	{domain}
	mode="full"
>
	<svelte:fragment slot="banner">
		{#if !hydrated || device.isWebView}
			<div
				class="webview-banner"
				role="status"
			>
				<div class="min-w-0">
					<p class="webview-banner-title">
						Open this page in your browser to install
						<output title={domain}>{domain}</output>
					</p>
					<p class="webview-banner-body">
						You are in an in-app browser. Open the link in Safari or Chrome, or copy it and paste it there.
					</p>
					{#if bannerFeedback}
						<p class="webview-banner-feedback">{bannerFeedback}</p>
					{/if}
				</div>
				<button
					class="webview-banner-button"
					type="button"
					on:click={copyLinkFromBanner}
				>
					Copy link
				</button>
			</div>
		{/if}
	</svelte:fragment>
</InstallGuide>

<div class="mx-auto w-full max-w-[980px] space-y-6 px-4 pb-12 pt-6 min-[380px]:px-5 sm:px-7">
	<section
		class="guide-footer flex w-full flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-3.5 shadow-sm sm:px-5 sm:py-4"
	>
		<div class="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 sm:gap-x-3">
			<h2 class="sr-only text-xs font-semibold text-slate-900 min-[560px]:not-sr-only md:text-sm">
				Found this useful?
			</h2>

			<div class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
				<!-- Copy button -->
				<button
					class="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 sm:gap-1.5 sm:px-3 md:h-9 md:text-sm"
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
					class="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 sm:gap-1.5 sm:px-3 md:h-9 md:text-sm"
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
					class="whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-medium text-slate-700 underline decoration-slate-400 underline-offset-2 hover:text-sky-700 hover:decoration-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 md:text-sm"
					data-sveltekit-preload-data="off"
					href="/check"
				>
					Check PWA
				</a>
				<a
					class="whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-medium text-slate-700 underline decoration-slate-400 underline-offset-2 hover:text-sky-700 hover:decoration-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2 md:text-sm"
					href="/embed"
				>
					Embed
				</a>
			</div>
		</div>

		<p
			aria-live="polite"
			class="guide-footer-feedback min-h-[1rem] text-xs leading-4 text-slate-600 md:text-sm"
			role="status"
		>
			{feedback}
		</p>
	</section>

	<section
		aria-labelledby="guide-questions-heading"
		class="guide-questions w-full rounded-2xl border border-slate-200 bg-white p-6 text-left text-slate-700 shadow-sm sm:p-8"
	>
		<h2
			class="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
			id="guide-questions-heading"
		>
			Questions about installing <span class="[overflow-wrap:anywhere]">{domain}</span>
		</h2>

		<dl class="mt-5 space-y-5 text-sm leading-relaxed text-slate-700 sm:text-base">
			<div>
				<dt class="font-semibold text-slate-900">Do I need an app store or a file?</dt>
				<dd class="mt-1">
					No. These steps add the website itself to your device. You do not have to download an APK or another file.
				</dd>
			</div>

			<div>
				<dt class="font-semibold text-slate-900">Is it the same as the website?</dt>
				<dd class="mt-1">Yes. It opens the same website in its own window, so there is nothing to update yourself.</dd>
			</div>

			<div>
				<dt class="font-semibold text-slate-900">I do not see the install option.</dt>
				<dd class="mt-1">
					Open the page in Safari on iPhone and iPad, or in Chrome on Android and computers. Apps like Instagram open
					links in their own browser, where the option is missing.
					<a
						class={GUIDE_LINK}
						href="/guides/in-app-browsers">See the in-app browser guide</a
					>.
				</dd>
			</div>

			<div>
				<dt class="font-semibold text-slate-900">How do I remove it?</dt>
				<dd class="mt-1">
					On phones, touch and hold the icon on
					<a
						class={GUIDE_LINK}
						href="/guides/ios-safari">iPhone and iPad</a
					>
					(Remove App) or
					<a
						class={GUIDE_LINK}
						href="/guides/samsung-browser">Samsung Galaxy</a
					>
					(Apps screen &gt; Uninstall), or open Settings &gt; Apps on
					<a
						class={GUIDE_LINK}
						href="/guides/android-chrome">Android Chrome</a
					>. On computers, uninstall from the app window menu or browser apps list in Chrome or Edge, or use the web
					apps button in Windows Firefox (see the
					<a
						class={GUIDE_LINK}
						href="/guides/windows-mac-chrome-edge">Windows and Mac guide</a
					>), or drag the app from Home &gt; Applications to the Trash on
					<a
						class={GUIDE_LINK}
						href="/guides/macos-safari">Mac Safari</a
					>.
				</dd>
			</div>
		</dl>

		<nav
			aria-label="Device install guides"
			class="mt-6 border-t border-slate-200 pt-5 text-sm text-slate-700"
		>
			<p class="font-semibold text-slate-900">Step-by-step device guides</p>
			<ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1">
				<li>
					<a
						class={`inline-flex min-h-[44px] items-center ${GUIDE_LINK}`}
						href="/guides">All guides</a
					>
				</li>
				{#each GUIDES as guide (guide.slug)}
					<li>
						<a
							class={`inline-flex min-h-[44px] items-center ${GUIDE_LINK}`}
							href={`/guides/${guide.slug}`}>{guide.shortTitle}</a
						>
					</li>
				{/each}
			</ul>
		</nav>
	</section>
</div>

<style>
	:global(html:not([data-hydrated='1']):not([data-webview='1'])) .webview-banner {
		display: none;
	}

	.webview-banner {
		grid-area: banner;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-width: 0;
		margin-bottom: 0.625rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid #fcd34d;
		border-radius: 0.75rem;
		background: #fffbeb;
		color: #78350f;
		font-size: 0.75rem;
		line-height: 1.3;
		text-align: left;
	}

	.webview-banner-title {
		color: #78350f;
		font-size: 0.8125rem;
		font-weight: 600;
	}

	.webview-banner-body {
		color: #92400e;
	}

	.webview-banner-button {
		flex-shrink: 0;
		height: 28px;
		padding: 0 10px;
		border: 1px solid #d97706;
		border-radius: 8px;
		background: #fff;
		color: #78350f;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.webview-banner-button:hover {
		background: #fef3c7;
	}

	.webview-banner-title output {
		display: inline-block;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: bottom;
		white-space: nowrap;
	}

	.webview-banner-feedback {
		font-weight: 500;
	}

	/* Short windows: the title says enough, so the steps and the picture keep their room. */
	@media (max-height: 600px) {
		.webview-banner {
			margin-bottom: 0.375rem;
			padding: 0.1875rem 0.5rem;
		}

		.webview-banner-body {
			display: none;
		}

		.webview-banner-title output {
			max-width: 14ch;
		}
	}
</style>
