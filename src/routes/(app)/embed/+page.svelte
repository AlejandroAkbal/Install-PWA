<script>
	import { onDestroy, onMount } from 'svelte'
	import CopyField from '$lib/components/CopyField.svelte'
	import { buildToolStructuredData, domainFromUrlInput } from '$lib/domain.js'
	import { buildEmbedSnippets, DEFAULT_PREVIEW_DOMAIN, EMBED_PRESETS } from '$lib/embed.js'
	import { revealFormError } from '$lib/form-error.js'

	/** @type {import('./$types').PageData} */
	export let data

	const SAMPLE_DOMAINS = ['youtube.com', 'open.spotify.com', 'squoosh.app']
	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'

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

	/** @param {string} rawDomain @param {string} nextPresetId */
	async function applyDomain(rawDomain, nextPresetId) {
		activatePreview()
		const trimmed = rawDomain.trim()
		presetId = nextPresetId
		if (!trimmed) {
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
				'Enter a valid public website domain, such as youtube.com or https://youtube.com. Invalid, local, or private addresses cannot be embedded.'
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
			liveAnnouncement = `Clipboard access is blocked. ${label} is selected — press Ctrl+C or Cmd+C to copy.`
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

<main class="bg-slate-100 pb-16 pt-4 sm:pt-6">
	<div class="mx-auto max-w-5xl px-4 min-[380px]:px-5 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700"
		>
			<ol class="flex flex-wrap items-center gap-2">
				<li>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
						href="/">Home</a
					>
				</li>
				<li
					aria-hidden="true"
					class="text-slate-600"
				>
					/
				</li>
				<li
					aria-current="page"
					class="font-medium text-slate-900"
				>
					Embed &amp; Badge Builder
				</li>
			</ol>

			<a
				class={`inline-flex min-h-[44px] items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
				data-sveltekit-preload-data="off"
				href={snippets && !isSample ? `/check?url=${encodeURIComponent(snippets.domain)}` : '/check'}
			>
				PWA Install Prompt Checker
			</a>
		</nav>

		<div
			aria-live="polite"
			class="sr-only"
			role="status"
		>
			{liveAnnouncement}
		</div>

		<section
			class={`rounded-2xl border border-slate-200 bg-white shadow-sm ${errorMessage ? 'p-4 sm:p-6' : 'p-5 sm:p-8'}`}
		>
			<h1
				class={errorMessage
					? 'text-xl font-bold tracking-tight text-slate-900 sm:text-3xl'
					: 'text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl'}
			>
				Embed Install Guide &amp; Badge
			</h1>
			{#if !errorMessage}
				<p class="mt-2 max-w-2xl text-base text-slate-700">
					Enter your website domain to preview the live install guide iframe and copy ready-made HTML, Markdown badge,
					or QR code snippets. Visitors can install any website from their browser menu — this guide shows the exact
					steps for their device.
				</p>
			{/if}

			<form
				action="/embed#embed-domain"
				class={errorMessage ? 'mt-4' : 'mt-6'}
				method="GET"
				on:submit|preventDefault={() => applyDomain(domainInputEl ? domainInputEl.value : inputValue, presetId)}
			>
				<input
					name="size"
					type="hidden"
					value={presetId}
				/>
				<label
					class="block text-sm font-semibold text-slate-900"
					for="embed-domain">Website domain or URL</label
				>
				<div class="mt-2 flex flex-col gap-3 sm:flex-row">
					<input
						aria-describedby={errorMessage ? 'embed-domain-error embed-domain-help' : 'embed-domain-help'}
						aria-invalid={errorMessage ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={domainInputEl}
						bind:value={inputValue}
						class={`min-h-[44px] min-w-0 flex-1 scroll-mt-4 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base text-slate-900 placeholder-slate-500 focus-visible:border-sky-700 ${FOCUS_RING}`}
						id="embed-domain"
						inputmode="url"
						name="domain"
						placeholder="youtube.com or https://youtube.com"
						spellcheck="false"
						type="text"
					/>
					<button
						class={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-sky-700 px-6 py-2.5 text-base font-semibold text-white shadow-sm transition hover:bg-sky-800 ${FOCUS_RING}`}
						type="submit">Generate snippets</button
					>
				</div>

				<p
					class="mt-2 text-sm text-slate-600"
					id="embed-domain-help"
				>
					Install guides and embeds are domain-only (<code>youtube.com</code>). Works with or without JavaScript.
				</p>

				{#if errorMessage}
					<div
						bind:this={errorEl}
						class="mt-3 scroll-my-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="embed-domain-error"
						role="alert"
					>
						{errorMessage}
					</div>
				{/if}
			</form>

			<div class="mt-5 flex flex-wrap items-center gap-2 text-sm">
				<span class="font-medium text-slate-700">Try an example:</span>
				{#each SAMPLE_DOMAINS as sample}
					<a
						class={`inline-flex min-h-[44px] items-center rounded-full border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-800 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 ${FOCUS_RING}`}
						href={`/embed?domain=${encodeURIComponent(sample)}&size=${encodeURIComponent(presetId)}`}
						on:click|preventDefault={() => applyDomain(sample, presetId)}>{sample}</a
					>
				{/each}
			</div>
		</section>

		{#if snippets}
			<section
				aria-labelledby="iframe-section-heading"
				class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="min-w-0">
						<h2
							class="text-xl font-bold text-slate-900"
							id="iframe-section-heading"
						>
							Install guide iframe
						</h2>
						<p class="mt-1 text-sm text-slate-600">
							{#if isSample}
								Showing sample preview for <strong class="[overflow-wrap:anywhere]">{snippets.domain}</strong>. Enter
								your domain above to customize.
							{:else}
								Live preview for <strong class="[overflow-wrap:anywhere]">{snippets.domain}</strong>.
							{/if}
						</p>
					</div>

					<div class="flex flex-wrap gap-2">
						<a
							class={`inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
							href={snippets.guidePath}>Open install guide</a
						>
						<a
							class={`inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
							data-sveltekit-preload-data="off"
							href={`/check?url=${encodeURIComponent(snippets.domain)}`}>Check install prompt</a
						>
					</div>
				</div>

				<fieldset class="mt-5">
					<legend class="text-sm font-semibold text-slate-900">Size preset (all tested to fit without scrolling)</legend
					>
					<div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
						{#each EMBED_PRESETS as preset (preset.id)}
							{@const selected = snippets.preset.id === preset.id}
							<a
								aria-current={selected ? 'true' : undefined}
								class={`inline-flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition ${FOCUS_RING} ${
									selected
										? 'border-sky-700 bg-sky-50 text-sky-950 ring-1 ring-sky-700'
										: 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
								}`}
								href={`/embed?domain=${encodeURIComponent(snippets.domain)}&size=${encodeURIComponent(preset.id)}`}
								on:click|preventDefault={() => selectPreset(preset.id)}
							>
								<span class="text-sm font-semibold">{preset.label}</span>
								<span class="text-xs text-slate-700">{preset.height} px high</span>
							</a>
						{/each}
					</div>
					<p class="mt-2 text-sm text-slate-600">{snippets.preset.summary}</p>
				</fieldset>

				<div
					bind:this={previewContainerEl}
					class="relative mt-5 overflow-hidden rounded-xl border border-slate-300 bg-slate-100"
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
							<p class="text-sm text-slate-700">
								Live preview for <strong class="[overflow-wrap:anywhere]">{snippets.domain}</strong> loads when you scroll
								here.
							</p>
							<button
								class={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${FOCUS_RING}`}
								on:click={activatePreview}
								type="button"
							>
								Load live preview
							</button>
						</div>
						<noscript class="absolute inset-0 block bg-slate-100">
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
			</section>

			<div class="mt-6 grid gap-6 lg:grid-cols-3">
				<section
					aria-labelledby="badge-section-heading"
					class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 lg:col-span-2"
				>
					<h2
						class="text-xl font-bold text-slate-900"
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
							class={`inline-flex min-h-[44px] items-center rounded-full ${FOCUS_RING}`}
							href={snippets.guidePath}
						>
							<img
								alt={`Install ${snippets.domain} as an app`}
								height="44"
								src="/badge.svg"
								width="176"
							/>
						</a>
						<span class="text-sm text-slate-700">Self-contained SVG pill — no scripts or third-party hosts.</span>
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
					class="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
				>
					<h2
						class="text-xl font-bold text-slate-900"
						id="qr-section-heading"
					>
						QR code
					</h2>
					<p class="mt-1 text-sm text-slate-600">
						Let desktop visitors scan to open the mobile install guide for <strong class="[overflow-wrap:anywhere]"
							>{snippets.domain}</strong
						>.
					</p>

					<div class="mt-4 flex justify-center rounded-xl border border-slate-200 bg-white p-4">
						<img
							alt={`QR code to install ${snippets.domain} as an app`}
							class="h-[180px] w-[180px]"
							height="180"
							src={snippets.qrDataUri}
							width="180"
						/>
					</div>

					<div class="mt-4 flex flex-col gap-2">
						<button
							class={`inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
							on:click={() => snippets && copySnippet('qrSvg', 'QR code SVG', snippets.qrSvg)}
							type="button"
						>
							{copyState.qrSvg === 'copied' ? 'Copied!' : 'Copy QR SVG'}
						</button>
						<a
							class={`inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${FOCUS_RING}`}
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
			class="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="embed-guide-heading"
			>
				How to embed app install instructions on your site
			</h2>
			<p class="mt-2 text-base leading-relaxed text-slate-700">
				Add a ready-made <strong>Install as App</strong> guide to your help center, docs site, or onboarding screen
				without writing device-specific instructions. The embedded iframe detects Android, iPhone/iPad, and desktop
				browsers, guides visitors through browser-menu installation, and stays readable from <strong>180 px</strong>
				tall and up. For a <strong>GitHub README</strong>, use the <strong>Markdown badge</strong> above instead —
				GitHub removes <code>&lt;iframe&gt;</code> tags from rendered Markdown.
			</p>

			<div class="mt-5">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-slate-200 text-slate-900">
							<th class="w-[24%] py-2.5 pr-2 font-semibold sm:pr-4">Preset</th>
							<th class="w-[22%] py-2.5 pr-2 font-semibold sm:pr-4">Height</th>
							<th class="w-[54%] py-2.5 font-semibold">Best for</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 text-slate-700 [overflow-wrap:anywhere]">
						{#each EMBED_PRESETS as preset (preset.id)}
							<tr>
								<td class="py-2.5 pr-2 font-medium text-slate-900 sm:pr-4">{preset.label}</td>
								<td class="py-2.5 pr-2 sm:pr-4">{preset.height} px</td>
								<td class="py-2.5">{preset.summary}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>
</main>
