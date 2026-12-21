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
		? 'grid grid-cols-[3.5rem_1fr] items-baseline gap-x-2 min-[480px]:block'
		: 'grid grid-cols-[3.5rem_1fr] items-baseline gap-x-2 md:block'
	$: stepHeadingClass = isEmbed
		? 'whitespace-nowrap text-[13px] font-semibold min-[480px]:mb-0.5 sm:text-sm'
		: 'whitespace-nowrap text-[13px] font-semibold leading-5 md:mb-0.5 md:text-base'

	/**
	 * @param {{ selected: boolean }} state
	 */
	function tabClass({ selected }) {
		return selected
			? 'tab tab-active h-7 min-h-0 px-2.5 text-xs sm:h-8 sm:px-3 sm:text-sm'
			: 'tab h-7 min-h-0 px-2.5 text-xs sm:h-8 sm:px-3 sm:text-sm'
	}
</script>

<TabGroup
	class={isEmbed
		? 'mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 sm:mt-2 sm:gap-2.5'
		: 'guide-tabgroup mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 md:mt-2 md:gap-3'}
	defaultIndex={selectedTab}
	on:change={(e) => (selectedTab = e.detail)}
>
	<TabList class="tabs-boxed tabs max-w-fit shrink-0 p-0 sm:p-0.5 md:p-1">
		{#each TAB_LABELS as label}
			<Tab class={tabClass}>{label}</Tab>
		{/each}
	</TabList>

	<div
		class={isEmbed
			? 'grid min-h-0 w-full max-w-4xl flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] items-center gap-1 min-[480px]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] min-[480px]:grid-rows-[minmax(0,1fr)] min-[480px]:gap-3 sm:gap-4'
			: 'guide-grid grid min-h-0 w-full max-w-5xl flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] items-center gap-1 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:gap-8'}
	>
		<DevicePreview
			src={selectedDevice.capture}
			cutout={selectedDevice.cutout}
			cutoutMarginTop={selectedDevice.cutoutMarginTop}
			width={selectedDevice.width}
			height={selectedDevice.height}
			alt={`Capture of ${domain} on ${selectedDevice.name}`}
			{domain}
		/>

		<section
			aria-label="Installation steps"
			class="min-w-0 self-center"
			class:guide-steps={!isEmbed}
			class:embed-steps={isEmbed}
		>
			<ol
				class={isEmbed
					? 'guide-list space-y-1 text-[13px] leading-[1.3] sm:space-y-2.5 sm:text-sm sm:leading-snug'
					: 'guide-list space-y-1 text-sm leading-[1.3] md:space-y-4 md:text-base md:leading-snug'}
			>
				{#if !isEmbed}
					<li class={stepRowClass}>
						<h3 class={stepHeadingClass}>Step 1</h3>

						<div>
							{#if selectedTab === 0}
								Connect to a WiFi network and
							{/if}

							<a
								class="link link-info whitespace-nowrap"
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
								class="hint-tooltip tooltip tooltip-top tooltip-primary mt-0.5 block w-fit text-left"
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

<style>
	/* Keep the hint's tooltip inside narrow mobile viewports without changing the button. */
	.hint-tooltip:before {
		max-width: min(14rem, calc(100vw - 5.5rem));
	}

	@media (max-width: 639px) {
		.hint-tooltip:before {
			right: 0;
			left: auto;
			transform: none;
		}
	}

	/* Landscape phones: keep the preview beside the steps instead of crushing it into a sliver. */
	@media (orientation: landscape) and (min-width: 600px) and (max-height: 480px) {
		.guide-grid {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr);
			gap: 0.75rem;
		}

		.guide-tabgroup {
			margin-top: 0.25rem;
			gap: 0.5rem;
		}

		.guide-grid .guide-steps .guide-list {
			font-size: 0.875rem;
			line-height: 1.2;
		}

		.guide-grid .guide-steps .guide-list > li {
			display: grid;
			grid-template-columns: 3.25rem minmax(0, 1fr);
			align-items: baseline;
			column-gap: 0.5rem;
		}

		.guide-grid .guide-steps .guide-list > li + li {
			margin-top: 0.125rem;
		}

		.guide-grid .guide-steps .guide-list h3 {
			margin-bottom: 0;
			font-size: 0.875rem;
			line-height: 1.2;
		}

		.guide-grid .guide-steps .guide-list button {
			font-size: 0.875rem;
			line-height: 1.2;
		}
	}

	/* Tiny embed iframes: tighten step rows so every step and Done stay in view. */
	@media (max-width: 479px) and (max-height: 220px) {
		.embed-steps .guide-list {
			line-height: 1.2;
		}

		.embed-steps .guide-list > li + li {
			margin-top: 0.125rem;
		}

		.embed-steps .guide-list kbd {
			height: 1.25rem;
			min-height: 0;
		}
	}
</style>
