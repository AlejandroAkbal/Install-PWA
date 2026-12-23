<script>
	import { onMount } from 'svelte'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import {
		buildGuidesHubStructuredData,
		GUIDES,
		GUIDES_LAST_VERIFIED,
		GUIDES_LAST_VERIFIED_LABEL,
		matchGuideForDevice
	} from '$lib/data/guides.js'
	import { detectDevice } from '$lib/device.js'

	/** @type {import('./$types').PageData} */
	export let data

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2'

	const structuredData = buildGuidesHubStructuredData()

	/** @type {{ guide: import('$lib/data/guides.js').Guide, label: string } | null} */
	let pointer = null

	onMount(() => {
		const device = detectDevice({
			userAgent: navigator.userAgent,
			maxTouchPoints: navigator.maxTouchPoints,
			platform: navigator.platform
		})
		pointer = matchGuideForDevice(device)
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

<main class="via-base-0 bg-gradient-to-b from-base-100 pb-16 pt-2 [overflow-wrap:anywhere] sm:pt-6">
	<div class="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-700"
		>
			<ol class="flex flex-wrap items-center gap-2">
				<li>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-900 underline decoration-sky-900/40 hover:decoration-sky-900 ${FOCUS_RING}`}
						href="/">Home</a
					>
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
					Guides
				</li>
			</ol>

			<div class="flex flex-wrap items-center gap-2">
				<a
					class={`inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 ${FOCUS_RING}`}
					href="/check"
				>
					PWA Checker
				</a>
				<a
					class={`inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 ${FOCUS_RING}`}
					href="/embed"
				>
					Embed &amp; Badge
				</a>
			</div>
		</nav>

		{#if data.formError}
			<section
				aria-labelledby="create-install-page-heading"
				class="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
			>
				<h2
					class="text-lg font-bold text-gray-900 sm:text-xl"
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
						for="website-url">Website URL</label
					>
					<div class="flex flex-col gap-3 sm:flex-row">
						<input
							aria-describedby="website-url-error"
							aria-invalid="true"
							autocapitalize="none"
							autocomplete="url"
							class={`min-h-[44px] min-w-0 flex-1 scroll-mt-4 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-base text-gray-900 placeholder-gray-500 focus-visible:border-sky-900 ${FOCUS_RING}`}
							id="website-url"
							inputmode="url"
							name="website-url"
							placeholder="Enter your website URL"
							required
							spellcheck="false"
							type="text"
							value={data.urlInput}
						/>
						<button
							class={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-primary to-secondary px-6 py-2.5 text-base font-semibold text-primary-content shadow-sm hover:brightness-95 ${FOCUS_RING}`}
							type="submit"
						>
							Create install page
						</button>
					</div>
					<div
						class="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="website-url-error"
						role="alert"
					>
						{data.formError}
					</div>
				</form>
			</section>
		{/if}

		<section class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
			<h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-4xl">How to install a website as an app</h1>
			<p class="mt-2 max-w-2xl text-base leading-relaxed text-gray-700">
				You can add a website to your phone, tablet, or computer so it opens like an app from your Home Screen or Dock.
				Choose your device and browser below for install steps, checks, and removal instructions.
			</p>

			<div
				class="mt-5 flex min-h-[144px] items-center rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 sm:min-h-[72px]"
				data-guide-slug={pointer ? pointer.guide.slug : undefined}
				data-testid={pointer ? 'device-pointer' : 'device-pointer-slot'}
			>
				{#if pointer}
					<div class="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
						<p class="min-w-0 text-sm font-semibold text-sky-950">
							{pointer.label}
							<span class="font-normal text-sky-900">Start with the guide for this device.</span>
						</p>
						<a
							aria-label={`Open guide: ${pointer.guide.shortTitle}`}
							class={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-sky-900 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-sky-950 sm:whitespace-nowrap ${FOCUS_RING}`}
							href={`/guides/${pointer.guide.slug}`}
						>
							Open guide
						</a>
					</div>
				{:else}
					<p class="text-sm text-sky-950">
						Choose your device and browser below for install steps, how to check it worked, and how to remove it.
					</p>
				{/if}
			</div>

			<p class="mt-4 text-xs text-gray-600">
				Checked against official vendor documentation on
				<time datetime={GUIDES_LAST_VERIFIED}>{GUIDES_LAST_VERIFIED_LABEL}</time>. Where a vendor does not publish a
				menu label, the guide notes that.
			</p>
		</section>

		<section
			aria-labelledby="all-guides-heading"
			class="mt-6"
		>
			<h2
				class="text-xl font-bold text-gray-900 sm:text-2xl"
				id="all-guides-heading"
			>
				Device and browser guides
			</h2>

			<ul class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{#each GUIDES as guide (guide.slug)}
					<li class="flex min-w-0">
						<a
							class={`group flex w-full min-w-0 flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-sky-300 hover:shadow ${FOCUS_RING}`}
							href={`/guides/${guide.slug}`}
						>
							<div class="min-w-0">
								<div class="flex items-center gap-3">
									<span
										class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-900"
									>
										<GuideIcon icon={guide.icon} />
									</span>
									<h3 class="min-w-0 flex-1 text-base font-bold text-gray-900 group-hover:text-sky-900">
										{guide.cardTitle}
									</h3>
								</div>
								<p class="mt-3 text-sm leading-relaxed text-gray-700">
									{guide.cardSummary}
								</p>
							</div>

							<div class="mt-4 border-t border-gray-100 pt-3">
								<p class="text-xs text-gray-600">{guide.covers}</p>
								<span class="mt-2 inline-flex items-center text-sm font-semibold text-sky-900">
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
			class="mt-8 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-gray-900 sm:text-2xl"
				id="quick-comparison-heading"
			>
				Quick reference by device
			</h2>
			<p class="mt-2 text-sm text-gray-700">
				Install path for each platform. Select any guide for full steps, source notes, and troubleshooting.
			</p>

			<div class="mt-4">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-gray-200 text-gray-900">
							<th class="w-[34%] py-2.5 pr-2 font-semibold sm:pr-4">Platform</th>
							<th class="w-[66%] py-2.5 font-semibold">Install path</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-gray-200 text-gray-700 [overflow-wrap:anywhere]">
						{#each GUIDES as guide (guide.slug)}
							<tr>
								<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">
									<a
										class={`inline-flex min-h-[44px] items-center text-sky-900 underline decoration-sky-900/40 hover:decoration-sky-900 ${FOCUS_RING}`}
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
			class="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-lg font-bold text-gray-900 sm:text-xl"
				id="site-owner-tools-heading"
			>
				Building or running a website?
			</h2>
			<p class="mt-1.5 text-sm leading-relaxed text-gray-700">
				Test whether your website triggers an automatic install prompt in Chrome and Edge, or create a shareable install
				page for your visitors.
			</p>
			<div class="mt-4 flex flex-wrap gap-3">
				<a
					class={`inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 ${FOCUS_RING}`}
					href="/check"
				>
					Check your site on /check
				</a>
				<a
					class={`inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 ${FOCUS_RING}`}
					href="/embed"
				>
					Embed an install guide
				</a>
			</div>
		</section>
	</div>
</main>
