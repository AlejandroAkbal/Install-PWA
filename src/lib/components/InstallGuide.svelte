<script>
	import { Tab, TabGroup, TabList } from '@rgossiaux/svelte-headlessui'
	import DevicePreview from '$lib/components/DevicePreview.svelte'
	import { previewDevices } from '$lib/device.js'

	const TAB_LABELS = ['Android', 'iOS / iPadOS', 'Desktop']

	/** @type {string} */
	export let domain
	/** @type {string} */
	export let domainUrl
	/** @type {import('$lib/device.js').DeviceInfo} */
	export let device
	/** @type {'full' | 'embed'} */
	export let mode = 'full'

	/**
	 * 0 - Android
	 * 1 - iOS / iPadOS
	 * 2 - Desktop
	 */
	let selectedTab = device.tab

	const devices = previewDevices(domainUrl)

	$: selectedDevice = devices[selectedTab]
	$: isMacSafari = selectedTab === 2 && device.os === 'macos' && device.browser === 'safari'
	$: isEmbed = mode === 'embed'
	$: stepOffset = isEmbed ? 0 : 1
	$: stepRowClass = isEmbed
		? 'grid grid-cols-[4.5rem_1fr] items-baseline gap-x-2 sm:block'
		: 'grid grid-cols-[4.75rem_1fr] items-baseline gap-x-2 md:block'
	$: stepHeadingClass = isEmbed
		? 'text-sm font-semibold sm:mb-0.5 sm:text-base'
		: 'text-sm font-semibold md:mb-0.5 md:text-base'

	/**
	 * @param {{ selected: boolean }} state
	 */
	function tabClass({ selected }) {
		return selected ? 'tab tab-active h-8 min-h-0 px-3 text-sm' : 'tab h-8 min-h-0 px-3 text-sm'
	}
</script>

<TabGroup
	class={isEmbed
		? 'mt-2.5 flex w-full flex-col items-center gap-3 sm:mt-3 sm:gap-4'
		: 'mt-2.5 flex w-full flex-col items-center gap-3 md:mt-3 md:gap-4'}
	defaultIndex={selectedTab}
	on:change={(e) => (selectedTab = e.detail)}
>
	<TabList class="tabs-boxed tabs max-w-fit p-1">
		{#each TAB_LABELS as label}
			<Tab class={tabClass}>{label}</Tab>
		{/each}
	</TabList>

	<div
		class={isEmbed
			? 'grid w-full max-w-4xl grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] sm:items-start sm:gap-6'
			: 'grid w-full max-w-5xl grid-cols-1 items-center gap-3 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start md:gap-8'}
	>
		<DevicePreview
			src={selectedDevice.capture}
			cutout={selectedDevice.cutout}
			cutoutMarginTop={selectedDevice.cutoutMarginTop}
			width={selectedDevice.width}
			height={selectedDevice.height}
			alt={`Capture of ${domain} on ${selectedDevice.name}`}
			{domain}
			variant={mode}
		/>

		<section
			aria-label="Installation steps"
			class={isEmbed ? 'sm:pt-3' : 'md:pt-4'}
		>
			<ol
				class={isEmbed
					? 'space-y-2 text-sm leading-snug sm:space-y-3.5 sm:text-base'
					: 'space-y-2 text-sm leading-snug md:space-y-4 md:text-base'}
			>
				{#if !isEmbed}
					<li class={stepRowClass}>
						<h3 class={stepHeadingClass}>Step 1</h3>

						<div>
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
						</div>
					</li>
				{/if}

				<li class={stepRowClass}>
					<h3 class={stepHeadingClass}>
						Step {1 + stepOffset}
					</h3>

					<div>
						{#if selectedTab === 0}
							Click the <kbd class="kbd kbd-sm">More</kbd> button
						{:else if selectedTab === 1}
							Click the <kbd class="kbd kbd-sm">Share</kbd> button
						{:else if isMacSafari}
							Click the <kbd class="kbd kbd-sm">Share</kbd> button in the toolbar
						{:else}
							Find the <kbd class="kbd kbd-sm">Install</kbd> button
						{/if}
					</div>
				</li>

				<li class={stepRowClass}>
					<h3 class={stepHeadingClass}>
						Step {2 + stepOffset}
					</h3>

					<div>
						{#if selectedTab === 0}
							Click <kbd class="kbd kbd-sm">Install App</kbd>

							<div
								class="tooltip tooltip-top tooltip-primary mt-1 block w-fit text-left"
								data-tip="Try again later! Or just continue, it will still work"
							>
								<button
									class={isEmbed
										? 'link-hover link text-left text-[13px] font-normal text-base-content/75 sm:text-sm'
										: 'link-hover link text-left text-sm font-normal text-base-content/75'}
									type="button"
								>
									Only see "Add to Home Screen"?
								</button>
							</div>
						{:else if selectedTab === 1}
							Click <kbd class="kbd kbd-sm">Add to Home Screen</kbd>
						{:else if isMacSafari}
							Choose <kbd class="kbd kbd-sm">Add to Dock</kbd>
						{:else}
							Click <kbd class="kbd kbd-sm">Install</kbd>
						{/if}
					</div>
				</li>

				<li class={stepRowClass}>
					<h3 class={stepHeadingClass}>Done! ✨</h3>

					<div>
						{#if selectedTab === 0 || selectedTab === 1}
							Open the <code>{domain}</code> app from your Home Screen
						{:else if isMacSafari}
							Open the <code>{domain}</code> app from Launchpad or your Applications folder
						{:else}
							Open the <code>{domain}</code> app from your Desktop
						{/if}
					</div>
				</li>
			</ol>
		</section>
	</div>
</TabGroup>
