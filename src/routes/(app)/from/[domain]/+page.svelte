<script>
	import { onDestroy, onMount } from 'svelte'
	import { browser } from '$app/environment'
	import { page } from '$app/stores'
	import BrowserSwitchBanner from '$lib/components/BrowserSwitchBanner.svelte'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { GUIDES } from '$lib/data/guides.js'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	$: ({ domain } = data)

	const device = detectDevice(browser ? navigator : {})
	let hydrated = browser && document.documentElement.dataset.hydrated === '1'

	onMount(() => {
		hydrated = true
	})

	$: debugInApp = browser ? $page.url.searchParams.get('inapp') : null
	$: debugBrowser = browser ? $page.url.searchParams.get('browser') : null

	let feedback = ''
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let feedbackTimer

	let lastDomain = ''
	let actionGeneration = 0
	$: if (domain !== lastDomain) {
		lastDomain = domain
		actionGeneration += 1
		feedback = ''
		clearTimeout(feedbackTimer)
	}

	onDestroy(() => {
		actionGeneration += 1
		clearTimeout(feedbackTimer)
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
</script>

<InstallGuide
	{device}
	{domain}
	mode="full"
>
	<svelte:fragment slot="banner">
		<BrowserSwitchBanner
			{debugBrowser}
			{debugInApp}
			{device}
			{domain}
			{hydrated}
			mode="full"
		/>
	</svelte:fragment>
</InstallGuide>

<div class="guide-below">
	<div class="mx-auto w-full max-w-[940px] px-5 pb-12 pt-7 sm:px-6">
		<section
			class="guide-footer flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4"
		>
			<div class="min-w-0">
				<h2 class="text-sm font-semibold text-slate-900">Share this install guide</h2>
				<p class="mt-0.5 truncate font-mono text-xs text-slate-500">
					installpwa.com/from/{domain}
				</p>
			</div>

			<div class="flex shrink-0 flex-wrap items-center gap-2">
				<button
					class="ds-btn-primary ds-focus !min-h-[40px] !px-4"
					type="button"
					on:click={copyUrl}
				>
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
					Copy link
				</button>

				<button
					class="ds-btn-secondary ds-focus !min-h-[40px] !px-4"
					type="button"
					on:click={shareUrl}
				>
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

			{#if feedback}
				<p
					aria-live="polite"
					class="guide-footer-feedback w-full text-xs font-medium text-slate-900 sm:text-sm"
					role="status"
				>
					{feedback}
				</p>
			{/if}
		</section>

		<section
			aria-labelledby="guide-questions-heading"
			class="guide-questions w-full pt-8 text-left text-slate-700"
		>
			<h2
				class="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
				id="guide-questions-heading"
			>
				Questions about installing <span class="[overflow-wrap:anywhere]">{domain}</span>
			</h2>

			<div class="mt-4 divide-y divide-slate-200 border-y border-slate-200">
				<details class="faq-item group py-3.5">
					<summary
						class="ds-focus flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-sm font-semibold text-slate-900 sm:text-[15px]"
					>
						<span>Do I need an app store or a file?</span>
						<svg
							aria-hidden="true"
							class="faq-chevron h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-open:rotate-180"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
						>
							<path
								d="M6 9l6 6 6-6"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</summary>
					<p class="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600">
						No. These steps add the website itself to your device. You do not have to download an APK or another file.
					</p>
				</details>

				<details class="faq-item group py-3.5">
					<summary
						class="ds-focus flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-sm font-semibold text-slate-900 sm:text-[15px]"
					>
						<span>Is it the same as the website?</span>
						<svg
							aria-hidden="true"
							class="faq-chevron h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-open:rotate-180"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
						>
							<path
								d="M6 9l6 6 6-6"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</summary>
					<p class="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600">
						Yes. It opens the same website in its own window, so there is nothing to update yourself.
					</p>
				</details>

				<details class="faq-item group py-3.5">
					<summary
						class="ds-focus flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-sm font-semibold text-slate-900 sm:text-[15px]"
					>
						<span>I do not see the install option</span>
						<svg
							aria-hidden="true"
							class="faq-chevron h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-open:rotate-180"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
						>
							<path
								d="M6 9l6 6 6-6"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</summary>
					<p class="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600">
						Open the page in Safari on iPhone and iPad, or in Chrome on Android and computers. Apps like Instagram open
						links in their own browser, where the option is missing.
						<a
							class="ds-link ds-focus"
							href="/guides/in-app-browsers">See the in-app browser guide</a
						>.
					</p>
				</details>

				<details class="faq-item group py-3.5">
					<summary
						class="ds-focus flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-sm font-semibold text-slate-900 sm:text-[15px]"
					>
						<span>How do I remove it?</span>
						<svg
							aria-hidden="true"
							class="faq-chevron h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-open:rotate-180"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							viewBox="0 0 24 24"
						>
							<path
								d="M6 9l6 6 6-6"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</summary>
					<p class="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600">
						On phones, touch and hold the icon on
						<a
							class="ds-link ds-focus"
							href="/guides/ios-safari">iPhone and iPad</a
						>
						(Remove App) or
						<a
							class="ds-link ds-focus"
							href="/guides/samsung-browser">Samsung Galaxy</a
						>
						(Apps screen &gt; Uninstall), or open Settings &gt; Apps on
						<a
							class="ds-link ds-focus"
							href="/guides/android-chrome">Android Chrome</a
						>. On computers, uninstall from the app window menu or browser apps list in Chrome or Edge, or use the web
						apps button in Windows Firefox (see the
						<a
							class="ds-link ds-focus"
							href="/guides/windows-mac-chrome-edge">Windows and Mac guide</a
						>), or drag the app from Home &gt; Applications to the Trash on
						<a
							class="ds-link ds-focus"
							href="/guides/macos-safari">Mac Safari</a
						>.
					</p>
				</details>
			</div>

			<nav
				aria-label="Device install guides"
				class="mt-8 pt-2 text-sm"
			>
				<div class="flex items-baseline justify-between gap-3">
					<p class="font-semibold text-slate-900">Step-by-step device guides</p>
					<a
						class="ds-link ds-focus text-xs font-semibold"
						href="/guides">View all →</a
					>
				</div>
				<ul class="mt-3 flex flex-wrap gap-2">
					{#each GUIDES as guide (guide.slug)}
						<li>
							<a
								class="ds-chip ds-focus gap-2 !bg-white"
								href={`/guides/${guide.slug}`}
							>
								<GuideIcon
									className="h-4 w-4 shrink-0 text-slate-600"
									icon={guide.icon}
								/>
								<span>{guide.shortTitle}</span>
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</section>

		<section
			aria-labelledby="owner-callout-heading"
			class="mt-8 flex flex-col gap-4 border-t border-slate-200 pt-7 sm:flex-row sm:items-center sm:justify-between"
		>
			<div class="min-w-0">
				<h2
					class="text-base font-bold text-slate-900"
					id="owner-callout-heading"
				>
					Run <span class="[overflow-wrap:anywhere]">{domain}</span> or your own site?
				</h2>
				<p class="mt-1 text-sm text-slate-600">
					Embed these live install steps on your site or check if Chrome shows an automatic install prompt.
				</p>
			</div>
			<div class="flex shrink-0 flex-wrap gap-2">
				<a
					class="ds-btn-primary ds-focus !min-h-[40px]"
					href="/embed"
				>
					Embed on your site
				</a>
				<a
					class="ds-btn-secondary ds-focus !min-h-[40px]"
					data-sveltekit-preload-data="off"
					href="/check"
				>
					Check PWA
				</a>
			</div>
		</section>
	</div>
</div>

<style>
	.guide-below {
		background-color: var(--bg-subtle);
	}

	.faq-item summary::-webkit-details-marker {
		display: none;
	}
</style>
