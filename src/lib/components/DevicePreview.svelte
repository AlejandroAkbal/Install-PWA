<script>
	import { onMount, tick } from 'svelte'
	import { browser } from '$app/environment'

	/** @type {string} */
	export let src
	/** @type {string} */
	export let cutout
	/** @type {number} */
	export let cutoutMarginTop
	/** @type {number} */
	export let width
	/** @type {number} */
	export let height
	/** @type {string} */
	export let alt
	/** @type {string} */
	export let domain = ''
	/** @type {boolean} */
	export let deferHydration = false

	/** @type {boolean} */
	let failed = false
	/** @type {HTMLImageElement | undefined} */
	let image
	let lastSrc = ''
	// SSR defaults to Android (width 360). When a non-Android client or WebView hydrates,
	// mount a fresh <figure> onMount instead of resizing or shifting the SSR node in place.
	let ready = !browser || (width === 360 && !deferHydration)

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
		if (!ready) {
			ready = true
			tick().then(syncImageStatus)
			return
		}
		syncImageStatus()
	})

	$: ratio = width / height
	// Percentage margin-top resolves against container width, so cutoutMarginTop / width
	// shifts the capture down by the exact cutout offset while keeping the <img> static so
	// its no-JS ::before fallback positions against .preview-device and covers the full frame.
	$: marginTop = `${(cutoutMarginTop / width) * 100}%`
	$: fallbackText = `Preview unavailable\nYou can still install ${domain} using the steps shown.`
</script>

<div class="preview-stage flex h-full min-h-0 w-full flex-1 items-center justify-center self-stretch">
	{#if ready}
		{#key `${width}x${height}`}
			<figure
				class="preview-frame relative m-0 overflow-hidden rounded-md border-0 bg-base-200 shadow-xl"
				class:portrait={ratio < 1}
				style={`--preview-ratio-number: ${ratio}; aspect-ratio: ${width} / ${height};`}
				aria-label={alt}
			>
				{#if failed}
					<div
						class="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-base-200 p-3 text-center text-sm text-base-content/70"
						role="status"
					>
						<span class="font-semibold">Preview unavailable</span>
						<span>You can still install {domain} using the steps shown.</span>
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
							decoding="async"
							data-fallback={fallbackText}
							class="preview-capture block h-full w-full max-w-none object-cover object-top text-transparent"
							style={`margin-top: ${marginTop};`}
							on:error={() => (failed = true)}
						/>

						<div
							class="pointer-events-none absolute inset-0 z-[1] bg-black/45"
							aria-hidden="true"
						></div>

						<img
							src={cutout}
							alt=""
							aria-hidden="true"
							{width}
							{height}
							decoding="async"
							class="pointer-events-none absolute inset-0 z-[2] h-full w-full object-contain"
						/>
					</div>
				{/if}
			</figure>
		{/key}
	{/if}
</div>

<style>
	/*
	 * The preview fills whatever vertical space the surrounding flex/grid layout
	 * leaves for it, and the frame derives its width from the container's height
	 * and width through container query units so it never overflows.
	 */
	.preview-stage {
		container-type: size;
	}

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
</style>
