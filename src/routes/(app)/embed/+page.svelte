<script>
	import { onDestroy } from 'svelte'
	import { domainFromUrlInput, SITE_ORIGIN } from '$lib/domain.js'
	import { buildEmbedSnippets, DEFAULT_PREVIEW_DOMAIN, EMBED_PRESETS } from '$lib/embed.js'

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
	/** @type {Record<string, HTMLTextAreaElement | null>} */
	const textareaRefs = {
		iframe: null,
		badgeHtml: null,
		badgeMarkdown: null,
		qrSvg: null
	}
	/** @type {Record<string, 'idle' | 'copied' | 'blocked'>} */
	let copyState = {
		iframe: 'idle',
		badgeHtml: 'idle',
		badgeMarkdown: 'idle',
		qrSvg: 'idle'
	}
	let liveAnnouncement = ''
	/** @type {Record<string, ReturnType<typeof setTimeout> | undefined>} */
	const resetTimers = {}

	onDestroy(() => {
		for (const timer of Object.values(resetTimers)) clearTimeout(timer)
	})

	let lastData = data
	$: if (data !== lastData) {
		lastData = data
		inputValue = data.inputValue
		presetId = data.presetId
		errorMessage = data.errorMessage
		isSample = data.isSample
		snippets = data.snippets
	}

	const structuredData = JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: 'Install PWA Embed & Badge Generator',
			url: `${SITE_ORIGIN}/embed`,
			applicationCategory: 'DeveloperApplication',
			operatingSystem: 'Any',
			description:
				'Generate a live-preview PWA install guide iframe, self-contained HTML or Markdown Install as App badge, and QR code for any website.',
			offers: {
				'@type': 'Offer',
				price: '0',
				priceCurrency: 'USD'
			}
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{
					'@type': 'ListItem',
					position: 1,
					name: 'Home',
					item: `${SITE_ORIGIN}/`
				},
				{
					'@type': 'ListItem',
					position: 2,
					name: 'Embed & Badge Builder',
					item: `${SITE_ORIGIN}/embed`
				}
			]
		}
	]).replace(/</g, '\\u003c')

	/**
	 * @param {string} rawDomain
	 * @param {string} nextPresetId
	 */
	function applyDomain(rawDomain, nextPresetId) {
		const trimmed = rawDomain.trim()
		presetId = nextPresetId
		if (!trimmed) {
			errorMessage = null
			isSample = true
			inputValue = ''
			snippets = buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, nextPresetId)
			return
		}

		const normalized = domainFromUrlInput(trimmed)
		if (!normalized) {
			errorMessage =
				'Enter a valid public website domain, such as youtube.com or https://youtube.com/path. Invalid, local, or private addresses cannot be embedded.'
			isSample = false
			snippets = null
			domainInputEl?.focus()
			return
		}

		errorMessage = null
		isSample = false
		inputValue = normalized
		snippets = buildEmbedSnippets(normalized, nextPresetId)
	}

	function handleSubmit() {
		applyDomain(domainInputEl ? domainInputEl.value : inputValue, presetId)
	}

	/** @param {string} nextPresetId */
	function selectPreset(nextPresetId) {
		presetId = nextPresetId
		if (snippets) {
			snippets = buildEmbedSnippets(snippets.domain, nextPresetId)
		} else if (!inputValue.trim()) {
			snippets = buildEmbedSnippets(DEFAULT_PREVIEW_DOMAIN, nextPresetId)
		}
	}

	/**
	 * Copy text with clipboard API, execCommand fallback, and visible/announced manual fallback when blocked.
	 * @param {'iframe' | 'badgeHtml' | 'badgeMarkdown' | 'qrSvg'} key
	 * @param {string} label
	 * @param {string} text
	 */
	async function copySnippet(key, label, text) {
		let copied = false

		if (
			typeof navigator !== 'undefined' &&
			navigator.clipboard &&
			typeof navigator.clipboard.writeText === 'function'
		) {
			try {
				await navigator.clipboard.writeText(text)
				copied = true
			} catch {
				copied = false
			}
		}

		if (!copied) {
			const textarea = textareaRefs[key]
			if (textarea) {
				textarea.focus()
				textarea.select()
				textarea.setSelectionRange(0, text.length)
				try {
					copied = Boolean(document.execCommand && document.execCommand('copy'))
				} catch {
					copied = false
				}
			}
		}

		clearTimeout(resetTimers[key])
		if (copied) {
			copyState = { ...copyState, [key]: 'copied' }
			liveAnnouncement = `${label} copied to clipboard.`
			resetTimers[key] = setTimeout(() => {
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

<main class="via-base-0 bg-gradient-to-b from-base-100 pb-16 pt-2 sm:pt-6">
	<div class="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-700"
		>
			<ol class="flex flex-wrap items-center gap-2">
				<li>
					<a
						class="inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-900 underline decoration-sky-900/40 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href="/"
					>
						Home
					</a>
				</li>
				<li
					aria-hidden="true"
					class="text-gray-500"
				>
					/
				</li>
				<li
					aria-current="page"
					class="font-medium text-gray-900"
				>
					Embed &amp; Badge Builder
				</li>
			</ol>

			<a
				class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
				href={snippets && !isSample ? `/check?url=${encodeURIComponent(snippets.domain)}` : '/check'}
			>
				PWA Installability Checker
			</a>
		</nav>

		<!-- Screen-reader live region for copy confirmations and fallbacks -->
		<div
			aria-live="polite"
			class="sr-only"
			role="status"
		>
			{liveAnnouncement}
		</div>

		<section class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
			<h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-4xl">Embed Install Guide &amp; Badge</h1>
			<p class="mt-2 max-w-2xl text-base text-gray-700">
				Enter your website to preview the live install guide iframe and copy ready-made HTML, Markdown badge, or QR code
				snippets. Free to use on any site, documentation page, or README.
			</p>

			<form
				action="/embed"
				class="mt-6"
				method="GET"
				on:submit|preventDefault={handleSubmit}
			>
				<input
					name="size"
					type="hidden"
					value={presetId}
				/>
				<label
					class="block text-sm font-semibold text-gray-900"
					for="embed-domain"
				>
					Website domain or URL
				</label>
				<div class="mt-2 flex flex-col gap-3 sm:flex-row">
					<input
						aria-describedby={errorMessage ? 'embed-domain-error embed-domain-help' : 'embed-domain-help'}
						aria-invalid={errorMessage ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={domainInputEl}
						bind:value={inputValue}
						class="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-base text-gray-900 placeholder-gray-500 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						id="embed-domain"
						inputmode="url"
						name="domain"
						placeholder="youtube.com or https://youtube.com"
						spellcheck="false"
						type="text"
					/>
					<button
						class="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-primary to-secondary px-6 py-2.5 text-base font-semibold text-primary-content shadow-sm hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						type="submit"
					>
						Generate snippets
					</button>
				</div>

				<p
					class="mt-2 text-sm text-gray-600"
					id="embed-domain-help"
				>
					Accepts bare domains (<code>youtube.com</code>) or full URLs. Works with or without JavaScript.
				</p>

				{#if errorMessage}
					<div
						class="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="embed-domain-error"
						role="alert"
					>
						{errorMessage}
					</div>
				{/if}
			</form>

			<div class="mt-5 flex flex-wrap items-center gap-2 text-sm">
				<span class="font-medium text-gray-700">Try an example:</span>
				{#each SAMPLE_DOMAINS as sample}
					<a
						class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-gray-50 px-3.5 text-sm font-medium text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href={`/embed?domain=${encodeURIComponent(sample)}&size=${encodeURIComponent(presetId)}`}
						on:click|preventDefault={() => applyDomain(sample, presetId)}
					>
						{sample}
					</a>
				{/each}
			</div>
		</section>

		{#if snippets}
			<!-- Live iframe embed preview + snippet -->
			<section
				aria-labelledby="iframe-section-heading"
				class="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
			>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="min-w-0">
						<h2
							class="text-xl font-bold text-gray-900"
							id="iframe-section-heading"
						>
							Install guide iframe
						</h2>
						<p class="mt-1 text-sm text-gray-600">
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
							class="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3.5 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={snippets.guidePath}
						>
							Open install guide
						</a>
						<a
							class="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3.5 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={`/check?url=${encodeURIComponent(snippets.domain)}`}
						>
							Check installability
						</a>
					</div>
				</div>

				<!-- Size presets -->
				<fieldset class="mt-5">
					<legend class="text-sm font-semibold text-gray-900">Size preset (all tested to fit without scrolling)</legend>
					<div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
						{#each EMBED_PRESETS as preset (preset.id)}
							{@const selected = snippets.preset.id === preset.id}
							<a
								aria-current={selected ? 'true' : undefined}
								class={`inline-flex min-h-[44px] flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2 ${
									selected
										? 'border-sky-900 bg-sky-50 text-sky-950 ring-1 ring-sky-900'
										: 'border-gray-300 bg-white text-gray-900 hover:bg-gray-50'
								}`}
								href={`/embed?domain=${encodeURIComponent(snippets.domain)}&size=${encodeURIComponent(preset.id)}`}
								on:click|preventDefault={() => selectPreset(preset.id)}
							>
								<span class="text-sm font-semibold">{preset.label}</span>
								<span class="text-xs text-gray-700">{preset.height} px high</span>
							</a>
						{/each}
					</div>
					<p class="mt-2 text-sm text-gray-600">{snippets.preset.summary}</p>
				</fieldset>

				<!-- Live iframe container with explicit height so preview never causes CLS -->
				<div class="mt-5 overflow-hidden rounded-xl border border-gray-300 bg-base-100">
					<iframe
						class="block w-full border-0"
						height={snippets.preset.height}
						loading="lazy"
						src={snippets.embedPath}
						style={`height: ${snippets.preset.height}px;`}
						title={`Live install guide preview for ${snippets.domain}`}
						width="100%"
					/>
				</div>

				<!-- Iframe snippet copy area -->
				<div class="mt-5">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<label
							class="text-sm font-semibold text-gray-900"
							for="snippet-iframe"
						>
							HTML iframe snippet
						</label>
						<button
							class="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							on:click={() => snippets && copySnippet('iframe', 'Iframe snippet', snippets.iframeHtml)}
							type="button"
						>
							{copyState.iframe === 'copied' ? 'Copied!' : 'Copy iframe snippet'}
						</button>
					</div>
					<textarea
						bind:this={textareaRefs.iframe}
						class="mt-2 block w-full rounded-lg border border-gray-300 bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-900 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						id="snippet-iframe"
						readonly
						rows="3"
						value={snippets.iframeHtml}
					/>
					{#if copyState.iframe === 'copied'}
						<p class="mt-2 text-sm font-medium text-emerald-900">Iframe snippet copied to clipboard.</p>
					{:else if copyState.iframe === 'blocked'}
						<p class="mt-2 text-sm font-medium text-amber-950">
							Clipboard is blocked. The iframe snippet is selected above — press Ctrl+C (or ⌘C) to copy.
						</p>
					{/if}
				</div>
			</section>

			<!-- Badge + QR code grid -->
			<div class="mt-6 grid gap-6 lg:grid-cols-3">
				<!-- Self-contained badge -->
				<section
					aria-labelledby="badge-section-heading"
					class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8 lg:col-span-2"
				>
					<h2
						class="text-xl font-bold text-gray-900"
						id="badge-section-heading"
					>
						Install badge (HTML &amp; Markdown)
					</h2>
					<p class="mt-1 text-sm text-gray-600">
						Links directly to your hosted install page (<code class="[overflow-wrap:anywhere]"
							>/from/{snippets.domain}</code
						>).
					</p>

					<div class="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
						<a
							class="inline-flex min-h-[44px] items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={snippets.guidePath}
						>
							<img
								alt={`Install ${snippets.domain} as an app`}
								height="44"
								src="/badge.svg"
								width="176"
							/>
						</a>
						<span class="text-sm text-gray-700">Self-contained SVG pill — no scripts or third-party hosts.</span>
					</div>

					<!-- HTML badge snippet -->
					<div class="mt-5">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<label
								class="text-sm font-semibold text-gray-900"
								for="snippet-badge-html"
							>
								HTML badge (inline SVG)
							</label>
							<button
								class="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
								on:click={() => snippets && copySnippet('badgeHtml', 'HTML badge', snippets.badgeHtml)}
								type="button"
							>
								{copyState.badgeHtml === 'copied' ? 'Copied!' : 'Copy HTML badge'}
							</button>
						</div>
						<textarea
							bind:this={textareaRefs.badgeHtml}
							class="mt-2 block w-full rounded-lg border border-gray-300 bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-900 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							id="snippet-badge-html"
							readonly
							rows="4"
							value={snippets.badgeHtml}
						/>
						{#if copyState.badgeHtml === 'copied'}
							<p class="mt-2 text-sm font-medium text-emerald-900">HTML badge copied to clipboard.</p>
						{:else if copyState.badgeHtml === 'blocked'}
							<p class="mt-2 text-sm font-medium text-amber-950">
								Clipboard is blocked. The HTML badge is selected above — press Ctrl+C (or ⌘C) to copy.
							</p>
						{/if}
					</div>

					<!-- Markdown badge snippet -->
					<div class="mt-5">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<label
								class="text-sm font-semibold text-gray-900"
								for="snippet-badge-md"
							>
								Markdown badge (for README &amp; docs)
							</label>
							<button
								class="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
								on:click={() => snippets && copySnippet('badgeMarkdown', 'Markdown badge', snippets.badgeMarkdown)}
								type="button"
							>
								{copyState.badgeMarkdown === 'copied' ? 'Copied!' : 'Copy Markdown badge'}
							</button>
						</div>
						<textarea
							bind:this={textareaRefs.badgeMarkdown}
							class="mt-2 block w-full rounded-lg border border-gray-300 bg-gray-50 p-3 font-mono text-xs leading-relaxed text-gray-900 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							id="snippet-badge-md"
							readonly
							rows="2"
							value={snippets.badgeMarkdown}
						/>
						{#if copyState.badgeMarkdown === 'copied'}
							<p class="mt-2 text-sm font-medium text-emerald-900">Markdown badge copied to clipboard.</p>
						{:else if copyState.badgeMarkdown === 'blocked'}
							<p class="mt-2 text-sm font-medium text-amber-950">
								Clipboard is blocked. The Markdown badge is selected above — press Ctrl+C (or ⌘C) to copy.
							</p>
						{/if}
					</div>
				</section>

				<!-- QR code -->
				<section
					aria-labelledby="qr-section-heading"
					class="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
				>
					<h2
						class="text-xl font-bold text-gray-900"
						id="qr-section-heading"
					>
						QR code
					</h2>
					<p class="mt-1 text-sm text-gray-600">
						Let desktop visitors scan to open the mobile install guide for <strong class="[overflow-wrap:anywhere]"
							>{snippets.domain}</strong
						>.
					</p>

					<div class="mt-4 flex justify-center rounded-xl border border-gray-200 bg-white p-4">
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
							class="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							on:click={() => snippets && copySnippet('qrSvg', 'QR code SVG', snippets.qrSvg)}
							type="button"
						>
							{copyState.qrSvg === 'copied' ? 'Copied!' : 'Copy QR SVG'}
						</button>
						<a
							class="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							download={`${snippets.domain}-install-qr.svg`}
							href={snippets.qrDataUri}
						>
							Download SVG
						</a>
					</div>

					<label
						class="sr-only"
						for="snippet-qr-svg"
					>
						QR code SVG markup
					</label>
					<textarea
						bind:this={textareaRefs.qrSvg}
						class="mt-3 block w-full rounded-lg border border-gray-300 bg-gray-50 p-2 font-mono text-xs text-gray-900 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						id="snippet-qr-svg"
						readonly
						rows="2"
						value={snippets.qrSvg}
					/>
					{#if copyState.qrSvg === 'copied'}
						<p class="mt-2 text-sm font-medium text-emerald-900">QR code SVG copied to clipboard.</p>
					{:else if copyState.qrSvg === 'blocked'}
						<p class="mt-2 text-sm font-medium text-amber-950">
							Clipboard is blocked. The QR SVG is selected above — press Ctrl+C (or ⌘C) to copy.
						</p>
					{/if}
				</section>
			</div>
		{/if}

		<!-- Always server-rendered explanation for search & AI answers -->
		<section
			aria-labelledby="embed-guide-heading"
			class="mt-8 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-gray-900 sm:text-2xl"
				id="embed-guide-heading"
			>
				How to embed PWA install instructions on your site
			</h2>
			<p class="mt-2 text-base leading-relaxed text-gray-700">
				Add a ready-made <strong>Install as App</strong> guide to your help center, onboarding screen, or GitHub README
				without writing device-specific instructions. The embedded iframe automatically detects Android, iPhone/iPad,
				and desktop browsers and stays readable from <strong>180 px</strong> tall and up.
			</p>

			<div class="mt-5">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-gray-200 text-gray-900">
							<th class="w-[24%] py-2.5 pr-2 font-semibold sm:pr-4">Preset</th>
							<th class="w-[22%] py-2.5 pr-2 font-semibold sm:pr-4">Height</th>
							<th class="w-[54%] py-2.5 font-semibold">Best for</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-gray-200 text-gray-700 [overflow-wrap:anywhere]">
						{#each EMBED_PRESETS as preset (preset.id)}
							<tr>
								<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">{preset.label}</td>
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
