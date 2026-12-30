<script>
	import { goto } from '$app/navigation'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import SiteBadge from '$lib/components/SiteBadge.svelte'
	import { GUIDES, POPULAR_SITES } from '$lib/data/guides.js'
	import { buildHomeStructuredData, domainFromUrlInput } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'

	const QUICK_TRY_DOMAINS = ['instagram.com', 'youtube.com', 'open.spotify.com']

	let urlInput = ''
	let formError = ''
	/** @type {HTMLInputElement | null} */
	let urlInputEl = null
	/** @type {HTMLElement | null} */
	let formErrorEl = null

	const jsonLd = buildHomeStructuredData()

	async function onSubmit() {
		const raw = (urlInputEl ? urlInputEl.value : urlInput).trim()
		const domain = domainFromUrlInput(raw)

		if (!domain) {
			formError = 'Enter a valid website URL, such as youtube.com or https://youtube.com'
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

<main class="bg-slate-100 pb-16 pt-6 [overflow-wrap:anywhere] sm:pb-20 sm:pt-10">
	<div class="mx-auto max-w-6xl space-y-12 px-4 min-[380px]:px-5 sm:space-y-14 sm:px-6 lg:px-8">
		<!-- Visitor-first hero -->
		<section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 lg:p-12">
			<div class="mx-auto max-w-2xl text-left sm:text-center">
				<h1 class="text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
					Put any website on your <span class="text-sky-700 sm:whitespace-nowrap">home screen</span>
				</h1>

				<p class="mt-4 text-base leading-relaxed text-slate-700 sm:text-lg">
					Enter any website to get clear, visual install steps tailored to your iPhone, iPad, Android phone, or
					computer. No app store needed.
				</p>

				<form
					action="/guides#website-url"
					class="mt-6 sm:mx-auto sm:mt-8 sm:max-w-xl"
					method="GET"
					on:submit|preventDefault={onSubmit}
				>
					<div class="flex flex-col gap-3 sm:flex-row">
						<div class="min-w-0 flex-1">
							<label
								class="sr-only"
								for="website-url">Website URL</label
							>
							<input
								aria-describedby={formError ? 'website-url-error' : undefined}
								aria-invalid={formError ? 'true' : undefined}
								autocapitalize="none"
								autocomplete="url"
								bind:this={urlInputEl}
								bind:value={urlInput}
								class={`block min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder-slate-500 shadow-sm transition focus-visible:border-sky-700 ${FOCUS_RING}`}
								id="website-url"
								inputmode="url"
								name="website-url"
								placeholder="instagram.com or any website URL"
								required
								spellcheck="false"
								type="text"
							/>
						</div>
						<button
							class={`inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-xl bg-sky-700 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-sky-800 ${FOCUS_RING}`}
							type="submit"
						>
							Show install steps
						</button>
					</div>

					{#if formError}
						<div
							bind:this={formErrorEl}
							class="mt-3 scroll-my-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-left text-sm font-medium text-rose-900"
							id="website-url-error"
							role="alert"
						>
							{formError}
						</div>
					{/if}
				</form>

				<div class="mt-5 flex flex-wrap items-center gap-2 sm:justify-center">
					<span class="text-xs font-medium text-slate-600">Try:</span>
					{#each QUICK_TRY_DOMAINS as sample (sample)}
						<a
							class={`inline-flex min-h-[36px] items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 ${FOCUS_RING}`}
							href={`/from/${sample}`}
						>
							{sample}
						</a>
					{/each}
					<a
						class={`inline-flex min-h-[36px] items-center rounded-full px-2.5 py-1 text-xs font-semibold text-sky-700 underline decoration-sky-700/40 underline-offset-2 transition hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
						href="/from/paste.photos"
					>
						Live example
					</a>
				</div>
			</div>
		</section>

		<!-- Popular websites with crisp icon badges -->
		<section aria-labelledby="popular-guides-heading">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2
					class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
					id="popular-guides-heading"
				>
					Popular install guides
				</h2>
				<p class="text-sm text-slate-600">Tap any site for instant device-specific steps</p>
			</div>

			<ul class="mt-5 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
				{#each POPULAR_SITES as site (site.domain)}
					<li class="flex min-w-0">
						<a
							class={`group flex min-h-[60px] w-full min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition hover:border-sky-300 hover:shadow ${FOCUS_RING}`}
							href={`/from/${site.domain}`}
						>
							<SiteBadge
								icon={site.icon}
								name={site.name}
							/>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-sm font-semibold text-slate-900 group-hover:text-sky-700">
									{site.name}
								</span>
								<span class="block truncate text-xs text-slate-600">{site.domain}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>

		<!-- Device install guides -->
		<section aria-labelledby="device-guides-heading">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2
					class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
					id="device-guides-heading"
				>
					Device install guides
				</h2>
				<a
					class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sm font-semibold text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="/guides"
				>
					View all device guides
				</a>
			</div>

			<ul class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each GUIDES as guide (guide.slug)}
					<li class="flex min-w-0">
						<a
							class={`group flex min-h-[64px] w-full min-w-0 items-center gap-3.5 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm transition hover:border-sky-300 hover:shadow ${FOCUS_RING}`}
							href={`/guides/${guide.slug}`}
						>
							<span
								class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"
							>
								<GuideIcon
									className="h-5 w-5"
									icon={guide.icon}
								/>
							</span>
							<span class="min-w-0 flex-1">
								<span class="block text-sm font-semibold text-slate-900 group-hover:text-sky-700">
									{guide.cardTitle}
								</span>
								<span class="mt-0.5 block text-xs text-slate-600">{guide.covers}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>

		<!-- How it works + What is a PWA -->
		<section aria-labelledby="how-it-works-heading">
			<h2
				class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
				id="how-it-works-heading"
			>
				How it works
			</h2>
			<ol class="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
				<li class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-700">1. Enter a website</p>
					<p class="mt-2 text-sm leading-relaxed text-slate-700">
						Type any website address above to open a dedicated install page in seconds.
					</p>
				</li>
				<li class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-700">2. Follow your device steps</p>
					<p class="mt-2 text-sm leading-relaxed text-slate-700">
						The page detects iPhone, iPad, Android, Windows, and Mac and animates the exact browser menu taps.
					</p>
				</li>
				<li class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-700">3. Open like a native app</p>
					<p class="mt-2 text-sm leading-relaxed text-slate-700">
						The site gets its own Home Screen or Dock icon, launches in its own window, and stays up to date
						automatically.
					</p>
				</li>
			</ol>
		</section>

		<section
			aria-labelledby="what-is-pwa-heading"
			class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="what-is-pwa-heading"
			>
				What is a PWA?
			</h2>
			<p class="mt-2.5 max-w-3xl text-base leading-relaxed text-slate-700">
				A Progressive Web App (PWA) is a website you can install on your phone or computer directly from your browser
				without an app store. It adds an icon to your home screen or desktop, opens in its own window, and stays up to
				date automatically.
			</p>
		</section>

		<!-- Site-owner / embed section below visitor value -->
		<section
			aria-labelledby="site-owners-heading"
			class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
		>
			<div class="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
				<div class="max-w-2xl">
					<p class="text-xs font-semibold uppercase tracking-wider text-sky-700">For website owners</p>
					<h2
						class="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
						id="site-owners-heading"
					>
						Help your visitors install your web app
					</h2>
					<p class="mt-2 text-sm leading-relaxed text-slate-700 sm:text-base">
						Embed an interactive install guide on your docs or onboarding page, add an Install as App badge to your site
						or README, or generate a scannable QR code — free with no scripts required.
					</p>
				</div>
				<div class="flex shrink-0 flex-wrap gap-3">
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 ${FOCUS_RING}`}
						href="/embed"
					>
						Embed &amp; Badge Builder
					</a>
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
						href="/embed#qr-section-heading"
					>
						Get QR code
					</a>
				</div>
			</div>
		</section>
	</div>
</main>
