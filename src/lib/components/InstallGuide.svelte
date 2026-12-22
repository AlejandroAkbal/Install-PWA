<script>
	import { onMount, tick } from 'svelte'
	import { browser } from '$app/environment'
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
	// SSR defaults to Android (tab 0). When a non-Android or WebView client hydrates, mount
	// a fresh steps section onMount (matching DevicePreview) instead of shifting the SSR node.
	let stepsReady = !browser || (device.tab === 0 && !device.isWebView)
	/** @type {HTMLElement | undefined} */
	let stepsPaneEl
	/** @type {HTMLAnchorElement | undefined} */
	let openWebsiteLink
	/** @type {HTMLButtonElement | undefined} */
	let hintButton

	const initialActive = browser ? document.activeElement : null
	const focusedStepsControl =
		browser && initialActive instanceof HTMLElement && initialActive.closest('.steps-pane') != null
			? initialActive.tagName === 'BUTTON'
				? 'hint'
				: initialActive.tagName === 'A'
					? 'link'
					: 'any'
			: null

	onMount(async () => {
		if (!stepsReady) {
			stepsReady = true
			await tick()
			if (focusedStepsControl && (!document.activeElement || document.activeElement === document.body)) {
				const target =
					(focusedStepsControl === 'hint' ? hintButton : null) ||
					(focusedStepsControl === 'link' ? openWebsiteLink : null) ||
					stepsPaneEl?.querySelector('a, button')
				if (target instanceof HTMLElement) target.focus({ preventScroll: true })
			}
		}
	})

	const devices = previewDevices(domainUrl)

	$: selectedDevice = devices[selectedTab]
	$: isMacSafari = selectedTab === 2 && device.os === 'macos' && device.browser === 'safari'
	$: isEmbed = mode === 'embed'
	$: stepOffset = isEmbed ? 0 : 1
	$: stepHeadingClass = isEmbed
		? 'whitespace-nowrap text-[13px] font-semibold'
		: 'whitespace-nowrap text-[13px] font-semibold leading-5 md:text-base'

	/**
	 * @param {{ selected: boolean }} state
	 */
	function tabClass({ selected }) {
		return selected ? 'tab tab-active h-7 min-h-0 px-2.5 text-xs' : 'tab h-7 min-h-0 px-2.5 text-xs'
	}
</script>

<div
	class="contents"
	class:is-embed={isEmbed}
	class:is-full={!isEmbed}
