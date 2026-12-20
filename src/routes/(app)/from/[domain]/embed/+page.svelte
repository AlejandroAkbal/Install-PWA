<script>
	import { Tab, TabGroup, TabList } from '@rgossiaux/svelte-headlessui'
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
</script>

<div class="via-base-0 bg-gradient-to-b from-base-100">
	<main class="container mx-auto px-4 py-6 sm:px-6 lg:px-8">
		<!-- Head -->
		<section>
			<div class="grid place-items-center gap-3">
				<h1 class="text-lg">
					Install the
					<output>{domain}</output>
					app in 2 simple steps
				</h1>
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
					<h3 class="text-lg font-semibold">Step 2</h3>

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
	</main>
</div>
