<script>
	import { onMount, tick } from 'svelte'

	/** @type {string} */
	export let src
	/** @type {string | null} */
	export let cutout = null
	/** @type {number} */
	export let cutoutMarginTop = 0
	/** @type {number} */
	export let width
	/** @type {number} */
	export let height
	/** @type {string} */
	export let alt
	/** @type {string} */
	export let domain = ''
	/** @type {string | undefined} */
	export let deviceFor = undefined
	/** @type {boolean} */
	export let isDesktop = false
	/** @type {boolean} */
	export let lazy = true

	/** @type {boolean} */
	let failed = false
	/** @type {HTMLImageElement | undefined} */
	let image
	let lastSrc = ''

	/**
	 * Reflect an image that already failed before hydration attached the error
	 * listener. Successful SSR renders stay visible without JS.
	 */
	function syncImageStatus() {
		if (!image || !image.complete) return
		failed = image.naturalWidth === 0
	}

	$: if (src !== lastSrc) {
		lastSrc = src
		failed = false
		tick().then(syncImageStatus)
	}

	onMount(() => {
		syncImageStatus()
	})

	$: ratio = width / height
	// Percentage margin-top resolves against container width, so cutoutMarginTop / width
	// shifts the capture down by the exact cutout offset while keeping the <img> static so
	// its no-JS ::before fallback positions against .preview-device and covers the full frame.
	$: marginTop = `${(cutoutMarginTop / width) * 100}%`
	$: fallbackText = `Preview unavailable\nYou can still install ${domain} using the steps shown.`
</script>

<figure
	class="preview-frame relative m-0 overflow-hidden rounded-md border-0 bg-base-200 shadow-xl"
	class:portrait={ratio < 1}
	data-for={deviceFor}
	style={`--preview-ratio-number: ${ratio}; aspect-ratio: ${width} / ${height};`}
	aria-label={alt}
>
	{#if failed}
		<div
			class="preview-fallback absolute inset-0 flex flex-col items-center justify-center gap-1 overflow-hidden bg-base-200 p-3 text-center text-sm text-base-content/70 [overflow-wrap:anywhere]"
			role="status"
		>
			<span class="font-semibold">Preview unavailable</span>
			<span class="preview-fallback-detail max-w-full">You can still install {domain} using the steps shown.</span>
		</div>
	{:else}
		<div
			class="preview-device absolute left-0 top-0 w-full overflow-hidden"
			style={`aspect-ratio: ${width} / ${height};`}
		>
			<img
				bind:this={image}
				{src}
				{alt}
				{width}
				{height}
				loading={lazy ? 'lazy' : undefined}
				decoding="async"
				data-fallback={fallbackText}
				class="preview-capture block h-full w-full max-w-none object-cover object-top text-transparent"
				class:preview-desktop-capture={isDesktop}
				style={`margin-top: ${marginTop};`}
				on:error={() => (failed = true)}
			/>

			{#if cutout}
				<div
					class="pointer-events-none absolute inset-0 z-[1] bg-black/45"
					class:preview-desktop-cutout={isDesktop}
					aria-hidden="true"
				></div>

				<img
					src={cutout}
					alt=""
					aria-hidden="true"
					{width}
					{height}
					loading={lazy ? 'lazy' : undefined}
					decoding="async"
					class="pointer-events-none absolute inset-0 z-[2] h-full w-full object-contain"
					class:preview-desktop-cutout={isDesktop}
				/>
			{/if}
		</div>
	{/if}
</figure>

<style>
	.preview-frame {
		width: min(100cqw, calc(100cqh * var(--preview-ratio-number)));
		max-height: 100%;
	}

	/*
	 * Progressive-enhancement fallback when JS is disabled and the capture fails:
	 * loaded <img> elements are replaced elements and never generate ::before, while
	 * broken <img> elements render ::before above the overlay and cutout cleanly.
	 */
	.preview-capture::before {
		content: attr(data-fallback);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		position: absolute;
		inset: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.75rem;
		text-align: center;
		font-size: 0.875rem;
		line-height: 1.35;
		font-weight: 500;
		background-color: var(--fallback-b2, oklch(var(--b2) / 1));
		color: var(--fallback-bc, oklch(var(--bc) / 0.7));
	}

	/*
	 * When the stage is short, a portrait phone capture would shrink into a narrow
	 * centered thumbnail. Fill the stage width instead and crop the device around
	 * the install menu focus so the preview stays legible and undistorted.
	 */
	@container (max-height: 420px) {
		.preview-frame.portrait {
			width: 100cqw;
			height: 100cqh;
			aspect-ratio: auto;
		}

		.preview-frame.portrait .preview-device {
			top: 50%;
			transform: translateY(-64%);
		}

		.preview-frame.portrait .preview-capture::before {
			top: 64%;
			bottom: auto;
			height: calc(100cqh + 2px);
			transform: translateY(-50%);
		}
	}

	/*
	 * On short preview stages, hide the secondary fallback sentence so the primary
	 * status label stays centered and unclipped.
	 */
	@container (max-height: 120px) {
		.preview-fallback {
			padding: 0.375rem 0.5rem;
			font-size: 0.75rem;
			line-height: 1.25;
		}

		.preview-fallback-detail {
			display: none;
		}

		.preview-capture::before {
			content: 'Preview unavailable';
			padding: 0.375rem 0.5rem;
			font-size: 0.75rem;
			line-height: 1.25;
		}
	}
</style>
