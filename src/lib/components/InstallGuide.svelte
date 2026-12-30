<script>
	import { onMount, tick } from 'svelte'
	import { browser } from '$app/environment'
	import AppIcon from '$lib/components/AppIcon.svelte'
	import DevicePicture from '$lib/components/DevicePicture.svelte'
	import Glyph from '$lib/components/Glyph.svelte'
	import { DEVICE_KEYS, DEVICE_TABS, DEVICES, iconUrl } from '$lib/data/devices.js'
	import { DEVICE_INIT_SCRIPT, deviceKey, deviceKeyForTab, syncDeviceDataset, tabForDeviceKey } from '$lib/device.js'

	/** @type {string} */
	export let domain
	/** @type {import('$lib/device.js').DeviceInfo} */
	export let device
	/** @type {'full' | 'embed'} */
	export let mode = 'full'

	const ownKey = deviceKey(device)
	let selectedKey = ownKey
	let hydrated = browser && document.documentElement.dataset.hydrated === '1'
	let currentStep = 1
	/** @type {string | null} */
	let icon = null
	/** @type {HTMLElement | undefined} */
	let tabList
	/** @type {DevicePicture | undefined} */
	let picture

	onMount(async () => {
		const root = document.documentElement
		/** @type {import('$lib/data/devices.js').DeviceTab | null} */
		let focusedTab = null
		if (!hydrated) {
			const active = document.activeElement
			if (active instanceof HTMLInputElement && active.classList.contains('guide-radio')) {
				focusedTab = tabForDeviceKey(active.value)
			}
			// A tab picked before hydration stays picked.
			if (root.dataset.device) selectedKey = deviceKeyForTab(tabForDeviceKey(root.dataset.device), ownKey)
			hydrated = true
		}
		syncDeviceDataset(device)
		root.dataset.hydrated = '1'
		if (focusedTab) {
			await tick()
			focusTab(focusedTab)
		}
	})

	$: icon = iconUrl(domain)
	$: if (browser) checkIcon(icon)
	$: isEmbed = mode === 'embed'
	$: selectedTab = tabForDeviceKey(selectedKey)

	/**
	 * Google answers with a 16px globe when a website has no icon. Show a letter tile then.
	 * @param {string | null} url
	 */
	function checkIcon(url) {
		if (!url) return
		const probe = new Image()
		const replaceIcon = () => {
			if (icon === url) icon = null
		}
		probe.onerror = replaceIcon
		probe.onload = () => {
			if (probe.naturalWidth <= 16) replaceIcon()
		}
		probe.src = url
	}

	/** @param {string} tab */
	function focusTab(tab) {
		const target = tabList?.querySelector(`[data-tab="${tab}"]`)
		if (target instanceof HTMLElement) target.focus({ preventScroll: true })
	}

	/** @param {import('$lib/data/devices.js').DeviceTab} tab */
	function selectTab(tab) {
		selectedKey = deviceKeyForTab(tab, ownKey)
	}

	/** @param {KeyboardEvent} event */
	async function handleTabKey(event) {
		const last = DEVICE_TABS.length - 1
		const index = DEVICE_TABS.findIndex(({ key }) => key === selectedTab)
		/** @type {Record<string, number>} */
		const targets = {
			ArrowRight: index === last ? 0 : index + 1,
			ArrowLeft: index === 0 ? last : index - 1,
			Home: 0,
			End: last
		}
		if (!(event.key in targets)) return
		event.preventDefault()
		const { key } = DEVICE_TABS[targets[event.key]]
		selectTab(key)
		await tick()
		focusTab(key)
	}
</script>

<svelte:head>
	{@html `<script>${DEVICE_INIT_SCRIPT}</script>`}
</svelte:head>

<div
	class="guide"
	class:is-embed={isEmbed}
	class:is-full={!isEmbed}
