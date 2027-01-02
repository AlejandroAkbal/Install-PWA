<script>
	import { onDestroy, onMount } from 'svelte'
	import CopyField from '$lib/components/CopyField.svelte'
	import { buildToolStructuredData, domainFromUrlInput } from '$lib/domain.js'
	import { buildEmbedSnippets, DEFAULT_PREVIEW_DOMAIN, EMBED_PRESETS } from '$lib/embed.js'
	import { revealFormError } from '$lib/form-error.js'

	/** @type {import('./$types').PageData} */
	export let data

	const SAMPLE_DOMAINS = ['youtube.com', 'open.spotify.com', 'squoosh.app']

	let inputValue = data.inputValue
	let presetId = data.presetId
	let errorMessage = data.errorMessage
	let isSample = data.isSample
	let snippets = data.snippets

	/** @type {HTMLInputElement | null} */
	let domainInputEl = null
	/** @type {HTMLElement | null} */
	let errorEl = null
	/** @type {HTMLElement | null} */
	let previewContainerEl = null
	let previewReady = false
	/** @type {IntersectionObserver | null} */
	let previewObserver = null

	function activatePreview() {
		if (previewReady) return
		previewReady = true
		previewObserver?.disconnect()
		previewObserver = null
	}

	onMount(() => {
		if (typeof IntersectionObserver !== 'function') {
			activatePreview()
			return
		}

		previewObserver = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) activatePreview()
			},
			{ rootMargin: '120px 0px' }
		)

		if (previewContainerEl) previewObserver.observe(previewContainerEl)
	})

	$: if (previewObserver && previewContainerEl && !previewReady) {
		previewObserver.observe(previewContainerEl)
	}
	/** @type {Record<string, HTMLTextAreaElement | null>} */
	const textareaRefs = { iframe: null, badgeHtml: null, badgeMarkdown: null, qrSvg: null }
	/** @type {Record<string, 'idle' | 'copied' | 'blocked'>} */
	let copyState = { iframe: 'idle', badgeHtml: 'idle', badgeMarkdown: 'idle', qrSvg: 'idle' }
	let liveAnnouncement = ''
	/** @type {Record<string, ReturnType<typeof setTimeout> | undefined>} */
	const resetTimers = {}
	let snippetGeneration = 0

	function resetCopyFeedback() {
		snippetGeneration += 1
		for (const key of Object.keys(resetTimers)) {
			clearTimeout(resetTimers[key])
			resetTimers[key] = undefined
		}
		copyState = { iframe: 'idle', badgeHtml: 'idle', badgeMarkdown: 'idle', qrSvg: 'idle' }
		liveAnnouncement = ''
	}

	onDestroy(() => {
		snippetGeneration += 1
		for (const timer of Object.values(resetTimers)) clearTimeout(timer)
		previewObserver?.disconnect()
		previewObserver = null
	})

	let lastData = data
	$: if (data !== lastData) {
		lastData = data
		inputValue = data.inputValue
		presetId = data.presetId
		errorMessage = data.errorMessage
		isSample = data.isSample
		snippets = data.snippets
		resetCopyFeedback()
	}

	const structuredData = buildToolStructuredData({
		name: 'Install PWA Embed & Badge Generator',
		path: '/embed',
		crumb: 'Embed & Badge Builder',
		description:
			'Generate a live-preview install guide iframe, self-contained HTML or Markdown Install as App badge, and QR code so visitors can install any website as an app.'
	})

	/** @param {string} rawDomain @param {string} nextPresetId @param {{ fallbackToFirst?: boolean }} [opts] */
	async function applyDomain(rawDomain, nextPresetId, opts = {}) {
		activatePreview()
		const trimmed = rawDomain.trim()
		presetId = nextPresetId
		if (!trimmed) {
			if (opts.fallbackToFirst) {
				const fallback = SAMPLE_DOMAINS[0]
				errorMessage = null
				isSample = false
				inputValue = fallback
				snippets = buildEmbedSnippets(fallback, nextPresetId)
				resetCopyFeedback()
				return
			}
			errorMessage = null
			isSample = true
			inputValue = ''
			snippets = buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, nextPresetId)
			resetCopyFeedback()
			return
		}

		const normalized = domainFromUrlInput(trimmed)
		if (!normalized) {
			errorMessage =
				'Enter a valid public website domain, such as youtube.com. Invalid, local, or private addresses cannot be embedded.'
			isSample = false
			snippets = null
			resetCopyFeedback()
			await revealFormError(
				() => errorEl,
				() => domainInputEl
			)
			return
		}

		errorMessage = null
		isSample = false
		inputValue = normalized
		snippets = buildEmbedSnippets(normalized, nextPresetId)
		resetCopyFeedback()
	}

	/** @param {string} nextPresetId */
	function selectPreset(nextPresetId) {
		activatePreview()
		presetId = nextPresetId
		if (snippets) {
			snippets = buildEmbedSnippets(snippets.domain, nextPresetId)
			resetCopyFeedback()
		} else if (!inputValue.trim()) {
			snippets = buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, nextPresetId)
			resetCopyFeedback()
		}
	}

	/** @param {'iframe' | 'badgeHtml' | 'badgeMarkdown' | 'qrSvg'} key @param {string} label @param {string} text */
	async function copySnippet(key, label, text) {
		const generation = snippetGeneration
		let copied = false
		if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(text)
				copied = true
			} catch {
				copied = false
			}
		}

		if (generation !== snippetGeneration) return

		if (!copied && textareaRefs[key]) {
			const ta = textareaRefs[key]
			if (ta.value !== text) return
			ta.focus()
			ta.select()
			ta.setSelectionRange(0, text.length)
			try {
				copied = Boolean(document.execCommand?.('copy'))
			} catch {
				copied = false
			}
		}

		if (generation !== snippetGeneration) return

		clearTimeout(resetTimers[key])
		if (copied) {
			copyState = { ...copyState, [key]: 'copied' }
			liveAnnouncement = `${label} copied to clipboard.`
			resetTimers[key] = setTimeout(() => {
				if (generation !== snippetGeneration) return
				copyState = { ...copyState, [key]: 'idle' }
			}, 3000)
		} else {
			copyState = { ...copyState, [key]: 'blocked' }
			liveAnnouncement = `Clipboard access is blocked. ${label} is selected. Press Ctrl+C or Cmd+C to copy.`
		}
	}
