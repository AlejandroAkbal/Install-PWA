<script>
	import { onMount } from 'svelte'
	import { browser } from '$app/environment'
	import { page } from '$app/stores'
	import BrowserSwitchBanner from '$lib/components/BrowserSwitchBanner.svelte'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	$: ({ domain } = data)

	const device = detectDevice(browser ? navigator : {})
	let hydrated = browser && document.documentElement.dataset.hydrated === '1'

	onMount(() => {
		hydrated = true
	})

	$: debugInApp = browser ? $page.url.searchParams.get('inapp') : null
	$: debugBrowser = browser ? $page.url.searchParams.get('browser') : null
</script>

<!-- Shown inside other websites: no logo and no footer, only the guide and one quiet credit link. -->
<InstallGuide
	{device}
	{domain}
	mode="embed"
>
	<svelte:fragment slot="banner">
		<BrowserSwitchBanner
			{debugBrowser}
			{debugInApp}
			{device}
			{domain}
			{hydrated}
			mode="embed"
		/>
	</svelte:fragment>
</InstallGuide>