>
	<TabGroup
		class={isEmbed
			? 'embed-tabgroup mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1'
			: 'guide-tabgroup mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 md:mt-2 md:gap-3'}
		defaultIndex={selectedTab}
		on:change={(e) => (selectedTab = e.detail)}
	>
		<TabList class="tabs-boxed tabs max-w-fit shrink-0 p-0">
			{#each TAB_LABELS as label}
				<Tab class={tabClass}>{label}</Tab>
			{/each}
		</TabList>

		<div
			class={isEmbed
				? 'embed-grid grid min-h-0 w-full max-w-4xl flex-1 gap-1'
				: 'guide-grid grid min-h-0 w-full max-w-5xl flex-1 gap-1'}
			class:has-banner={!isEmbed && device.isWebView}
		>
			<div class="preview-column flex h-full min-h-0 w-full flex-col items-center justify-center gap-1 self-stretch">
				<slot name="banner" />
				<DevicePreview
					src={selectedDevice.capture}
					cutout={selectedDevice.cutout}
					cutoutMarginTop={selectedDevice.cutoutMarginTop}
					width={selectedDevice.width}
					height={selectedDevice.height}
					alt={`Capture of ${domain} on ${selectedDevice.name}`}
					{domain}
					deferHydration={!isEmbed && device.isWebView}
				/>
			</div>

			{#if stepsReady}
				<section
					bind:this={stepsPaneEl}
					aria-label="Installation steps"
					class="steps-pane min-w-0"
					class:guide-steps={!isEmbed}
					class:embed-steps={isEmbed}
				>
					<ol
						class={isEmbed
							? 'guide-list space-y-1 text-[13px] leading-[1.3]'
							: 'guide-list space-y-1 text-sm leading-[1.3] md:space-y-4 md:text-base md:leading-snug'}
					>
						{#if !isEmbed}
							<li class="step-row">
								<h3 class={stepHeadingClass}>Step 1</h3>

								<div>
									{#if selectedTab === 0}
										Connect to a WiFi network and
									{/if}

									<a
										bind:this={openWebsiteLink}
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

						<li class="step-row">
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

						<li class="step-row">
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
											bind:this={hintButton}
											class={isEmbed
												? 'link-hover link text-left text-[13px] font-normal text-base-content/75'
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

						<li class="step-row">
							<h3 class={stepHeadingClass}>Done! ✨</h3>

							<div>
								{#if selectedTab === 0 || selectedTab === 1}
									Open the <code
										class="domain-code"
										title={domain}>{domain}</code
									> app from your Home Screen
								{:else if isMacSafari}
									Open the <code
										class="domain-code"
										title={domain}>{domain}</code
									> app from Launchpad or your Applications folder
								{:else}
									Open the <code
										class="domain-code"
										title={domain}>{domain}</code
									> app from your Desktop
								{/if}
							</div>
						</li>
					</ol>
				</section>
			{/if}
		</div>
	</TabGroup>
</div>

<style>
	/* Shared base grid: stacked preview over steps with safe centering so steps never spill over siblings. */
	.embed-grid,
	.guide-grid {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		align-items: center;
		align-items: safe center;
	}

	.steps-pane {
		align-self: center;
		align-self: safe center;
	}

	.step-row {
		display: grid;
		grid-template-columns: 3.5rem minmax(0, 1fr);
		align-items: baseline;
		column-gap: 0.5rem;
	}

	@media (min-width: 390px) {
		.guide-steps .step-row {
			grid-template-columns: 4rem minmax(0, 1fr);
		}
	}

	.domain-code {
		display: inline-block;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		vertical-align: bottom;
	}

	/* Keep the hint's tooltip inside the viewport without overflowing right edges. */
	.hint-tooltip:before {
		max-width: min(14rem, calc(100vw - 5.5rem));
		right: 0;
		left: auto;
		transform: none;
	}

	/*
	 * Embed layout partition (zero dead zones):
	 * - height <= 299px OR (width <= 479px and height <= 359px): hide preview, single-column steps
	 * - width >= 480px and height >= 300px: side-by-side preview and steps
	 * - width <= 479px and height >= 360px: stacked preview over steps (base)
	 */
	@media (min-width: 480px) and (min-height: 300px) {
		.embed-grid {
			grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
			grid-template-rows: minmax(min-content, 1fr);
			gap: 0.75rem;
		}

		.embed-steps .step-row {
			display: block;
		}

		.embed-steps .step-row h3 {
			margin-bottom: 0.125rem;
		}
	}

	/* Spacious embed typography and spacing require both width and height headroom. */
	@media (min-width: 640px) and (min-height: 360px) {
		.is-embed :global(.embed-tabgroup) {
			margin-top: 0.5rem;
			gap: 0.625rem;
		}

		.is-embed :global(.tabs) {
			padding: 0.125rem;
		}

		.is-embed :global(.tab) {
			height: 2rem;
			padding-left: 0.75rem;
			padding-right: 0.75rem;
			font-size: 0.875rem;
		}

		.embed-grid {
			gap: 1rem;
		}

		.embed-steps .guide-list {
			font-size: 0.875rem;
			line-height: 1.375;
		}

		.embed-steps .guide-list > li + li {
			margin-top: 0.625rem;
		}

		.embed-steps .guide-list h3,
		.embed-steps .guide-list button {
			font-size: 0.875rem;
		}
	}

	@media (max-height: 299px), (max-width: 479px) and (max-height: 359px) {
		.embed-grid {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(min-content, 1fr);
		}

		.embed-grid .preview-column,
		.embed-grid :global(.preview-stage) {
			display: none;
		}
	}

	/* Tiny embed heights (any width): keep tabs, steps, hint, and Done inside the frame. */
	@media (max-height: 220px) {
		.is-embed :global(.embed-tabgroup) {
			margin-top: 0.125rem;
			gap: 0.125rem;
		}

		.is-embed :global(.tabs) {
			padding: 0;
		}

		.is-embed :global(.tab) {
			height: 1.5rem;
			padding-left: 0.5rem;
			padding-right: 0.5rem;
			font-size: 0.75rem;
		}

		.embed-steps .guide-list {
			font-size: 0.8125rem;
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

	@media (max-width: 479px) and (max-height: 220px) {
		.embed-steps .domain-code {
			max-width: 14ch;
		}
	}

	/*
	 * Full-guide layout partition (zero dead zones):
	 * - height <= 359px OR (width <= 599px and height <= 459px): hide preview, single-column steps
	 * - width >= 600px and 360px <= height <= 659px: compact landscape side-by-side
	 * - width >= 768px and height >= 660px: desktop side-by-side
	 * - (width <= 599px and height >= 460px) OR (600px <= width <= 767px and height >= 660px):
	 *   stacked preview over steps (base)
	 */
	@media (min-width: 640px) and (min-height: 660px) {
		.is-full :global(.tabs) {
			padding: 0.25rem;
		}

		.is-full :global(.tab) {
			height: 2rem;
			padding-left: 0.75rem;
			padding-right: 0.75rem;
			font-size: 0.875rem;
		}
	}

	@media (min-width: 768px) and (min-height: 660px) {
		.guide-grid {
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
			grid-template-rows: minmax(min-content, 1fr);
			gap: 2rem;
		}

		.guide-steps .step-row {
			display: block;
		}

		.guide-steps .step-row h3 {
			margin-bottom: 0.125rem;
		}
	}

	@media (min-width: 600px) and (min-height: 360px) and (max-height: 659px) {
		.guide-grid {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			grid-template-rows: minmax(min-content, 1fr);
			gap: 0.75rem;
		}

		.is-full :global(.guide-tabgroup) {
			margin-top: 0.25rem;
			gap: 0.375rem;
		}

		.is-full :global(.tabs) {
			padding: 0.125rem;
		}

		.guide-steps .guide-list {
			font-size: 0.875rem;
			line-height: 1.25;
		}

		.guide-steps .guide-list > li + li {
			margin-top: 0.125rem;
		}

		.guide-steps .guide-list h3,
		.guide-steps .guide-list button {
			font-size: 0.875rem;
			line-height: 1.25;
		}
	}

	@media (max-height: 359px), (max-width: 599px) and (max-height: 459px) {
		.guide-grid {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(min-content, 1fr);
		}

		.guide-grid.has-banner {
			grid-template-rows: auto minmax(min-content, 1fr);
		}

		.guide-grid:not(.has-banner) .preview-column {
			display: none;
		}

		.guide-grid.has-banner .preview-column {
			height: auto;
			justify-content: flex-start;
		}

		.guide-grid :global(.preview-stage) {
			display: none;
		}

		.is-full :global(.guide-tabgroup) {
			margin-top: 0.125rem;
			gap: 0.25rem;
		}

		.is-full :global(.tabs) {
			padding: 0;
		}

		.is-full :global(.tab) {
			height: 1.625rem;
			padding-left: 0.625rem;
			padding-right: 0.625rem;
			font-size: 0.75rem;
		}

		.guide-steps .guide-list {
			font-size: 0.875rem;
			line-height: 1.2;
		}

		.guide-steps .guide-list > li + li {
			margin-top: 0;
		}

		.guide-steps .guide-list h3,
		.guide-steps .guide-list button {
			font-size: 0.875rem;
			line-height: 1.2;
		}

		.guide-steps .guide-list kbd {
			height: 1.125rem;
			min-height: 0;
		}
	}

	/*
	 * Short landscape guide viewports: place the Android hint inline with Step 3 so
	 * Row 3 stays single-line across every OS.
	 */
	@media (min-width: 480px) and (max-height: 359px) {
		.guide-steps .hint-tooltip {
			display: inline-block;
			margin-top: 0;
			margin-left: 0.5rem;
		}
	}

	/* Very narrow + short guide viewports: tighten step copy to >=12px so all 4 steps fit. */
	@media (max-width: 479px) and (max-height: 399px) {
		.guide-steps .guide-list,
		.guide-steps .guide-list h3,
		.guide-steps .guide-list button {
			font-size: 0.75rem;
			line-height: 1.15;
		}

		.guide-steps .guide-list kbd {
			font-size: 0.75rem;
		}

		.guide-steps .hint-tooltip {
			margin-top: 0;
		}

		.guide-steps .domain-code {
			max-width: 14ch;
		}
	}
</style>