</script>

<svelte:head>
	{#if data.noindex}
		<meta
			content="noindex"
			name="robots"
		/>
	{:else}
		{@html `<script type="application/ld+json">${structuredData}</script>`}
	{/if}
</svelte:head>

<main class="bg-white pb-16 pt-8 [overflow-wrap:anywhere] sm:pt-10">
	<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
		<div
			aria-live="polite"
			class="sr-only"
			role="status"
		>
			{liveAnnouncement}
		</div>

		<section>
			<h1
				class={errorMessage
					? 'text-xl font-bold tracking-tight text-slate-900 sm:text-3xl'
					: 'text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl'}
			>
				Embed Install Guide &amp; Badge
			</h1>
			{#if !errorMessage}
				<p class="mt-2 max-w-2xl text-base leading-relaxed text-slate-600">
					Enter your website domain to preview the live install guide iframe and copy ready-made HTML, Markdown badge,
					or QR code snippets.
				</p>
			{/if}

			<form
				action="/embed#embed-domain"
				class={errorMessage ? 'mt-4' : 'mt-6'}
				method="GET"
				on:submit|preventDefault={() =>
					applyDomain(domainInputEl ? domainInputEl.value : inputValue, presetId, { fallbackToFirst: true })}
			>
				<input
					name="size"
					type="hidden"
					value={presetId}
				/>
				<label
					class="sr-only"
					for="embed-domain">Website domain</label
				>
				<div class="flex flex-col gap-2.5 sm:flex-row">
					<input
						aria-describedby={errorMessage ? 'embed-domain-error embed-domain-help' : 'embed-domain-help'}
						aria-invalid={errorMessage ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={domainInputEl}
						bind:value={inputValue}
						class="ds-input ds-focus flex-1 scroll-mt-4"
						id="embed-domain"
						inputmode="url"
						name="domain"
						placeholder="youtube.com"
						spellcheck="false"
						type="text"
					/>
					<button
						class="ds-btn-primary ds-focus shrink-0"
						type="submit">Generate snippets</button
					>
				</div>

				<p
					class="mt-2 text-xs text-slate-500"
					id="embed-domain-help"
				>
					Install guides and embeds work per domain, such as <code>youtube.com</code>.
				</p>

				{#if errorMessage}
					<div
						bind:this={errorEl}
						class="ds-alert-error mt-3 scroll-my-4 px-4 py-3 text-sm font-medium"
						id="embed-domain-error"
						role="alert"
					>
						{errorMessage}
					</div>
				{/if}
			</form>

			<div class="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
				<div class="flex flex-wrap items-center gap-2">
					<span class="text-xs font-medium text-slate-500">Examples:</span>
					{#each SAMPLE_DOMAINS as sample}
						<a
							class="ds-chip ds-focus"
							href={`/embed?domain=${encodeURIComponent(sample)}&size=${encodeURIComponent(presetId)}`}
							on:click|preventDefault={() => applyDomain(sample, presetId)}>{sample}</a
						>
					{/each}
				</div>
				{#if snippets}
					<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
						<a
							class="ds-link ds-focus inline-flex min-h-[32px] items-center"
							href={snippets.guidePath}>Open install guide ↗</a
						>
						<a
							class="ds-link ds-focus inline-flex min-h-[32px] items-center"
							data-sveltekit-preload-data="off"
							href={`/check?url=${encodeURIComponent(snippets.domain)}`}>Check install prompt ↗</a
						>
					</div>
				{/if}
			</div>
		</section>

		{#if snippets}
			<section
				aria-labelledby="iframe-section-heading"
				class="mt-8 border-t border-slate-200 pt-7"
			>
				<div class="flex flex-wrap items-baseline justify-between gap-2">
					<h2
						class="text-xl font-bold tracking-tight text-slate-900"
						id="iframe-section-heading"
					>
						Install guide iframe
					</h2>
					<p class="text-xs text-slate-500">
						{#if isSample}
							Sample for <strong class="font-semibold text-slate-800">{snippets.domain}</strong>
						{:else}
							Live for <strong class="font-semibold text-slate-800">{snippets.domain}</strong>
						{/if}
					</p>
				</div>

				<!-- Unified studio card: size toolbar + framed live preview + docked embed code -->
				<div class="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
					<div class="border-b border-slate-200 bg-slate-50 px-4 py-3">
						<fieldset>
							<legend class="sr-only">Iframe height preset</legend>
							<div class="grid grid-cols-2 gap-1.5 sm:inline-flex sm:flex-wrap sm:gap-1.5">
								{#each EMBED_PRESETS as preset (preset.id)}
									{@const selected = snippets.preset.id === preset.id}
									<a
										aria-current={selected ? 'true' : undefined}
										class={`ds-focus inline-flex min-h-[38px] items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition sm:justify-center ${
											selected
												? 'border-slate-900 bg-slate-900 text-white'
												: 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-900'
										}`}
										href={`/embed?domain=${encodeURIComponent(snippets.domain)}&size=${encodeURIComponent(preset.id)}`}
										on:click|preventDefault={() => selectPreset(preset.id)}
									>
										<span>{preset.label}</span>
										<span class={`font-mono text-[11px] font-normal ${selected ? 'text-slate-300' : 'text-slate-500'}`}
											>{preset.height}px</span
										>
									</a>
								{/each}
							</div>
						</fieldset>
						<p class="mt-2 text-xs text-slate-600">{snippets.preset.summary}</p>
					</div>

					<div class="bg-slate-100/70 p-3 sm:p-4">
						<div
							bind:this={previewContainerEl}
							class="relative overflow-hidden rounded-lg border border-slate-200 bg-white"
							style={`height: ${snippets.preset.height}px;`}
						>
							{#if previewReady}
								<iframe
									class="block h-full w-full border-0"
									height={snippets.preset.height}
									loading="lazy"
									src={snippets.embedPath}
									style={`height: ${snippets.preset.height}px;`}
									title={`Live install guide preview for ${snippets.domain}`}
									width="100%"
								/>
							{:else}
								<div class="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
									<p class="text-sm text-slate-600">
										Live preview for <strong class="[overflow-wrap:anywhere]">{snippets.domain}</strong> loads when you scroll
										here.
									</p>
									<button
										class="ds-btn-secondary ds-focus"
										on:click={activatePreview}
										type="button"
									>
										Load live preview
									</button>
								</div>
								<noscript class="absolute inset-0 block bg-white">
									<iframe
										class="block h-full w-full border-0"
										height={snippets.preset.height}
										loading="lazy"
										src={snippets.embedPath}
										style={`height: ${snippets.preset.height}px;`}
										title={`Live install guide preview for ${snippets.domain}`}
										width="100%"
									/>
								</noscript>
							{/if}
						</div>
					</div>

					<div class="border-t border-slate-200 bg-slate-50 px-4 pb-4 pt-1">
						<CopyField
							announceLabel="Iframe snippet"
							bind:textareaEl={textareaRefs.iframe}
							buttonLabel="Copy iframe snippet"
							id="snippet-iframe"
							label="HTML iframe snippet"
							onCopy={() => snippets && copySnippet('iframe', 'Iframe snippet', snippets.iframeHtml)}
							rows={3}
							state={copyState.iframe}
							value={snippets.iframeHtml}
						/>
					</div>
				</div>
			</section>

			<div class="mt-10 grid gap-10 border-t border-slate-200 pt-8 lg:grid-cols-3">
				<section
					aria-labelledby="badge-section-heading"
					class="lg:col-span-2"
				>
					<h2
						class="text-xl font-bold tracking-tight text-slate-900"
						id="badge-section-heading"
					>
						Install badge (HTML &amp; Markdown)
					</h2>
					<p class="mt-1 text-sm text-slate-600">
						Links directly to your hosted install page (<code class="[overflow-wrap:anywhere]"
							>/from/{snippets.domain}</code
						>).
					</p>

					<div class="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
						<a
							class="ds-focus inline-flex min-h-[44px] items-center rounded-lg"
							href={snippets.guidePath}
						>
							<img
								alt={`Install ${snippets.domain} as an app`}
								height="44"
								src="/badge.svg"
								width="188"
							/>
						</a>
						<span class="text-sm text-slate-600">Self-contained SVG badge. No scripts or external hosts.</span>
					</div>

					<CopyField
						announceLabel="HTML badge"
						bind:textareaEl={textareaRefs.badgeHtml}
						buttonLabel="Copy HTML badge"
						id="snippet-badge-html"
						label="HTML badge (inline SVG)"
						onCopy={() => snippets && copySnippet('badgeHtml', 'HTML badge', snippets.badgeHtml)}
						rows={4}
						state={copyState.badgeHtml}
						value={snippets.badgeHtml}
					/>

					<CopyField
						announceLabel="Markdown badge"
						bind:textareaEl={textareaRefs.badgeMarkdown}
						buttonLabel="Copy Markdown badge"
						id="snippet-badge-md"
						label="Markdown badge (for GitHub README & docs)"
						onCopy={() => snippets && copySnippet('badgeMarkdown', 'Markdown badge', snippets.badgeMarkdown)}
						rows={2}
						state={copyState.badgeMarkdown}
						value={snippets.badgeMarkdown}
					/>
				</section>

				<section
					aria-labelledby="qr-section-heading"
					class="flex flex-col"
				>
					<h2
						class="text-xl font-bold tracking-tight text-slate-900"
						id="qr-section-heading"
					>
						QR code
					</h2>
					<p class="mt-1 text-sm text-slate-600">
						Let desktop visitors scan to open the mobile install guide for <strong class="[overflow-wrap:anywhere]"
							>{snippets.domain}</strong
						>.
					</p>

					<div class="mt-4 flex justify-center rounded-xl border border-slate-200 bg-slate-50 p-5">
						<img
							alt={`QR code to install ${snippets.domain} as an app`}
							class="h-[180px] w-[180px] rounded-lg bg-white p-2"
							height="180"
							src={snippets.qrDataUri}
							width="180"
						/>
					</div>

					<div class="mt-4 flex flex-col gap-2">
						<button
							class="ds-btn-primary ds-focus w-full"
							on:click={() => snippets && copySnippet('qrSvg', 'QR code SVG', snippets.qrSvg)}
							type="button"
						>
							{copyState.qrSvg === 'copied' ? 'Copied!' : 'Copy QR SVG'}
						</button>
						<a
							class="ds-btn-secondary ds-focus w-full"
							download={`${snippets.domain}-install-qr.svg`}
							href={snippets.qrDataUri}>Download SVG</a
						>
					</div>

					<CopyField
						announceLabel="QR code SVG"
						bind:textareaEl={textareaRefs.qrSvg}
						buttonLabel="Copy QR SVG"
						compact={true}
						id="snippet-qr-svg"
						label="QR code SVG markup"
						onCopy={() => snippets && copySnippet('qrSvg', 'QR code SVG', snippets.qrSvg)}
						rows={2}
						state={copyState.qrSvg}
						value={snippets.qrSvg}
					/>
				</section>
			</div>
		{/if}

		<section
			aria-labelledby="embed-guide-heading"
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-lg font-bold tracking-tight text-slate-900 sm:text-xl"
				id="embed-guide-heading"
			>
				Where to use each option
			</h2>
			<div class="mt-4 grid grid-cols-1 gap-4 text-sm text-slate-600 sm:grid-cols-2">
				<div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
					<p class="font-semibold text-slate-900">Help pages, docs &amp; onboarding</p>
					<p class="mt-1 leading-relaxed">
						Drop in the <strong>iframe</strong> — it detects iPhone, iPad, Android, and desktop automatically and stays
						readable from <strong>180 px</strong> tall and up.
					</p>
				</div>
				<div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
					<p class="font-semibold text-slate-900">GitHub READMEs, emails &amp; print</p>
					<p class="mt-1 leading-relaxed">
						Use the <strong>Markdown badge</strong> (GitHub strips <code>&lt;iframe&gt;</code> tags) or the
						<strong>QR code</strong> so desktop visitors can scan to install on mobile.
					</p>
				</div>
			</div>
		</section>
	</div>
</main>
