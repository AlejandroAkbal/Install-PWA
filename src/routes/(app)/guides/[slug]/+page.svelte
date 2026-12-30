<script>
	import { goto } from '$app/navigation'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import RichText from '$lib/components/RichText.svelte'
	import { buildGuideStructuredData, GUIDES_LAST_VERIFIED, GUIDES_LAST_VERIFIED_LABEL } from '$lib/data/guides.js'
	import { domainFromUrlInput } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	/** @type {import('./$types').PageData} */
	export let data

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'

	let siteInput = data.siteInput
	let siteError = data.siteError
	/** @type {HTMLInputElement | null} */
	let siteInputEl = null
	/** @type {HTMLElement | null} */
	let siteErrorEl = null

	let lastData = data
	$: if (data !== lastData) {
		lastData = data
		siteInput = data.siteInput
		siteError = data.siteError
	}

	$: guide = data.guide
	$: structuredData = buildGuideStructuredData(guide, data.imageUrl)

	async function handleSubmit() {
		const raw = (siteInputEl ? siteInputEl.value : siteInput).trim()
		const domain = domainFromUrlInput(raw)
		if (!domain) {
			siteError = 'Enter a valid public website address, such as youtube.com or https://youtube.com.'
			await revealFormError(
				() => siteErrorEl,
				() => siteInputEl
			)
			return
		}

		siteError = null
		goto(`/from/${encodeURIComponent(domain)}`)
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

<main class="bg-slate-100 pb-16 pt-4 [overflow-wrap:anywhere] sm:pt-6">
	<article class="mx-auto max-w-4xl px-4 min-[380px]:px-5 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700"
		>
			<ol class="flex min-w-0 items-center gap-1.5 sm:gap-2">
				<li class="shrink-0">
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
						href="/">Home</a
					>
				</li>
				<li
					aria-hidden="true"
					class="shrink-0 text-slate-600"
				>
					/
				</li>
				<li class="shrink-0">
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
						href="/guides">Guides</a
					>
				</li>
				<li
					aria-hidden="true"
					class="shrink-0 text-slate-600"
				>
					/
				</li>
				<li
					aria-current="page"
					class="min-w-0 truncate font-medium text-slate-900"
				>
					{guide.shortTitle}
				</li>
			</ol>

			<a
				class={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition hover:bg-slate-50 ${FOCUS_RING}`}
				data-sveltekit-preload-data="off"
				href="/check"
			>
				PWA Checker
			</a>
		</nav>

		<header class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
			<div class="flex items-start gap-3">
				<span
					class="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"
				>
					<GuideIcon icon={guide.icon} />
				</span>
				<div class="min-w-0 flex-1">
					<h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
						{guide.title}
					</h1>
				</div>
			</div>

			<dl class="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700 sm:text-sm">
				<div>
					<dt class="inline font-semibold text-slate-900">Covers:</dt>
					<dd class="inline">{guide.covers}</dd>
				</div>
				<div>
					<dt class="inline font-semibold text-slate-900">Last checked:</dt>
					<dd class="inline">
						<time datetime={GUIDES_LAST_VERIFIED}>{GUIDES_LAST_VERIFIED_LABEL}</time>
						(vendor documentation)
					</dd>
				</div>
			</dl>

			<div
				aria-labelledby="direct-answer-heading"
				class="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-4"
			>
				<h2
					class="text-xs font-bold uppercase tracking-wide text-sky-800"
					id="direct-answer-heading"
				>
					Quick answer
				</h2>
				<p class="mt-1.5 text-sm leading-relaxed text-slate-900 sm:text-base">
					{guide.directAnswer}
				</p>
			</div>
		</header>

		<section
			aria-labelledby="open-install-page-heading"
			class="mt-6 scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
			id="open-install-page"
		>
			<h2
				class="text-lg font-bold text-slate-900 sm:text-xl"
				id="open-install-page-heading"
			>
				Open a ready-made install page for any website
			</h2>
			<p class="mt-1 text-sm text-slate-700">
				Enter a website address to open its dedicated install page on Install PWA.
			</p>

			<form
				action={`/guides/${guide.slug}#open-install-page`}
				class="mt-4"
				method="GET"
				on:submit|preventDefault={handleSubmit}
			>
				<label
					class="block text-sm font-semibold text-slate-900"
					for="guide-site-input">Website address</label
				>
				<div class="mt-2 flex flex-col gap-3 sm:flex-row">
					<input
						aria-describedby={siteError ? 'guide-site-error guide-site-help' : 'guide-site-help'}
						aria-invalid={siteError ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={siteInputEl}
						bind:value={siteInput}
						class={`min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-base text-slate-900 placeholder-slate-500 focus-visible:border-sky-700 ${FOCUS_RING}`}
						id="guide-site-input"
						inputmode="url"
						name="site"
						placeholder="youtube.com or https://youtube.com"
						spellcheck="false"
						type="text"
					/>
					<button
						class={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-sky-700 px-6 py-2.5 text-base font-semibold text-white shadow-sm transition hover:bg-sky-800 ${FOCUS_RING}`}
						type="submit"
					>
						Open install page
					</button>
				</div>

				<p
					class="mt-2 text-xs text-slate-600"
					id="guide-site-help"
				>
					Opens <code>/from/&lt;domain&gt;</code>. Works with or without JavaScript.
				</p>

				{#if siteError}
					<div
						bind:this={siteErrorEl}
						class="mt-3 scroll-my-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="guide-site-error"
						role="alert"
					>
						{siteError}
					</div>
				{/if}
			</form>
		</section>

		<section
			aria-labelledby="steps-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="steps-heading"
			>
				Step-by-step instructions
			</h2>

			<div class="mt-5 space-y-6">
				{#each guide.stepGroups as group (group.label)}
					<div>
						<h3 class="text-base font-bold text-slate-900 sm:text-lg">{group.label}</h3>
						<ol class="mt-3 space-y-3">
							{#each group.steps as step, index}
								<li class="flex items-start gap-3">
									<span
										aria-hidden="true"
										class="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-700 text-xs font-bold text-white"
									>
										{index + 1}
									</span>
									<p class="min-w-0 text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere] sm:text-base">
										<RichText text={step} />
									</p>
								</li>
							{/each}
						</ol>
					</div>
				{/each}
			</div>
		</section>

		<section
			aria-labelledby="verify-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="verify-heading"
			>
				How to check that it worked
			</h2>
			<ul class="mt-4 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-slate-700 sm:text-base">
				{#each guide.verifyPoints as point}
					<li class="[overflow-wrap:anywhere]">
						<RichText text={point} />
					</li>
				{/each}
			</ul>
		</section>

		<section
			aria-labelledby="remove-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="remove-heading"
			>
				How to remove the app
			</h2>

			<div class="mt-4 space-y-6">
				{#each guide.removeGroups as group (group.label)}
					<div>
						<h3 class="text-base font-bold text-slate-900 sm:text-lg">{group.label}</h3>
						<ol class="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700 sm:text-base">
							{#each group.steps as step}
								<li class="[overflow-wrap:anywhere]">
									<RichText text={step} />
								</li>
							{/each}
						</ol>
					</div>
				{/each}
			</div>

			{#if guide.removeNote}
				<p class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
					{guide.removeNote}
				</p>
			{/if}
		</section>

		<section
			aria-labelledby="problems-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="problems-heading"
			>
				Common problems
			</h2>
			<dl class="mt-4 space-y-4">
				{#each guide.problems as problem (problem.title)}
					<div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
						<dt class="text-sm font-bold text-slate-900 sm:text-base">{problem.title}</dt>
						<dd class="mt-1.5 text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
							<RichText text={problem.answer} />
						</dd>
					</div>
				{/each}
			</dl>
		</section>

		<section
			aria-labelledby="sources-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="sources-heading"
			>
				Official sources
			</h2>
			<p class="mt-1 text-sm text-slate-600">
				Checked against these official sources on
				<time datetime={GUIDES_LAST_VERIFIED}>{GUIDES_LAST_VERIFIED_LABEL}</time>. Where a vendor does not publish a
				menu label, the step notes that directly.
			</p>
			<ul class="mt-4 space-y-3 text-sm">
				{#each guide.sources as source (source.url)}
					<li class="[overflow-wrap:anywhere]">
						<a
							class={`font-semibold text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
							href={source.url}
							rel="noopener noreferrer"
							target="_blank"
						>
							{source.title}
						</a>
						<span class="block text-xs text-slate-600">{source.note}</span>
					</li>
				{/each}
			</ul>
		</section>

		<section
			aria-labelledby="next-steps-heading"
			class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2
					class="text-xl font-bold text-slate-900"
					id="next-steps-heading"
				>
					Other device guides
				</h2>
				<a
					class={`inline-flex min-h-[44px] items-center text-sm font-semibold text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="/guides"
				>
					All guides
				</a>
			</div>

			<ul class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
				{#each data.relatedGuides as related (related.slug)}
					<li class="min-w-0">
						<a
							class={`flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 transition hover:border-sky-300 hover:bg-sky-50/60 ${FOCUS_RING}`}
							href={`/guides/${related.slug}`}
						>
							<GuideIcon
								className="h-4 w-4 shrink-0 text-sky-700"
								icon={related.icon}
							/>
							<span class="min-w-0">{related.cardTitle}</span>
						</a>
					</li>
				{/each}
			</ul>

			<div class="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
				<p class="text-slate-700">Want to test if a site triggers Chrome and Edge’s automatic install prompt?</p>
				<a
					class={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
					data-sveltekit-preload-data="off"
					href="/check"
				>
					Run PWA Checker
				</a>
			</div>
		</section>
	</article>
</main>
