<script>
	import { browser } from '$app/environment'
	import { goto } from '$app/navigation'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import InstallGuide from '$lib/components/InstallGuide.svelte'
	import SiteBadge from '$lib/components/SiteBadge.svelte'
	import { GUIDES, POPULAR_SITES } from '$lib/data/guides.js'
	import { detectDevice } from '$lib/device.js'
	import { buildHomeStructuredData, domainFromUrlInput } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	const QUICK_TRY_DOMAINS = ['instagram.com', 'youtube.com', 'reddit.com']

	const device = detectDevice(browser ? navigator : {})

	let previewDomain = QUICK_TRY_DOMAINS[0]
	let urlInput = ''
	let formError = ''
	/** @type {HTMLInputElement | null} */
	let urlInputEl = null
	/** @type {HTMLElement | null} */
	let formErrorEl = null

	const jsonLd = buildHomeStructuredData()

	/** @param {string} sample */
	function pickSample(sample) {
		previewDomain = sample
		urlInput = sample
		formError = ''
	}

	function syncPreviewFromInput() {
		const candidate = domainFromUrlInput(urlInput.trim())
		if (candidate) previewDomain = candidate
	}

	async function onSubmit() {
		const raw = (urlInputEl ? urlInputEl.value : urlInput).trim()
		if (!raw) {
			formError = ''
			goto(`/from/${encodeURIComponent(previewDomain || QUICK_TRY_DOMAINS[0])}`)
			return
		}

		const domain = domainFromUrlInput(raw)
		if (!domain) {
			formError = 'Enter a valid website address, such as instagram.com or youtube.com.'
			await revealFormError(
				() => formErrorEl,
				() => urlInputEl
			)
			return
		}

		formError = ''
		goto(`/from/${encodeURIComponent(domain)}`)
	}
</script>

<svelte:head>
	{@html `<script type="application/ld+json">${jsonLd}</script>`}
</svelte:head>

