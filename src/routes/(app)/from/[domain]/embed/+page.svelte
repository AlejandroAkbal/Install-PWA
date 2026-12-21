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
	Embed layout contract: side-by-side preview and steps from 480px width up,
	including short 600x300-style embeds. In short, narrow embeds below 480px
	width and 360px height the preview hides first while Step 1, Step 2, the
	hint, and Done remain visible without scrolling.
-->
<div class="embed-shell via-base-0 flex flex-col bg-gradient-to-b from-base-100">
	<main class="container mx-auto flex min-h-0 w-full flex-1 flex-col items-center px-3 py-1.5 sm:px-6 sm:py-3 lg:px-8">
		<!-- Head -->
		<section class="shrink-0 text-center">
			<h1 class="text-sm font-semibold leading-snug sm:text-base">
				Install the
				<output>{domain}</output>
				app in 2 simple steps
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
		height: 100vh;
		height: 100dvh;
	}
</style>
