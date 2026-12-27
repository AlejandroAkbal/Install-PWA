<script>
	import { browser } from '$app/environment'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	$: ({ domain } = data)

	const device = detectDevice(browser ? navigator : {})
</script>

<!-- Shown inside other websites: no logo and no footer, only the guide and one quiet credit link. -->
<InstallGuide
	{device}
	{domain}
	mode="embed"
/>
