<script>
	import { browser } from '$app/environment'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	const { domain } = data

	export const domainUrl = new URL(`https://${domain}`).toString()

	const device = detectDevice(browser ? navigator : {})
</script>

<!--
	Embed layout contract (300..1280px wide x 180..800px high):
	- side-by-side preview and steps at >= 480px width and >= 300px height
	  (compact chrome/steps below 360px height or 640px width; spacious at >= 640x360)
	- stacked preview and steps at <= 479px width and >= 521px height
	- preview hidden (steps only) whenever height <= 299px (any width) or
	  width <= 479px and height <= 520px
	Step 1, Step 2, the hint, and Done remain visible without scrolling.
-->
<div class="embed-shell via-base-0 flex flex-col bg-gradient-to-b from-base-100">
	<main
		class="embed-main container mx-auto flex min-h-0 w-full flex-1 flex-col items-center px-3 py-1.5 sm:px-6 lg:px-8"
	>
		<!-- Head -->
		<section class="w-full min-w-0 shrink-0 text-center">
			<h1
				class="embed-title inline-flex max-w-full items-baseline justify-center gap-1 whitespace-nowrap text-sm font-semibold leading-snug"
				title={`Install the ${domain} app in 2 simple steps`}
			>
				<span class="shrink-0">Install the</span>
				<output
					class="min-w-0 truncate"
					title={domain}>{domain}</output
				>
				<span class="shrink-0">app in 2 simple steps</span>
			</h1>
		</section>

		<InstallGuide
			{device}
			{domain}
			{domainUrl}
			mode="embed"
		/>
	</main>
</div>

<style>
	.embed-shell {
		min-height: 100vh;
		min-height: 100dvh;
	}

	/* Only expand embed chrome when both width and height have room. */
	@media (min-width: 640px) and (min-height: 360px) {
		.embed-main {
			padding-top: 0.75rem;
			padding-bottom: 0.75rem;
		}

		.embed-title {
			font-size: 1rem;
		}
	}

	/* Tiny iframe heights: keep the title on one line and use the full height for the steps. */
	@media (max-height: 220px) {
		.embed-main {
			padding-top: 0;
			padding-bottom: 0;
		}

		.embed-title {
			font-size: 0.75rem;
			line-height: 1.375;
		}
	}
</style>