<main class="[overflow-wrap:anywhere]">
	<!-- Compact hero so the live interactive install guide leads above the fold -->
	<section class="bg-white pb-5 pt-5 sm:pb-6 sm:pt-8">
		<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
			<div class="mx-auto max-w-2xl text-left sm:text-center">
				<h1 class="text-[1.7rem] font-bold leading-[1.12] tracking-[-0.025em] text-slate-900 sm:text-4xl">
					Turn any website into an app
				</h1>

				<p class="mt-2 text-sm leading-snug text-slate-600 sm:text-base">
					Step-by-step install guides for iPhone, Android, iPad, and desktop.
				</p>

				<form
					action="/guides#website-url"
					class="mt-4 sm:mx-auto sm:max-w-xl"
					method="GET"
					on:submit|preventDefault={onSubmit}
				>
					<div class="flex flex-row gap-2">
						<div class="min-w-0 flex-1">
							<label
								class="sr-only"
								for="website-url">Website address</label
							>
							<input
								aria-describedby={formError ? 'website-url-error' : undefined}
								aria-invalid={formError ? 'true' : undefined}
								autocapitalize="none"
								autocomplete="url"
								bind:this={urlInputEl}
								bind:value={urlInput}
								class="ds-input ds-focus"
								id="website-url"
								inputmode="url"
								name="website-url"
								on:input={syncPreviewFromInput}
								placeholder="instagram.com"
								spellcheck="false"
								type="text"
							/>
						</div>
						<button
							class="ds-btn-primary ds-focus shrink-0"
							type="submit"
						>
							Show steps
						</button>
					</div>

					{#if formError}
						<div
							bind:this={formErrorEl}
							class="ds-alert-error mt-2.5 scroll-my-4 px-3.5 py-2.5 text-left text-sm font-medium"
							id="website-url-error"
							role="alert"
						>
							{formError}
						</div>
					{/if}
				</form>

				<div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 sm:justify-center">
					<span>Examples:</span>
					{#each QUICK_TRY_DOMAINS as sample (sample)}
						<a
							aria-current={previewDomain === sample ? 'true' : undefined}
							class={`ds-focus rounded px-1 py-0.5 text-xs underline underline-offset-4 transition ${
								previewDomain === sample
									? 'font-semibold text-slate-900 decoration-slate-900 decoration-2'
									: 'font-medium text-slate-600 decoration-slate-300 hover:text-slate-900 hover:decoration-slate-900'
							}`}
							href={`/from/${sample}`}
							on:click|preventDefault={() => pickSample(sample)}
						>
							{sample}
						</a>
					{/each}
				</div>
			</div>
		</div>
	</section>

	<!-- Live interactive install guide preview (flat on white, no nested card) -->
	<section
		aria-label="Live interactive install guide preview"
		class="border-b border-slate-200 bg-white pb-6 pt-2 sm:pb-8 sm:pt-3"
	>
		<div class="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
			<InstallGuide
				{device}
				domain={previewDomain}
				inline={true}
				mode="embed"
			/>

			<div class="mt-2 flex items-center justify-end">
				<a
					class="ds-link ds-focus inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold sm:text-sm"
					href={`/from/${encodeURIComponent(previewDomain)}`}
				>
					Open full page
					<span aria-hidden="true">↗</span>
				</a>
			</div>
		</div>
	</section>

	<!-- Popular websites -->
	<section
		aria-labelledby="popular-guides-heading"
		class="bg-white py-12 sm:py-16"
	>
		<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2
					class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
					id="popular-guides-heading"
				>
					Popular install guides
				</h2>
				<p class="text-sm text-slate-600">Tap any site for device-specific steps</p>
			</div>

			<ul class="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
				{#each POPULAR_SITES as site (site.domain)}
					<li class="flex min-w-0">
						<a
							class="ds-focus group flex min-h-[54px] w-full min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:border-slate-400 hover:bg-slate-50"
							href={`/from/${site.domain}`}
						>
							<SiteBadge
								icon={site.icon}
								name={site.name}
							/>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-semibold text-slate-900">
									{site.name}
								</span>
								<span class="block truncate text-xs text-slate-500">{site.domain}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	</section>

	<!-- Device & browser guides -->
	<section
		aria-labelledby="device-guides-heading"
		class="border-t border-slate-200 bg-slate-50 py-12 sm:py-16"
	>
		<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<div>
					<h2
						class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
						id="device-guides-heading"
					>
						Device &amp; browser guides
					</h2>
					<p class="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600">
						Every browser puts its install menu in a different spot. Pick your device below for exact steps, checks, and
						how to remove an app later.
					</p>
				</div>
				<a
					class="ds-link ds-focus inline-flex min-h-[44px] items-center text-sm font-semibold"
					href="/guides"
				>
					All device guides
				</a>
			</div>

			<ul class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each GUIDES as guide (guide.slug)}
					<li class="flex min-w-0">
						<a
							class="ds-focus group flex min-h-[72px] w-full min-w-0 items-center gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition hover:border-slate-400 hover:bg-slate-50/60"
							href={`/guides/${guide.slug}`}
						>
							<span
								class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"
							>
								<GuideIcon
									className="h-5 w-5"
									icon={guide.icon}
								/>
							</span>
							<span class="min-w-0 flex-1">
								<span class="block text-sm font-semibold text-slate-900">
									{guide.cardTitle}
								</span>
								<span class="mt-0.5 block text-xs leading-snug text-slate-600">{guide.covers}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	</section>

	<!-- How it works + What is a PWA -->
	<section
		aria-labelledby="how-it-works-heading"
		class="border-t border-slate-200 bg-white py-12 sm:py-16"
	>
		<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
			<h2
				class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
				id="how-it-works-heading"
			>
				How it works
			</h2>
			<ol class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
				<li class="flex flex-col">
					<div
						aria-hidden="true"
						class="mb-4 flex h-28 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4"
					>
						<svg
							class="h-full w-full max-w-[230px]"
							fill="none"
							viewBox="0 0 230 80"
						>
							<rect
								fill="#ffffff"
								height="44"
								rx="8"
								stroke="#cbd5e1"
								stroke-width="1.5"
								width="222"
								x="4"
								y="18"
							/>
							<circle
								cx="22"
								cy="40"
								r="6"
								stroke="#94a3b8"
								stroke-width="1.5"
							/>
							<path
								d="M22 34c2 2 2 10 0 12m0-12c-2 2-2 10 0 12M16 40h12"
								stroke="#94a3b8"
								stroke-width="1.2"
							/>
							<text
								fill="#0f172a"
								font-family="ui-monospace,SFMono-Regular,Menlo,monospace"
								font-size="11.5"
								font-weight="600"
								x="36"
								y="44">your-site.com</text
							>
							<rect
								fill="#0f172a"
								height="28"
								rx="6"
								width="52"
								x="166"
								y="26"
							/>
							<path
								d="M185 40h14m0 0-4.5-4.5M199 40l-4.5 4.5"
								stroke="#ffffff"
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="1.8"
							/>
						</svg>
					</div>
					<p class="text-xs font-semibold tracking-wide text-slate-500">01</p>
					<p class="mt-1 text-sm font-semibold text-slate-900">Enter a website</p>
					<p class="mt-1.5 text-sm leading-relaxed text-slate-600">
						Type any address above to open an install page for that site.
					</p>
				</li>
				<li class="flex flex-col">
					<div
						aria-hidden="true"
						class="mb-4 flex h-28 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4"
					>
						<svg
							class="h-full w-full max-w-[230px]"
							fill="none"
							viewBox="0 0 230 80"
						>
							<rect
								fill="#ffffff"
								height="66"
								rx="9"
								stroke="#cbd5e1"
								stroke-width="1.5"
								width="118"
								x="8"
								y="7"
							/>
							<rect
								fill="#0f172a"
								height="14"
								rx="4"
								width="98"
								x="18"
								y="17"
							/>
							<circle
								cx="26"
								cy="24"
								fill="#7ed4fc"
								r="3"
							/>
							<rect
								fill="#ffffff"
								height="3"
								rx="1.5"
								width="56"
								x="34"
								y="22.5"
							/>
							<circle
								cx="26"
								cy="42"
								fill="#e2e8f0"
								r="4"
							/>
							<rect
								fill="#cbd5e1"
								height="3.5"
								rx="1.75"
								width="66"
								x="36"
								y="40.25"
							/>
							<circle
								cx="26"
								cy="57"
								fill="#e2e8f0"
								r="4"
							/>
							<rect
								fill="#cbd5e1"
								height="3.5"
								rx="1.75"
								width="52"
								x="36"
								y="55.25"
							/>
							<rect
								fill="#ffffff"
								height="68"
								rx="12"
								stroke="#0f172a"
								stroke-width="2"
								width="46"
								x="148"
								y="6"
							/>
							<rect
								fill="#e2e8f0"
								height="3"
								rx="1.5"
								width="14"
								x="164"
								y="12"
							/>
							<rect
								fill="#f1f5f9"
								height="26"
								rx="4"
								width="34"
								x="154"
								y="20"
							/>
							<rect
								fill="#ffffff"
								height="14"
								rx="4"
								stroke="#0f172a"
								stroke-width="1.5"
								width="34"
								x="154"
								y="52"
							/>
							<circle
								cx="171"
								cy="59"
								r="3.5"
								stroke="#0ea5e9"
								stroke-width="1.8"
							/>
							<path
								d="M126 40h16m-4-4 4 4-4 4"
								stroke="#94a3b8"
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="1.5"
							/>
						</svg>
					</div>
					<p class="text-xs font-semibold tracking-wide text-slate-500">02</p>
					<p class="mt-1 text-sm font-semibold text-slate-900">Follow your device steps</p>
					<p class="mt-1.5 text-sm leading-relaxed text-slate-600">
						We detect iPhone, iPad, Android, Windows, and Mac and show the matching browser steps.
					</p>
				</li>
				<li class="flex flex-col">
					<div
						aria-hidden="true"
						class="mb-4 flex h-28 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4"
					>
						<svg
							class="h-full w-full max-w-[230px]"
							fill="none"
							viewBox="0 0 230 80"
						>
							<rect
								fill="#ffffff"
								height="66"
								rx="12"
								stroke="#cbd5e1"
								stroke-width="1.5"
								width="162"
								x="34"
								y="7"
							/>
							<rect
								fill="#e2e8f0"
								height="20"
								rx="5"
								width="20"
								x="52"
								y="20"
							/>
							<rect
								fill="#e2e8f0"
								height="20"
								rx="5"
								width="20"
								x="84"
								y="20"
							/>
							<rect
								fill="#0f172a"
								height="22"
								rx="6"
								width="22"
								x="115"
								y="19"
							/>
							<path
								d="M126 24.5v8.5m0 0-3-3m3 3 3-3M121.5 36h9"
								stroke="#7ed4fc"
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="1.7"
							/>
							<rect
								fill="#e2e8f0"
								height="20"
								rx="5"
								width="20"
								x="148"
								y="20"
							/>
							<rect
								fill="#e2e8f0"
								height="4"
								rx="2"
								width="24"
								x="114"
								y="46"
							/>
							<rect
								fill="#f1f5f9"
								height="12"
								rx="6"
								width="116"
								x="57"
								y="55"
							/>
							<circle
								cx="75"
								cy="61"
								fill="#cbd5e1"
								r="3"
							/>
							<circle
								cx="95"
								cy="61"
								fill="#cbd5e1"
								r="3"
							/>
							<circle
								cx="115"
								cy="61"
								fill="#0f172a"
								r="3.2"
							/>
							<circle
								cx="135"
								cy="61"
								fill="#cbd5e1"
								r="3"
							/>
							<circle
								cx="155"
								cy="61"
								fill="#cbd5e1"
								r="3"
							/>
						</svg>
					</div>
					<p class="text-xs font-semibold tracking-wide text-slate-500">03</p>
					<p class="mt-1 text-sm font-semibold text-slate-900">Opens like a native app</p>
					<p class="mt-1.5 text-sm leading-relaxed text-slate-600">
						The site gets its own Home Screen or Dock icon, opens full screen without browser bars, and updates on its
						own.
					</p>
				</li>
			</ol>

			<div class="mt-10 border-t border-slate-200 pt-10">
				<h2
					class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
					id="what-is-pwa-heading"
				>
					What is a PWA?
				</h2>
				<p class="mt-2.5 max-w-3xl text-base leading-relaxed text-slate-600">
					A Progressive Web App (PWA) is a website you can install directly from your browser. It adds an icon to your
					Home Screen or Dock, opens in its own app window, and updates itself whenever the website changes.
				</p>
			</div>
		</div>
	</section>

	<!-- Site-owner section below visitor value -->
	<section
		aria-labelledby="site-owners-heading"
		class="border-t border-slate-200 bg-slate-50 py-12 sm:py-16"
	>
		<div class="mx-auto max-w-5xl px-5 sm:px-6 lg:px-8">
			<div class="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
				<div class="lg:col-span-7">
					<h2
						class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
						id="site-owners-heading"
					>
						For website owners
					</h2>
					<p class="mt-2.5 text-base leading-relaxed text-slate-600">
						Send visitors to one install link for their device, or add the live guide to your own site for free.
					</p>
					<ul class="mt-4 space-y-2 text-sm text-slate-700">
						<li>• Hosted install link ready to share for your domain</li>
						<li>• Copy-paste iframe, install badge, and QR code</li>
						<li>• Quick check for Chrome and Edge install prompts</li>
					</ul>
				</div>
				<div class="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
					<a
						class="ds-btn-primary ds-focus"
						href="/embed"
					>
						Embed &amp; Badge Builder
					</a>
					<a
						class="ds-btn-secondary ds-focus"
						data-sveltekit-preload-data="off"
						href="/check"
					>
						Check your site
					</a>
				</div>
			</div>
		</div>
	</section>
</main>
