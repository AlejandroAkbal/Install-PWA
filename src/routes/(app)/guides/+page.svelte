<script>
	import { onMount } from 'svelte'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import { buildGuidesHubStructuredData, GUIDES, matchGuideForDevice } from '$lib/data/guides.js'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	const structuredData = buildGuidesHubStructuredData()

	/** @type {{ guide: import('$lib/data/guides.js').Guide, label: string } | null} */
	let pointer = null

	onMount(() => {
		pointer = matchGuideForDevice(detectDevice(navigator))
	})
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
		{#if data.formError}
			<section
				aria-labelledby="create-install-page-heading"
				class="mb-8 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:p-6"
			>
				<h2
					class="text-lg font-bold text-slate-900 sm:text-xl"
					id="create-install-page-heading"
				>
					Create an install page for your website
				</h2>
				<form
					action="/guides#website-url"
					class="mt-3"
					method="GET"
				>
					<label
						class="sr-only"
						for="website-url">Website address</label
					>
					<div class="flex flex-col gap-2.5 sm:flex-row">
						<input
							aria-describedby="website-url-error"
							aria-invalid="true"
							autocapitalize="none"
							autocomplete="url"
							class="ds-input ds-focus flex-1 scroll-mt-4"
							id="website-url"
							inputmode="url"
							name="website-url"
							placeholder="youtube.com"
							spellcheck="false"
							type="text"
							value={data.urlInput}
						/>
						<button
							class="ds-btn-primary ds-focus shrink-0"
							type="submit"
						>
							Show install steps
						</button>
					</div>
					<div
						class="ds-alert-error mt-3 px-4 py-3 text-sm font-medium"
						id="website-url-error"
						role="alert"
					>
						{data.formError}
					</div>
				</form>
			</section>
		{/if}

		<section>
			<h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">How to install a website as an app</h1>
			<p class="mt-2.5 max-w-2xl text-base leading-relaxed text-slate-600">
				You can add a website to your phone, tablet, or computer so it opens like an app from your Home Screen or Dock.
				Choose your device and browser below for install steps, checks, and removal instructions.
			</p>

			<div
				class="mt-6 flex min-h-[148px] items-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 min-[320px]:min-h-[128px] sm:min-h-[72px] sm:px-5"
				data-guide-slug={pointer ? pointer.guide.slug : undefined}
				data-testid={pointer ? 'device-pointer' : 'device-pointer-slot'}
			>
				{#if pointer}
					<div class="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
						<p class="min-w-0 text-sm font-semibold text-slate-900">
							{pointer.label}
							<span class="font-normal text-slate-600">Start with the guide for this device.</span>
						</p>
						<a
							aria-label={`Open guide: ${pointer.guide.shortTitle}`}
							class="ds-btn-primary ds-focus shrink-0 sm:whitespace-nowrap"
							href={`/guides/${pointer.guide.slug}`}
						>
							Open guide
						</a>
					</div>
				{:else}
					<p class="text-sm text-slate-700">
						Choose your device and browser below for install steps, how to check it worked, and how to remove it.
					</p>
				{/if}
			</div>
		</section>

		<section
			aria-labelledby="all-guides-heading"
			class="mt-10"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="all-guides-heading"
			>
				Device and browser guides
			</h2>

			<ul class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each GUIDES as guide (guide.slug)}
					<li class="flex min-w-0">
						<a
							class="ds-focus group flex w-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition hover:border-slate-400 hover:bg-slate-50/60"
							href={`/guides/${guide.slug}`}
						>
							<div class="min-w-0">
								<div class="flex items-center gap-3">
									<span
										class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700"
									>
										<GuideIcon icon={guide.icon} />
									</span>
									<h3 class="min-w-0 flex-1 text-base font-bold text-slate-900">
										{guide.cardTitle}
									</h3>
								</div>
								<p class="mt-3 text-sm leading-relaxed text-slate-600">
									{guide.cardSummary}
								</p>
							</div>

							<div class="mt-4 border-t border-slate-100 pt-3">
								<p class="text-xs text-slate-500">{guide.covers}</p>
								<span
									class="mt-2 inline-flex items-center text-sm font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 group-hover:decoration-slate-900"
								>
									Read guide &rarr;
								</span>
							</div>
						</a>
					</li>
				{/each}
			</ul>
		</section>

		<section
			aria-labelledby="quick-comparison-heading"
			class="mt-12 border-t border-slate-200 pt-10"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="quick-comparison-heading"
			>
				Quick reference by device
			</h2>
			<p class="mt-1.5 text-sm text-slate-600">
				Install path for each platform. Select any guide for full steps and troubleshooting.
			</p>

			<div class="mt-4">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-slate-200 text-slate-900">
							<th class="w-[34%] py-2.5 pr-2 font-semibold sm:pr-4">Platform</th>
							<th class="w-[66%] py-2.5 font-semibold">Install path</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 text-slate-600 [overflow-wrap:anywhere]">
						{#each GUIDES as guide (guide.slug)}
							<tr>
								<td class="py-2.5 pr-2 font-medium text-slate-900 sm:pr-4">
									<a
										class="ds-link ds-focus inline-flex min-h-[40px] items-center"
										href={`/guides/${guide.slug}`}
									>
										{guide.shortTitle}
									</a>
								</td>
								<td class="py-2.5">{guide.quickAction}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section
			aria-labelledby="site-owner-tools-heading"
			class="mt-12 flex flex-col gap-4 border-t border-slate-200 pt-10 sm:flex-row sm:items-center sm:justify-between"
		>
			<div class="max-w-xl">
				<h2
					class="text-lg font-bold text-slate-900 sm:text-xl"
					id="site-owner-tools-heading"
				>
					Building or running a website?
				</h2>
				<p class="mt-1.5 text-sm leading-relaxed text-slate-600">
					Test whether your website triggers an automatic install prompt in Chrome and Edge, or embed a live install
					guide for your visitors.
				</p>
			</div>
			<div class="flex shrink-0 flex-wrap gap-3">
				<a
					class="ds-btn-primary ds-focus"
					data-sveltekit-preload-data="off"
					href="/check"
				>
					Check your site
				</a>
				<a
					class="ds-btn-secondary ds-focus"
					href="/embed"
				>
					Embed an install guide
				</a>
			</div>
		</section>
	</div>
</main>
