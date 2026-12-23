<script>
	import { onMount, tick } from 'svelte'
	import { browser } from '$app/environment'
	import { Tab, TabGroup, TabList } from '@rgossiaux/svelte-headlessui'
	import DevicePreview from '$lib/components/DevicePreview.svelte'
	import {
		DEVICE_INIT_SCRIPT,
		deviceKey,
		previewDevices,
		syncDeviceDataset,
		tabIndexForDeviceKey
	} from '$lib/device.js'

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
	let hydrated = browser && document.documentElement.dataset.hydrated === '1'
	/** @type {HTMLDivElement | undefined} */
	let tabGroupEl

	onMount(async () => {
		if (!hydrated) {
			const active = document.activeElement
			const focusedRadioTab =
				active instanceof HTMLInputElement && active.classList.contains('guide-radio')
					? tabIndexForDeviceKey(active.value)
					: null
			if (document.documentElement.dataset.device) {
				selectedTab = tabIndexForDeviceKey(document.documentElement.dataset.device)
			}
			hydrated = true
			syncDeviceDataset(device)
			document.documentElement.dataset.hydrated = '1'
			if (focusedRadioTab !== null) {
				await tick()
				const target = tabGroupEl?.querySelectorAll('[role="tab"]')[focusedRadioTab]
				if (target instanceof HTMLElement) target.focus({ preventScroll: true })
			}
			return
		}
		syncDeviceDataset(device)
		document.documentElement.dataset.hydrated = '1'
	})

	$: devices = previewDevices(domainUrl, device)
	$: isMacSafari = selectedTab === 2 && deviceKey(device) === 'mac-safari'
	$: selectedKey = selectedTab === 0 ? 'android' : selectedTab === 1 ? 'ios' : isMacSafari ? 'mac-safari' : 'desktop'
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

<svelte:head>
	{@html `<script>${DEVICE_INIT_SCRIPT}</script>`}
</svelte:head>

<div
	class="guide-root contents"
	class:is-embed={isEmbed}
	class:is-full={!isEmbed}