>
	{#if !isEmbed}
		<header class="logo-bar">
			<a href="/">
				<span class="sr-only">Install PWA</span>
				<img
					alt=""
					height="193"
					src="/favicon.svg"
					width="512"
				/>
			</a>
		</header>
	{/if}

	<main class="guide-card">
		<slot name="banner" />

		<div class="head">
			<AppIcon
				{domain}
				src={icon}
			/>
			<h1 title={domain}><span>Install</span> <b>{domain}</b></h1>
		</div>

		{#if !hydrated}
			{#each DEVICE_TABS as { key } (key)}
				<input
					checked={key === 'android'}
					class="guide-radio sr-only"
					id="guide-tab-{key}"
					name="guide-device-tab"
					type="radio"
					value={key}
				/>
			{/each}
			<div class="device-tabs guide-nojs-tablist">
				{#each DEVICE_TABS as { key, label } (key)}
					<label
						class="device-tab"
						data-tab={key}
						for="guide-tab-{key}">{label}</label
					>
				{/each}
			</div>
		{:else}
			<!-- svelte-ignore a11y-interactive-supports-focus -->
			<div
				bind:this={tabList}
				aria-label="Your device"
				class="device-tabs"
				on:keydown={handleTabKey}
				role="tablist"
			>
				{#each DEVICE_TABS as { key, label } (key)}
					<button
						aria-controls="guide-steps"
						aria-selected={key === selectedTab}
						class="device-tab"
						data-tab={key}
						on:click={() => selectTab(key)}
						role="tab"
						tabindex={key === selectedTab ? 0 : -1}
						type="button">{label}</button
					>
				{/each}
			</div>
		{/if}

		<section
			aria-label="Installation steps"
			class="steps-pane"
			id="guide-steps"
			role={hydrated ? 'tabpanel' : undefined}
		>
			{#each DEVICE_KEYS as key (key)}
				{#if !hydrated || key === selectedKey}
					{@const { browser: browserName, note, steps } = DEVICES[key]}
					<div data-for={key}>
						{#if !isEmbed}
							<p class="open-first">
								<span>First, open</span>
								<a
									href="https://{domain}/"
									rel="noopener noreferrer"
									target="_blank"><span>{domain}</span><Glyph name="external" /></a
								>
								<span>in {browserName}</span>
							</p>
						{/if}
						<ol>
							{#each steps as parts, i}
								<li>
									<button
										aria-current={currentStep === i + 1 ? 'step' : undefined}
										class="step"
										on:click={() => picture?.goToStep(i + 1)}
										type="button"
									>
										<span class="step-number">{i + 1}</span>
										<span class="step-text">
											{#each parts as part}
												{#if typeof part === 'string'}{part}{:else if 'icon' in part}<span class="key"
														><Glyph name={part.icon} />{#if part.name}<span class="sr-only">{part.name}</span
															>{/if}</span
													>{:else if 'strong' in part}<b>{part.strong}</b>{:else}<small>{part.hint}</small>{/if}
											{/each}
										</span>
									</button>
								</li>
							{/each}
						</ol>
						{#if note}
							<p class="note">
								{#each note as part}{#if typeof part === 'string'}{part}{:else if 'icon' in part}<span class="key"
											><Glyph name={part.icon} />{#if part.name}<span class="sr-only">{part.name}</span>{/if}</span
										>{:else if 'strong' in part}<b>{part.strong}</b>{/if}{/each}
							</p>
						{/if}
					</div>
				{/if}
			{/each}
		</section>

		<div class="picture">
			{#if hydrated}
				{#key `${selectedKey} ${domain}`}
					<DevicePicture
						bind:step={currentStep}
						bind:this={picture}
						deviceKey={selectedKey}
						{domain}
						{icon}
					/>
				{/key}
			{/if}
		</div>
	</main>

	<p class="credit">
		<a
			href="https://www.installpwa.com/embed?ref=embed"
			rel="noopener nofollow"
			target="_blank">Add this to your site <Glyph name="external" /></a
		>
	</p>
</div>

<style>
	/*
	 * Pre-hydration (JS boot script in <head>) and no-JS (CSS radio inputs) device filtering.
	 * Once Svelte hydrates and sets data-hydrated="1", Svelte owns the active tab and steps.
	 */
	:global(html[data-device='iphone']:not([data-hydrated='1'])) [data-for]:not([data-for='iphone']),
	:global(html[data-device='iphone-26']:not([data-hydrated='1'])) [data-for]:not([data-for='iphone-26']),
	:global(html[data-device='android']:not([data-hydrated='1'])) [data-for]:not([data-for='android']),
	:global(html[data-device='ipad']:not([data-hydrated='1'])) [data-for]:not([data-for='ipad']),
	:global(html[data-device='desktop']:not([data-hydrated='1'])) [data-for]:not([data-for='desktop']),
	:global(html[data-device='mac-safari']:not([data-hydrated='1'])) [data-for]:not([data-for='mac-safari']),
	:global(html:not([data-device]))
		.guide-radio[value='iphone']:checked
		~ .steps-pane
		[data-for]:not([data-for='iphone']),
	:global(html:not([data-device]))
		.guide-radio[value='android']:checked
		~ .steps-pane
		[data-for]:not([data-for='android']),
	:global(html:not([data-device])) .guide-radio[value='ipad']:checked ~ .steps-pane [data-for]:not([data-for='ipad']),
	:global(html:not([data-device]))
		.guide-radio[value='desktop']:checked
		~ .steps-pane
		[data-for]:not([data-for='desktop']) {
		display: none;
	}

	.device-tab[aria-selected='true'],
	:global(html[data-device^='iphone']) .guide-nojs-tablist [data-tab='iphone'],
	:global(html[data-device='android']) .guide-nojs-tablist [data-tab='android'],
	:global(html[data-device='ipad']) .guide-nojs-tablist [data-tab='ipad'],
	:global(html[data-device='desktop']) .guide-nojs-tablist [data-tab='desktop'],
	:global(html[data-device='mac-safari']) .guide-nojs-tablist [data-tab='desktop'],
	:global(html:not([data-device])) .guide-radio[value='iphone']:checked ~ .guide-nojs-tablist [data-tab='iphone'],
	:global(html:not([data-device])) .guide-radio[value='android']:checked ~ .guide-nojs-tablist [data-tab='android'],
	:global(html:not([data-device])) .guide-radio[value='ipad']:checked ~ .guide-nojs-tablist [data-tab='ipad'],
	:global(html:not([data-device])) .guide-radio[value='desktop']:checked ~ .guide-nojs-tablist [data-tab='desktop'] {
		border-color: var(--ink);
		color: var(--ink);
		font-weight: 600;
	}

	.guide-radio[value='iphone']:focus-visible ~ .guide-nojs-tablist [data-tab='iphone'],
	.guide-radio[value='android']:focus-visible ~ .guide-nojs-tablist [data-tab='android'],
	.guide-radio[value='ipad']:focus-visible ~ .guide-nojs-tablist [data-tab='ipad'],
	.guide-radio[value='desktop']:focus-visible ~ .guide-nojs-tablist [data-tab='desktop'],
	.guide a:focus-visible,
	.guide :global(button:focus-visible) {
		border-radius: 8px;
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	/*
	 * The guide fills the window: words first, then a picture in the space that is left.
	 * It only grows past the window when the words alone need more room.
	 */
	.guide {
		--ink: #0f172a;
		--muted: #475569;
		--line: #e2e8f0;
		--soft: #f1f5f9;
		--accent: #0369a1;
		position: relative;
		display: grid;
		grid-template:
			'logo' auto
			'banner' auto
			'head' auto
			'tabs' auto
			'steps' auto
			'picture' minmax(0, 1fr)
			'credit' auto / minmax(0, 1fr);
		column-gap: 28px;
		width: 100%;
		height: 100vh;
		height: 100dvh;
		min-height: max-content;
		padding: 12px 16px 0;
		background: #fff;
		color: var(--ink);
		line-height: 1.2;
	}

	.is-embed {
		padding: 10px 12px 0;
	}

	.is-embed .guide-card {
		display: contents;
	}

	.is-full {
		grid-template:
			'logo' auto
			'card' minmax(min-content, 1fr)
			'credit' auto / minmax(0, 1fr);
		height: auto;
		min-height: 100vh;
		min-height: 100dvh;
		padding: 10px 16px 0;
		background: transparent;
	}

	.is-full .guide-card {
		grid-area: card;
		display: grid;
		grid-template:
			'banner' auto
			'head' auto
			'tabs' auto
			'steps' auto
			'picture' minmax(0, 1fr) / minmax(0, 1fr);
		column-gap: 28px;
		min-width: 0;
		padding: 14px 14px 10px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: #fff;
		box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
	}

	.logo-bar {
		grid-area: logo;
		display: flex;
		align-items: center;
		height: 38px;
		padding-bottom: 10px;
	}

	.logo-bar img {
		width: auto;
		height: 17px;
	}

	.head {
		--icon-size: 30px;
		--icon-radius: 7px;
		--icon-letter: 16px;
		grid-area: head;
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	h1 {
		display: flex;
		gap: 0.28em;
		min-width: 0;
		font-size: 21px;
		font-weight: 700;
		letter-spacing: -0.02em;
		line-height: 1.2;
		white-space: nowrap;
	}

	h1 b {
		overflow: hidden;
		font-weight: inherit;
		text-overflow: ellipsis;
	}

	.is-embed .head {
		--icon-size: 26px;
	}

	.is-embed h1 {
		font-size: 18px;
	}

	.device-tabs {
		grid-area: tabs;
		display: flex;
		gap: 18px;
		margin-top: 2px;
		border-bottom: 1px solid var(--line);
	}

	.device-tab {
		display: flex;
		align-items: center;
		min-height: 40px;
		margin-bottom: -1px;
		border-bottom: 2px solid transparent;
		color: var(--muted);
		cursor: pointer;
		font-size: 13.5px;
	}

	.steps-pane {
		grid-area: steps;
		min-width: 0;
		padding-top: 6px;
	}

	.open-first {
		display: flex;
		align-items: center;
		gap: 0.3em;
		min-height: 36px;
		color: var(--muted);
		font-size: 14px;
		white-space: nowrap;
	}

	.open-first a {
		--glyph: 11px;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		min-width: 0;
		color: var(--accent);
		font-weight: 600;
	}

	.open-first a span {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	ol {
		display: grid;
		gap: 1px;
	}

	.step {
		display: grid;
		grid-template-columns: 22px minmax(0, 1fr);
		align-items: center;
		column-gap: 9px;
		width: 100%;
		min-height: 34px;
		padding: 4px 9px 4px 7px;
		overflow: hidden;
		border-radius: 9px;
		text-align: left;
		transition: transform 0.16s cubic-bezier(0.23, 1, 0.32, 1);
	}

	.step:active {
		transform: scale(0.985);
	}

	.step-number {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--soft);
		color: var(--muted);
		font-size: 12.5px;
		font-weight: 700;
	}

	.step-text {
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		color: #334155;
		font-size: 15.5px;
		line-height: 1.25;
		white-space: nowrap;
	}

	.step-text b,
	.note b {
		color: var(--ink);
		font-weight: 650;
	}

	.step-text small {
		overflow: hidden;
		color: var(--muted);
		font-size: 12.5px;
		text-overflow: ellipsis;
	}

	.step[aria-current] {
		background: #e0f2fe;
	}

	.step[aria-current] .step-number {
		background: var(--accent);
		color: #fff;
	}

	.step[aria-current] .step-text {
		color: var(--ink);
	}

	.key {
		--glyph: 16px;
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 24px;
		border: 1px solid #cbd5e1;
		border-radius: 7px;
		background: #fff;
		color: #0f172a;
		vertical-align: middle;
	}

	.note {
		padding: 8px 18px;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.9;
	}

	.picture {
		position: relative;
		grid-area: picture;
		min-height: 0;
		margin-top: 8px;
		container-type: size;
	}

	.credit {
		grid-area: credit;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 32px;
		font-size: 12px;
	}

	.credit a {
		--glyph: 11px;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		min-height: 32px;
		padding: 0 10px;
		color: var(--muted);
	}

	@media (hover: hover) and (pointer: fine) {
		.credit a:hover {
			color: var(--accent);
			text-decoration: underline;
		}
	}

	/* Wide: words on the left, picture on the right. */
	@media (min-width: 600px) {
		.is-embed {
			grid-template:
				'logo logo' auto
				'banner banner' auto
				'head picture' auto
				'tabs picture' auto
				'steps picture' minmax(0, 1fr)
				'credit credit' auto / minmax(304px, 5fr) minmax(0, 6fr);
		}

		.picture {
			margin-top: 0;
		}

		.is-full {
			max-width: 980px;
			margin: 0 auto;
		}

		.is-full .guide-card {
			grid-template:
				'banner banner' auto
				'head picture' auto
				'tabs picture' auto
				'steps picture' minmax(min-content, 1fr) / minmax(304px, 5fr) minmax(0, 6fr);
		}
	}

	@media (min-width: 720px) {
		.is-full .guide-card {
			grid-template-columns: minmax(312px, 5fr) minmax(0, 6fr);
		}
	}

	@media (min-width: 600px) and (min-height: 540px) {
		.is-full {
			padding: 16px 20px 0;
		}

		.is-full .guide-card {
			column-gap: 24px;
			padding: 20px 20px 18px;
			border-radius: 20px;
		}

		.is-full h1 {
			font-size: 26px;
		}

		.is-full .steps-pane {
			padding-top: 14px;
		}

		.is-full .step {
			min-height: 46px;
		}
	}

	@media (min-width: 900px) and (min-height: 540px) {
		.is-full {
			padding: 16px 28px 0;
		}

		.is-full .guide-card {
			column-gap: 28px;
			padding: 24px 28px 20px;
		}
	}

	@media (min-width: 860px) and (min-height: 540px) {
		.is-full .step-text {
			font-size: 16.5px;
		}
	}

	@media (min-width: 600px) and (max-width: 679px) {
		.step {
			padding-right: 4px;
		}

		.step-text {
			gap: 4px;
			font-size: 15px;
		}
	}

	/* A phone on its side: tighter rows keep all steps next to the picture. */
	@media (min-width: 600px) and (max-height: 419px) {
		.is-full {
			padding-top: 6px;
		}

		.is-full .guide-card {
			padding: 8px 16px 6px;
			border-radius: 14px;
		}
	}

	@media (min-width: 600px) and (max-height: 379px) {
		.is-full .guide-card {
			padding: 4px 14px 3px;
			border-radius: 12px;
		}

		.is-full .device-tab {
			min-height: 30px;
		}

		.is-full .steps-pane {
			padding-top: 2px;
		}

		.is-full .open-first {
			min-height: 26px;
		}

		.is-full .step {
			min-height: 29px;
			padding-block: 2px;
		}

		.is-full .credit,
		.is-full .credit a {
			min-height: 24px;
		}
	}

	@media (min-width: 600px) and (max-height: 319px) {
		.is-full {
			padding-top: 4px;
		}

		.is-full .guide-card {
			padding: 4px 12px;
		}

		.is-full .logo-bar {
			height: 24px;
			padding-bottom: 4px;
		}

		.is-full .step {
			min-height: 26px;
		}
	}

	@media (max-width: 599px) and (max-height: 500px) {
		.is-full {
			padding-top: 6px;
		}

		.is-full .guide-card {
			padding-block: 8px 6px;
		}
	}

	/* Small frames: the words alone do the job. */
	@media (max-width: 599px) and (max-height: 439px), (max-height: 259px) {
		.is-embed {
			grid-template:
				'banner' auto
				'head' auto
				'tabs' auto
				'steps' minmax(0, 1fr)
				'credit' auto / minmax(0, 1fr);
			max-width: none;
		}

		.is-full {
			grid-template:
				'card' minmax(min-content, 1fr)
				'credit' auto / minmax(0, 1fr);
			max-width: none;
			padding: 6px 8px 0;
		}

		.is-full .guide-card {
			grid-template:
				'banner' auto
				'head' auto
				'tabs' auto
				'steps' minmax(min-content, 1fr) / minmax(0, 1fr);
			padding: 6px 10px 4px;
			border-radius: 12px;
		}

		.logo-bar,
		.picture {
			display: none;
		}

		.device-tab {
			min-height: 30px;
		}

		.steps-pane {
			padding-top: 3px;
		}

		.step {
			min-height: 29px;
			padding-block: 2px;
		}

		.step-text {
			font-size: 14.5px;
		}

		.credit,
		.credit a {
			min-height: 24px;
		}
	}

	@media (max-width: 599px) and (max-height: 339px) {
		.is-full {
			padding-top: 0;
		}

		.is-full .guide-card {
			padding-block: 0;
			border-radius: 10px;
		}

		.is-full .device-tab {
			min-height: 26px;
		}

		.is-full .open-first {
			min-height: 24px;
		}

		.is-full .step {
			min-height: 26px;
		}
	}

	/* The free corner next to the last, short step (only when wide enough to stay clear and tall enough to fit). */
	@media (min-width: 320px) and (max-width: 599px) and (min-height: 260px) and (max-height: 339px) {
		.is-full .credit {
			position: absolute;
			right: 4px;
			bottom: 2px;
		}
	}

	@media (max-height: 259px) {
		.guide {
			padding-top: 0;
		}

		.is-full {
			padding-block: 2px 0;
			padding-inline: 6px;
		}

		.is-full .guide-card {
			padding-block: 2px;
			padding-inline: 8px;
		}

		.is-embed .head {
			display: none;
		}

		.device-tab {
			min-height: 28px;
		}

		.step {
			min-height: 26px;
		}

		.step-text small {
			display: none;
		}

		.is-embed .credit {
			position: absolute;
			right: 4px;
			bottom: 2px;
		}
	}

	@media (max-width: 374px) {
		.is-full .guide-card {
			padding-inline: 10px;
		}

		.is-full .step {
			column-gap: 7px;
			padding-inline: 6px 5px;
		}

		.is-full .step-text {
			gap: 4px;
			font-size: 14.5px;
		}
	}

	@media (max-width: 359px) {
		.is-full {
			padding-inline: 8px;
		}

		.is-full .guide-card {
			padding-inline: 7px;
			border-radius: 14px;
		}

		.device-tabs {
			gap: 14px;
		}

		.step {
			column-gap: 7px;
			padding-inline: 5px 4px;
		}

		.step-text {
			gap: 4px;
			font-size: 14px;
		}

		.step-text small {
			font-size: 12px;
		}
	}

	@media (max-width: 359px) and (max-height: 339px) {
		.is-full li:last-child small {
			display: none;
		}
	}

	/* Without JavaScript there is no picture, so the words take the whole width. */
	:global(html:not([data-device]):not([data-hydrated='1'])) .picture {
		display: none;
	}
</style>
