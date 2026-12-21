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
	let failed = false
	/** @type {HTMLImageElement | undefined} */
	let image
	let lastSrc = ''
	// SSR defaults to Android (width 360). When a non-Android client hydrates,
	// mount a fresh <figure> onMount instead of resizing the SSR node in place.
	let ready = !browser || width === 360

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
	$: topOffset = `${(cutoutMarginTop / height) * 100}%`
</script>

<div class="preview-stage flex h-full min-h-0 w-full items-center justify-center self-stretch">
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
						class="preview-device absolute left-0 top-0 w-full"
						style={`aspect-ratio: ${width} / ${height};`}
					>
						<img
							bind:this={image}
							{src}
							{alt}
							{width}
							{height}
							decoding="async"
							class="absolute inset-x-0 h-auto w-full max-w-none"
							style={`top: ${topOffset};`}
							on:error={() => (failed = true)}
						/>

						<div
							class="pointer-events-none absolute inset-0 bg-black/45"
							aria-hidden="true"
						></div>

						<img
							src={cutout}
							alt=""
							aria-hidden="true"
							{width}
							{height}
							decoding="async"
							class="pointer-events-none absolute inset-0 h-full w-full object-contain"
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
	}

	/* Short, narrow views (including WebViews with a banner): hide the preview first and keep the steps. */
	@media (max-width: 479px) and (max-height: 520px) {
		.preview-stage {
			display: none;
		}
	}
</style>