>
	<div
		bind:this={tabGroupEl}
		class={isEmbed
			? 'embed-tabgroup mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1'
			: 'guide-tabgroup mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 md:mt-2 md:gap-3'}
	>
		{#if !hydrated}
			<input
				checked
				class="guide-radio sr-only"
				id="guide-tab-android"
				name="guide-device-tab"
				type="radio"
				value="android"
			/>
			<input
				class="guide-radio sr-only"
				id="guide-tab-ios"
				name="guide-device-tab"
				type="radio"
				value="ios"
			/>
			<input
				class="guide-radio sr-only"
				id="guide-tab-desktop"
				name="guide-device-tab"
				type="radio"
				value="desktop"
			/>
			<div class="guide-nojs-tablist tabs-boxed tabs max-w-fit shrink-0 p-0">
				<label
					class="tab h-7 min-h-0 px-2.5 text-xs"
					data-tab="android"
					for="guide-tab-android">Android</label
				>
				<label
					class="tab h-7 min-h-0 px-2.5 text-xs"
					data-tab="ios"
					for="guide-tab-ios">iOS / iPadOS</label
				>
				<label
					class="tab h-7 min-h-0 px-2.5 text-xs"
					data-tab="desktop"
					for="guide-tab-desktop">Desktop</label
				>
			</div>
		{:else}
			<TabGroup
				class="contents"
				defaultIndex={selectedTab}
				on:change={(e) => (selectedTab = e.detail)}
			>
				<TabList class="tabs-boxed tabs max-w-fit shrink-0 p-0">
					{#each TAB_LABELS as label}
						<Tab class={tabClass}>{label}</Tab>
					{/each}
				</TabList>
			</TabGroup>
		{/if}

		<div
			class={isEmbed
				? 'embed-grid grid min-h-0 w-full max-w-4xl flex-1 gap-1'
				: 'guide-grid grid min-h-0 w-full max-w-5xl flex-1 gap-1'}
			class:has-banner={!isEmbed && device.isWebView}
		>
			<div class="preview-column flex h-full min-h-0 w-full flex-col items-center justify-center gap-1 self-stretch">
				<slot name="banner" />
				<div class="preview-stage flex h-full min-h-0 w-full flex-1 items-center justify-center self-stretch">
					{#each devices as item, i (item.key)}
						{#if !hydrated || selectedTab === i}
							<DevicePreview
								alt={`Capture of ${domain} on ${item.name}`}
								cutout={item.cutout}
								cutoutMarginTop={item.cutoutMarginTop}
								deviceFor={item.forDevices}
								{domain}
								height={item.height}
								isDesktop={i === 2}
								lazy={!hydrated}
								src={item.capture}
								width={item.width}
							/>
						{/if}
					{/each}
				</div>
			</div>

			<section
				aria-label="Installation steps"
				class="steps-pane min-w-0"
				class:embed-steps={isEmbed}
				class:guide-steps={!isEmbed}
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
								{#if !hydrated || selectedKey === 'android'}
									<span data-for="android">Connect to a WiFi network and</span>
								{/if}

								<a
									class="link link-info whitespace-nowrap"
									href={domainUrl}
									rel="noopener noreferrer"
									target="_blank"
								>
									Open the website
								</a>

								{#if !hydrated || selectedKey === 'android'}
									<span data-for="android">in Google Chrome</span>
								{/if}
								{#if !hydrated || selectedKey === 'mac-safari'}
									<span data-for="mac-safari">in Safari</span>
								{/if}
								{#if !hydrated || selectedKey === 'desktop'}
									<span data-for="desktop">in Chrome, Edge, or Brave</span>
								{/if}
							</div>
						</li>
					{/if}

					<li class="step-row">
						<h3 class={stepHeadingClass}>
							Step {1 + stepOffset}
						</h3>

						<div>
							{#if !hydrated || selectedKey === 'android'}
								<span data-for="android">Click the <kbd class="kbd kbd-sm">More</kbd> button</span>
							{/if}
							{#if !hydrated || selectedKey === 'ios'}
								<span data-for="ios">Click the <kbd class="kbd kbd-sm">Share</kbd> button</span>
							{/if}
							{#if !hydrated || selectedKey === 'mac-safari'}
								<span data-for="mac-safari">Click the <kbd class="kbd kbd-sm">Share</kbd> button in the toolbar</span>
							{/if}
							{#if !hydrated || selectedKey === 'desktop'}
								<span data-for="desktop">Find the <kbd class="kbd kbd-sm">Install</kbd> button</span>
							{/if}
						</div>
					</li>

					<li class="step-row">
						<h3 class={stepHeadingClass}>
							Step {2 + stepOffset}
						</h3>

						<div>
							{#if !hydrated || selectedKey === 'android'}
								<span data-for="android">Click <kbd class="kbd kbd-sm">Install App</kbd></span>

								<div
									class="hint-tooltip tooltip tooltip-top tooltip-primary mt-0.5 block w-fit text-left"
									data-for="android"
									data-tip="Try again later! Or just continue, it will still work"
								>
									<button
										class={isEmbed
											? 'link-hover link text-left text-[13px] font-normal text-base-content/75'
											: 'link-hover link text-left text-sm font-normal text-base-content/75'}
										type="button"
									>
										Only see "Add to Home Screen"?
									</button>
								</div>
							{/if}
							{#if !hydrated || selectedKey === 'ios'}
								<span data-for="ios">Click <kbd class="kbd kbd-sm">Add to Home Screen</kbd></span>
							{/if}
							{#if !hydrated || selectedKey === 'mac-safari'}
								<span data-for="mac-safari">Choose <kbd class="kbd kbd-sm">Add to Dock</kbd></span>
							{/if}
							{#if !hydrated || selectedKey === 'desktop'}
								<span data-for="desktop">Click <kbd class="kbd kbd-sm">Install</kbd></span>
							{/if}
						</div>
					</li>

					<li class="step-row">
						<h3 class={stepHeadingClass}>Done! ✨</h3>

						<div>
							Open the <code
								class="domain-code"
								title={domain}>{domain}</code
							>
							app
							{#if !hydrated || selectedKey === 'android' || selectedKey === 'ios'}
								<span data-for="android ios">from your Home Screen</span>
							{/if}
							{#if !hydrated || selectedKey === 'mac-safari'}
								<span data-for="mac-safari">from Launchpad or your Applications folder</span>
							{/if}
							{#if !hydrated || selectedKey === 'desktop'}
								<span data-for="desktop">from your Desktop</span>
							{/if}
						</div>
					</li>
				</ol>
			</section>
		</div>
	</div>
</div>

<style>
	/*
	 * Pre-hydration (JS boot script in <head>) and no-JS (CSS radio inputs) device filtering.
	 * Once Svelte hydrates and sets data-hydrated="1", Svelte owns active tab/preview/steps.
	 */
	:global(html[data-device='android']:not([data-hydrated='1']))
		.guide-root
		:global([data-for]:not([data-for~='android'])),
	:global(html[data-device='ios']:not([data-hydrated='1'])) .guide-root :global([data-for]:not([data-for~='ios'])),
	:global(html[data-device='desktop']:not([data-hydrated='1']))
		.guide-root
		:global([data-for]:not([data-for~='desktop'])),
	:global(html[data-device='mac-safari']:not([data-hydrated='1']))
		.guide-root
		:global([data-for]:not([data-for~='mac-safari'])),
	:global(html:not([data-device]))
		.guide-radio[value='android']:checked
		~ .guide-grid
		:global([data-for]:not([data-for~='android'])),
	:global(html:not([data-device]))
		.guide-radio[value='android']:checked
		~ .embed-grid
		:global([data-for]:not([data-for~='android'])),
	:global(html:not([data-device]))
		.guide-radio[value='ios']:checked
		~ .guide-grid
		:global([data-for]:not([data-for~='ios'])),
	:global(html:not([data-device]))
		.guide-radio[value='ios']:checked
		~ .embed-grid
		:global([data-for]:not([data-for~='ios'])),
	:global(html:not([data-device]))
		.guide-radio[value='desktop']:checked
		~ .guide-grid
		:global([data-for]:not([data-for~='desktop'])),
	:global(html:not([data-device]))
		.guide-radio[value='desktop']:checked
		~ .embed-grid
		:global([data-for]:not([data-for~='desktop'])) {
		display: none !important;
	}

	:global(html[data-device='mac-safari']:not([data-hydrated='1'])) .guide-root :global(.preview-desktop-cutout) {
		display: none !important;
	}

	:global(html[data-device='mac-safari']:not([data-hydrated='1'])) .guide-root :global(.preview-desktop-capture) {
		margin-top: 0 !important;
	}

	:global(html[data-device='android']:not([data-hydrated='1'])) .guide-nojs-tablist [data-tab='android'],
	:global(html[data-device='ios']:not([data-hydrated='1'])) .guide-nojs-tablist [data-tab='ios'],
	:global(html[data-device='desktop']:not([data-hydrated='1'])) .guide-nojs-tablist [data-tab='desktop'],
	:global(html[data-device='mac-safari']:not([data-hydrated='1'])) .guide-nojs-tablist [data-tab='desktop'],
	:global(html:not([data-device])) .guide-radio[value='android']:checked ~ .guide-nojs-tablist [data-tab='android'],
	:global(html:not([data-device])) .guide-radio[value='ios']:checked ~ .guide-nojs-tablist [data-tab='ios'],
	:global(html:not([data-device])) .guide-radio[value='desktop']:checked ~ .guide-nojs-tablist [data-tab='desktop'] {
		--tw-bg-opacity: 1;
		background-color: var(--fallback-p, oklch(var(--p) / var(--tw-bg-opacity)));
		--tw-text-opacity: 1;
		color: var(--fallback-pc, oklch(var(--pc) / var(--tw-text-opacity)));
	}

	:global(html:not([data-hydrated='1']))
		.guide-radio[value='android']:focus-visible
		~ .guide-nojs-tablist
		[data-tab='android'],
	:global(html:not([data-hydrated='1'])) .guide-radio[value='ios']:focus-visible ~ .guide-nojs-tablist [data-tab='ios'],
	:global(html:not([data-hydrated='1']))
		.guide-radio[value='desktop']:focus-visible
		~ .guide-nojs-tablist
		[data-tab='desktop'] {
		outline: 2px solid currentColor;
		outline-offset: -5px;
	}

	/*
	 * The preview fills whatever vertical space the surrounding flex/grid layout
	 * leaves for it, and the frame derives its width from the container's height
	 * and width through container query units so it never overflows.
	 */
	.preview-stage {
		container-type: size;
	}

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
		.embed-grid .preview-stage {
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

		.guide-grid.has-banner,
		:global(html[data-webview='1']:not([data-hydrated='1'])) .guide-grid {
			grid-template-rows: auto minmax(min-content, 1fr);
		}

		:global(html:not([data-hydrated='1']):not([data-webview='1'])) .guide-grid .preview-column,
		:global(html[data-hydrated='1']) .guide-grid:not(.has-banner) .preview-column {
			display: none;
		}

		.guide-grid.has-banner .preview-column,
		:global(html[data-webview='1']:not([data-hydrated='1'])) .guide-grid .preview-column {
			height: auto;
			justify-content: flex-start;
		}

		.guide-grid .preview-stage {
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
