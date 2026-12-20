<script>
	import { Tab, TabGroup, TabList } from '@rgossiaux/svelte-headlessui'
	import { onDestroy } from 'svelte'
	import { browser } from '$app/environment'
	import DevicePreview from '$lib/components/DevicePreview.svelte'
	import { detectDevice, previewDevices } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	const { domain } = data

	export const domainUrl = new URL(`https://${domain}`).toString()

	const device = detectDevice(browser ? navigator : {})

	/**
	 * 0 - Android
	 * 1 - iOS / iPadOS
	 * 2 - Desktop
	 */
	let selectedTab = device.tab

	const devices = previewDevices(domainUrl)

	$: selectedDevice = devices[selectedTab]
	$: isMacSafari = selectedTab === 2 && device.os === 'macos' && device.browser === 'safari'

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

<div class="via-base-0 bg-gradient-to-b from-base-100">
	<main class="container mx-auto px-4 py-6 sm:px-6 lg:px-8">
		{#if device.isWebView}
			<div
				class="alert alert-warning mb-6 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center"
				role="status"
			>
				<div>
					<p class="font-semibold">Open this page in your browser to install {domain}</p>
					<p class="text-sm">
						You are in an in-app browser. Open the link in Safari or Chrome, or copy it and paste it there.
						{#if bannerFeedback}
							<span class="font-medium">{bannerFeedback}</span>
						{/if}
					</p>
				</div>
				<button
					class="btn btn-sm"
					type="button"
					on:click={copyLinkFromBanner}
				>
					Copy link
				</button>
			</div>
		{/if}

		<!-- Head -->
		<section>
			<div class="grid place-items-center gap-3">
				<img
					alt="Favicon of '{domain}' domain"
					src="https://www.google.com/s2/favicons?domain={domain}"
					style="width: 48px; height: 48px;"
				/>

				<!-- Truncate text -->
				<h1 class="truncate text-2xl font-semibold">
					{domain}
				</h1>

				<h2 class="text-lg">
					Learn how to install the
					<output>{domain}</output>
					PWA on your device in 3 simple steps
				</h2>
			</div>
		</section>

		<!-- Device selector & Preview -->
		<div class="mt-6">
			<TabGroup
				class="grid place-items-center gap-6"
				defaultIndex={selectedTab}
				on:change={(e) => (selectedTab = e.detail)}
			>
				<TabList class="tabs-boxed tabs max-w-fit">
					<Tab class={({ selected }) => (selected ? 'tab tab-active' : 'tab')}>Android</Tab>
					<Tab class={({ selected }) => (selected ? 'tab tab-active' : 'tab')}>iOS / iPadOS</Tab>
					<Tab class={({ selected }) => (selected ? 'tab tab-active' : 'tab')}>Desktop</Tab>
				</TabList>

				<DevicePreview
					src={selectedDevice.capture}
					cutout={selectedDevice.cutout}
					cutoutMarginTop={selectedDevice.cutoutMarginTop}
					width={selectedDevice.width}
					height={selectedDevice.height}
					alt={`Capture of ${domain} on ${selectedDevice.name}`}
					{domain}
				/>
			</TabGroup>
		</div>

		<!-- Instructions -->
		<section class="mt-6">
			<ol class="space-y-4">
				<li>
					<h3 class="text-lg font-semibold">Step 1</h3>

					{#if selectedTab === 0}
						Connect to a WiFi network and
					{/if}

					<a
						class="link link-info"
						href={domainUrl}
						rel="noopener noreferrer"
						target="_blank"
					>
						Open the website
					</a>

					{#if selectedTab === 0}
						in Google Chrome
					{:else if selectedTab === 2 && isMacSafari}
						in Safari
					{:else if selectedTab === 2}
						in Chrome, Edge, or Brave
					{/if}
				</li>

				<li>
					<h3 class="text-lg font-semibold">Step 2</h3>

					{#if selectedTab === 0}
						Click the <kbd class="kbd kbd-sm">More</kbd> button

						<!--  -->
					{:else if selectedTab === 1}
						Click the <kbd class="kbd kbd-sm">Share</kbd> button

						<!--  -->
					{:else if isMacSafari}
						Click the <kbd class="kbd kbd-sm">Share</kbd> button in the toolbar

						<!--  -->
					{:else}
						Find the <kbd class="kbd kbd-sm">Install</kbd> button
					{/if}
				</li>

				<li>
					<h3 class="text-lg font-semibold">Step 3</h3>

					{#if selectedTab === 0}
						Click <kbd class="kbd kbd-sm">Install App</kbd>

						<div
							class="tooltip tooltip-bottom tooltip-primary mt-2 block text-left"
							data-tip="Try again later! Or just continue, it will still work"
						>
							<button class="btn btn-ghost no-animation btn-xs pl-0">Only see "Add to Home Screen"?</button>
						</div>

						<!--  -->
					{:else if selectedTab === 1}
						Click <kbd class="kbd kbd-sm">Add to Home Screen</kbd>

						<!--  -->
					{:else if isMacSafari}
						Choose <kbd class="kbd kbd-sm">Add to Dock</kbd>

						<!--  -->
					{:else}
						Click <kbd class="kbd kbd-sm">Install</kbd>
					{/if}
				</li>

				<li>
					<h3 class="text-lg font-semibold">Done! ✨</h3>

					{#if selectedTab === 0}
						Open the <code>{domain}</code> app from your Home Screen

						<!--  -->
					{:else if selectedTab === 1}
						Open the <code>{domain}</code> app from your Home Screen

						<!--  -->
					{:else if isMacSafari}
						Open the <code>{domain}</code> app from Launchpad or your Applications folder

						<!--  -->
					{:else}
						Open the <code>{domain}</code> app from your Desktop
					{/if}
				</li>
			</ol>
		</section>

		<section class="mt-12 grid place-items-center gap-3">
			<h2 class="text-lg font-semibold">Found this useful?</h2>

			<div class="flex gap-3">
				<!-- Copy button -->
				<button
					class="btn btn-ghost btn-outline btn-sm gap-2"
					type="button"
					on:click={copyUrl}
				>
					<!-- Heroicon name: outline/clipboard-copy -->
					<svg
						aria-hidden="true"
						class="h-5 w-5"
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
					class="btn btn-ghost btn-outline btn-sm gap-2"
					type="button"
					on:click={shareUrl}
				>
					<!-- Heroicon name: outline/share -->
					<svg
						aria-hidden="true"
						class="h-5 w-5"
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

			<p
				aria-live="polite"
				class="min-h-[1.25rem] text-sm text-base-content/80"
				role="status"
			>
				{feedback}
			</p>
		</section>
	</main>
</div>
