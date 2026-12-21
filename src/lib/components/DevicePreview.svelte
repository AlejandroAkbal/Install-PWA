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
	/** @type {'full' | 'embed'} */
	export let variant = 'full'

	/** @type {'loading' | 'loaded' | 'error'} */
	let status = 'loading'
	/** @type {HTMLImageElement | undefined} */
	let image
	let lastSrc = ''
	// SSR defaults to Android (width 360). When a non-Android client hydrates,
	// mount a fresh <figure> onMount instead of resizing the SSR node in place.
	let ready = !browser || width === 360

	/**
	 * Resolve the preview image state when the browser already finished loading
	 * before hydration attached load/error listeners.
	 */
	function syncImageStatus() {
		if (!image || !image.complete) return
		status = image.naturalWidth > 0 ? 'loaded' : 'error'
	}

	$: if (src !== lastSrc) {
		lastSrc = src
		status = 'loading'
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

<div
	class="preview-stage flex w-full items-center justify-center"
	class:is-embed={variant === 'embed'}
>
	{#if ready}
		{#key `${width}x${height}`}
			<figure
				class="preview-frame relative m-0 overflow-hidden rounded-md border-0 bg-base-200 shadow-xl"
				style={`--preview-ratio-number: ${ratio}; aspect-ratio: ${width} / ${height};`}
				aria-label={alt}
			>
				{#if status === 'loading'}
					<div
						class="absolute inset-0 animate-pulse bg-base-300"
						aria-hidden="true"
					></div>
				{/if}

				{#if status === 'error'}
					<div
						class="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-base-200 p-3 text-center text-sm text-base-content/70"
						role="status"
					>
						<span class="font-semibold">Preview unavailable</span>
						<span>You can still install {domain} using the steps shown.</span>
					</div>
				{:else}
					<img
						bind:this={image}
						{src}
						{alt}
						{width}
						{height}
						decoding="async"
						class="absolute inset-x-0 h-auto w-full max-w-none transition-opacity duration-200"
						class:opacity-0={status !== 'loaded'}
						class:opacity-100={status === 'loaded'}
						style={`top: ${topOffset};`}
						on:load={() => (status = 'loaded')}
						on:error={() => (status = 'error')}
					/>

					{#if status === 'loaded'}
						<div
							class="pointer-events-none absolute inset-0 bg-black/45"
							aria-hidden="true"
						></div>
					{/if}

					<img
						src={cutout}
						alt=""
						aria-hidden="true"
						{width}
						{height}
						decoding="async"
						class="pointer-events-none absolute inset-0 h-full w-full object-contain"
					/>
				{/if}
			</figure>
		{/key}
	{/if}
</div>

<style>
	.preview-stage {
		--preview-stage-height: clamp(180px, calc(100vh - 565px), 290px);
		height: var(--preview-stage-height);
	}

	.preview-stage.is-embed {
		--preview-stage-height: clamp(160px, calc(100vh - 350px), 320px);
	}

	.preview-frame {
		width: min(100%, calc(var(--preview-stage-height) * var(--preview-ratio-number)));
		max-height: 100%;
	}

	@media (min-width: 640px) {
		.preview-stage.is-embed {
			--preview-stage-height: clamp(220px, calc(100vh - 160px), 440px);
		}
	}

	@media (min-width: 768px) {
		.preview-stage:not(.is-embed) {
			--preview-stage-height: clamp(240px, calc(100vh - 360px), 440px);
		}
	}
</style>
