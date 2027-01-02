<script>
	import { goto } from '$app/navigation'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import InAppVisualSteps from '$lib/components/InAppVisualSteps.svelte'
	import RichText from '$lib/components/RichText.svelte'
	import { buildGuideStructuredData } from '$lib/data/guides.js'
	import { domainFromUrlInput } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	/** @type {import('./$types').PageData} */
	export let data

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
			siteError = 'Enter a valid public website address, such as youtube.com.'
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

<main class="bg-white pb-16 pt-6 [overflow-wrap:anywhere] sm:pt-8">
	<article class="mx-auto max-w-3xl px-5 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 text-sm text-slate-600"
		>
			<ol class="flex min-w-0 items-center gap-2">
				<li class="shrink-0">
					<a
						class="ds-link ds-focus inline-flex min-h-[40px] items-center"
						href="/guides">Guides</a
					>
				</li>
				<li
					aria-hidden="true"
					class="shrink-0 text-slate-500"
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
		</nav>

		<header>
			<div class="flex items-start gap-3.5">
				<span
					class="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"
				>
					<GuideIcon icon={guide.icon} />
				</span>
				<div class="min-w-0 flex-1">
					<h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
						{guide.title}
					</h1>
					<p class="mt-2 text-sm text-slate-600">
						Covers: <span class="font-medium text-slate-800">{guide.covers}</span>
					</p>
				</div>
			</div>

			<div
				aria-labelledby="direct-answer-heading"
				class="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5"
			>
				<h2
					class="text-xs font-bold uppercase tracking-wide text-slate-600"
					id="direct-answer-heading"
				>
					Quick answer
				</h2>
				<ol class="mt-2.5 space-y-2 text-sm leading-snug text-slate-800 sm:text-[15px]">
					{#each guide.quickSteps as item, idx}
						<li class="flex items-start gap-2.5">
							<span
								aria-hidden="true"
								class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
							>
								{idx + 1}
							</span>
							<span class="min-w-0 [overflow-wrap:anywhere]">
								<RichText text={item} />
							</span>
						</li>
					{/each}
				</ol>
			</div>
		</header>

		{#if guide.slug === 'in-app-browsers'}
			<InAppVisualSteps />
		{/if}

		<section
			aria-labelledby="open-install-page-heading"
			class="mt-10 scroll-mt-4 border-t border-slate-200 pt-8"
			id="open-install-page"
		>
			<h2
				class="text-lg font-bold text-slate-900 sm:text-xl"
				id="open-install-page-heading"
			>
				Open a ready-made install page for any website
			</h2>
			<p class="mt-1 text-sm text-slate-600">
				Enter a website address to open its dedicated install page on Install PWA.
			</p>

			<form
				action={`/guides/${guide.slug}#open-install-page`}
				class="mt-4"
				method="GET"
				on:submit|preventDefault={handleSubmit}
			>
				<label
					class="sr-only"
					for="guide-site-input">Website address</label
				>
				<div class="flex flex-col gap-2.5 sm:flex-row">
					<input
						aria-describedby={siteError ? 'guide-site-error' : undefined}
						aria-invalid={siteError ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={siteInputEl}
						bind:value={siteInput}
						class="ds-input ds-focus flex-1"
						id="guide-site-input"
						inputmode="url"
						name="site"
						placeholder="youtube.com"
						spellcheck="false"
						type="text"
					/>
					<button
						class="ds-btn-primary ds-focus shrink-0"
						type="submit"
					>
						Open install page
					</button>
				</div>

				{#if siteError}
					<div
						bind:this={siteErrorEl}
						class="ds-alert-error mt-3 scroll-my-4 px-4 py-3 text-sm font-medium"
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
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="steps-heading"
			>
				Step-by-step instructions
			</h2>

			<div class="mt-5 space-y-8">
				{#each guide.stepGroups as group (group.label)}
					<div>
						<h3 class="text-base font-bold text-slate-900 sm:text-lg">{group.label}</h3>
						<ol class="mt-3.5 space-y-3">
							{#each group.steps as step, index}
								<li class="flex items-start gap-3">
									<span
										aria-hidden="true"
										class="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-slate-800"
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
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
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
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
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
				<p class="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
					{guide.removeNote}
				</p>
			{/if}
		</section>

		<section
			aria-labelledby="problems-heading"
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="problems-heading"
			>
				Common problems
			</h2>
			<div class="mt-4 divide-y divide-slate-200 border-y border-slate-200">
				{#each guide.problems as problem (problem.title)}
					<details class="problem-item group py-3.5">
						<summary
							class="ds-focus flex min-h-[36px] cursor-pointer list-none items-center justify-between gap-4 rounded-md text-sm font-semibold text-slate-900 sm:text-base"
						>
							<span class="min-w-0 [overflow-wrap:anywhere]">{problem.title}</span>
							<svg
								aria-hidden="true"
								class="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-open:rotate-180"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								viewBox="0 0 24 24"
							>
								<path
									d="M6 9l6 6 6-6"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</svg>
						</summary>
						<p class="mt-2.5 pr-6 text-sm leading-relaxed text-slate-600 [overflow-wrap:anywhere]">
							<RichText text={problem.answer} />
						</p>
					</details>
				{/each}
			</div>
		</section>

		<section
			aria-labelledby="sources-heading"
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="sources-heading"
			>
				Official sources
			</h2>
			<ul class="mt-4 space-y-3 text-sm">
				{#each guide.sources as source (source.url)}
					<li class="[overflow-wrap:anywhere]">
						<a
							class="ds-link ds-focus font-semibold"
							href={source.url}
							rel="noopener noreferrer"
							target="_blank"
						>
							{source.title}
						</a>
						<span class="mt-0.5 block text-xs text-slate-500">{source.note}</span>
					</li>
				{/each}
			</ul>
		</section>

		<section
			aria-labelledby="next-steps-heading"
			class="mt-10 border-t border-slate-200 pt-8"
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2
					class="text-xl font-bold tracking-tight text-slate-900"
					id="next-steps-heading"
				>
					Other device guides
				</h2>
				<a
					class="ds-link ds-focus inline-flex min-h-[40px] items-center text-sm font-semibold"
					href="/guides"
				>
					All guides
				</a>
			</div>

			<ul class="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
				{#each data.relatedGuides as related (related.slug)}
					<li class="min-w-0">
						<a
							class="ds-focus group flex min-h-[44px] min-w-0 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 transition hover:border-slate-400 hover:bg-slate-50"
							href={`/guides/${related.slug}`}
						>
							<GuideIcon
								className="h-4 w-4 shrink-0 text-slate-600"
								icon={related.icon}
							/>
							<span class="min-w-0">{related.cardTitle}</span>
						</a>
					</li>
				{/each}
			</ul>

			<div class="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-sm">
				<p class="text-slate-600">Want to test if a site triggers Chrome and Edge’s automatic install prompt?</p>
				<a
					class="ds-btn-primary ds-focus"
					data-sveltekit-preload-data="off"
					href="/check"
				>
					Run PWA Checker
				</a>
			</div>
		</section>
	</article>
</main>

<style>
	.problem-item summary::-webkit-details-marker {
		display: none;
	}
</style>
