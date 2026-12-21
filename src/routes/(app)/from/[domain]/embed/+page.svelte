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

<div class="via-base-0 flex min-h-screen flex-col justify-center bg-gradient-to-b from-base-100">
	<main class="container mx-auto flex w-full flex-col items-center px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
		<!-- Head -->
		<section class="text-center">
			<h1 class="text-base font-semibold leading-snug sm:text-lg">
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
