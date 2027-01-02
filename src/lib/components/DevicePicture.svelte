<script>
	import { onMount, tick } from 'svelte'
	import { browser } from '$app/environment'
	import DeviceScreen from '$lib/components/DeviceScreen.svelte'
	import { captureUrl, DEVICES } from '$lib/data/devices.js'
	import { createPicturePlayer } from '$lib/picture-player.js'

	/** @type {import('$lib/data/devices.js').DeviceKey} */
	export let deviceKey
	/** @type {string} */
	export let domain
	/** @type {string | null} */
	export let icon
	/** @type {number} The highlighted step, written by the player. */
	export let step = 1
	/** @type {import('$lib/data/devices.js').Phase[] | undefined} */
	export let phases = undefined

	const baseDevice = DEVICES[deviceKey]
	const device = phases ? { ...baseDevice, phases } : baseDevice

	/** @type {HTMLElement} */
	let stage
	/** @type {ReturnType<typeof createPicturePlayer> | undefined} */
	let player
	const lessMotion = browser ? matchMedia('(prefers-reduced-motion: reduce)') : undefined
	let still = Boolean(lessMotion?.matches)
	let playing = !still

	/** @param {number} target */
	export function goToStep(target) {
		player?.goToStep(target)
	}

	function start() {
		player = createPicturePlayer(stage, device, {
			still,
			onStep: (value) => (step = value),
			onPlaying: (value) => (playing = value)
		})
	}

	/** The visitor can turn reduced motion on or off while the page is open. */
	async function restart() {
		const current = step
		player?.destroy()
		still = Boolean(lessMotion?.matches)
		await tick()
		start()
		if (still) goToStep(current)
	}

	onMount(() => {
		start()
		lessMotion?.addEventListener('change', restart)
		return () => {
			lessMotion?.removeEventListener('change', restart)
			player?.destroy()
		}
	})
</script>

<div
	bind:this={stage}
	aria-hidden="true"
	class="stage"
	class:still
>
	<div class="body {device.frame}">
		<div
			class="screen"
			data-screen
			style:height={`${device.height}px`}
			style:width={`${device.width}px`}
		>
			<DeviceScreen
				capture={captureUrl(domain, device.capture)}
				{deviceKey}
				{domain}
				{icon}
			/>
			<div class="shade" />
			<div class="target-ring" />
			<div class="fingertip" />
		</div>
	</div>
</div>

{#if !still}
	<button
		aria-label={playing ? 'Pause the pictures' : 'Play the pictures'}
		class="play-button"
		on:click={() => player?.togglePlaying()}
		type="button"
	>
		<span>
			<svg
				aria-hidden="true"
				fill="currentColor"
				height="12"
				viewBox="0 0 12 12"
				width="12"
			>
				{#if playing}
					<path
						d="M2.8 1.5h1.2a.8.8 0 0 1 .8.8v7.4a.8.8 0 0 1-.8.8H2.8a.8.8 0 0 1-.8-.8V2.3a.8.8 0 0 1 .8-.8zM8 1.5h1.2a.8.8 0 0 1 .8.8v7.4a.8.8 0 0 1-.8.8H8a.8.8 0 0 1-.8-.8V2.3a.8.8 0 0 1 .8-.8z"
					/>
				{:else}
					<path d="M3 1.5v9l7.5-4.5z" />
				{/if}
			</svg>
		</span>
	</button>
{/if}

<style>
	/* The camera */
	.stage {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}

	.body {
		position: absolute;
		top: 0;
		left: 0;
		transform-origin: 0 0;
		transition: transform 0.6s cubic-bezier(0.77, 0, 0.175, 1);
		will-change: transform;
	}

	/* The hardware */
	.screen {
		position: relative;
		overflow: hidden;
		background: #fff;
		font-family:
			-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
		line-height: normal;
		-webkit-user-select: none;
		user-select: none;
	}

	.iphone {
		padding: 13px;
		border-radius: 66px;
		background: linear-gradient(
			90deg,
			#77736d,
			#cfccc6 0.5%,
			#a09c95 0.9%,
			#000 1.1%,
			#000 98.9%,
			#a09c95 99.1%,
			#cfccc6 99.5%,
			#77736d
		);
	}

	.iphone .screen {
		border-radius: 54px;
	}

	.android {
		padding: 10px;
		border-radius: 46px;
		background: linear-gradient(90deg, #55585c, #9b9fa4 0.5%, #000 1%, #000 99%, #9b9fa4 99.5%, #55585c);
	}

	.android .screen {
		border-radius: 37px;
	}

	.ipad {
		padding: 20px;
		border-radius: 40px;
		background: #0a0a0a;
		box-shadow: inset 0 0 0 2px #9a9791;
	}

	.ipad .screen {
		border-radius: 22px;
	}

	.window .screen {
		border-radius: 12px;
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.22);
	}

	/* The finger. The player sets the --target-* and --finger-* places. */
	.shade,
	.target-ring {
		position: absolute;
		top: var(--target-y);
		left: var(--target-x);
		width: var(--target-width);
		height: var(--target-height);
		border-radius: var(--target-radius);
		opacity: 0;
		pointer-events: none;
	}

	.shade {
		z-index: 20;
		box-shadow: 0 0 0 2000px rgba(8, 12, 20, 0.26);
		transition: opacity 0.25s;
	}

	.target-ring {
		z-index: 21;
		border: 3.5px solid #0a84ff;
		box-shadow:
			0 0 0 2.5px rgba(255, 255, 255, 0.95),
			inset 0 0 0 1.5px rgba(255, 255, 255, 0.9);
	}

	.fingertip {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 22;
		width: 46px;
		height: 46px;
		margin: -23px 0 0 -23px;
		border: 2px solid rgba(255, 255, 255, 0.95);
		border-radius: 50%;
		background: rgba(60, 66, 78, 0.42);
		box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
		opacity: 0;
		pointer-events: none;
		transform: translate(var(--finger-x, 200px), var(--finger-y, 600px));
		transition:
			transform 0.16s cubic-bezier(0.23, 1, 0.32, 1),
			opacity 0.2s;
	}

	.screen:global(.pointing) .shade,
	.screen:global(.pointing) .target-ring,
	.screen:global(.pointing) .fingertip {
		opacity: 1;
	}

	.screen:global(.pointing) .target-ring {
		animation: pulse 1.1s ease-in-out infinite;
	}

	.screen:global(.pointing.closing) .shade,
	.screen:global(.pointing.closing) .fingertip {
		opacity: 0;
	}

	.screen:global(.pressing) .fingertip {
		background: rgba(10, 132, 255, 0.55);
		transform: translate(var(--finger-x), var(--finger-y)) scale(0.76);
	}

	@keyframes pulse {
		50% {
			transform: scale(1.045);
		}
	}

	.screen:global(.measuring) :global(*) {
		transition: none !important;
	}

	.still,
	.still :global(*) {
		animation: none !important;
		transition: none !important;
	}

	.play-button {
		position: absolute;
		right: var(--play-right, 8px);
		bottom: var(--play-bottom, 8px);
		z-index: 3;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
	}

	.play-button span {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.94);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
		color: #333;
	}

	/* Too little room for a useful picture: the words do the job. */
	@container (max-height: 99px) {
		.stage,
		.play-button {
			display: none;
		}
	}
</style>
