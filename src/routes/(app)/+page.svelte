<script>
	import { goto } from '$app/navigation'
	import GuideIcon from '$lib/components/GuideIcon.svelte'
	import { GUIDES, POPULAR_GUIDE_DOMAINS } from '$lib/data/guides.js'
	import { buildHomeStructuredData, domainFromUrlInput } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	let urlInput = ''
	let formError = ''
	/** @type {HTMLInputElement | null} */
	let urlInputEl = null
	/** @type {HTMLElement | null} */
	let formErrorEl = null

	const jsonLd = buildHomeStructuredData()

	/**
	 * Form submit event
	 */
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

<main class="via-base-0 bg-gradient-to-b from-base-100">
	<div class="pt-2 sm:pt-16 lg:overflow-hidden lg:pb-14 lg:pt-8">
		<div class="mx-auto max-w-7xl lg:px-8">
			<div class="lg:grid lg:grid-cols-2 lg:gap-8">
				<div
					class="mx-auto w-full max-w-md px-6 sm:max-w-2xl sm:text-center lg:flex lg:items-center lg:px-0 lg:text-left"
				>
					<div class="w-full lg:py-24">
						<!-- Heading -->
						<h1
							class="mt-4 text-4xl font-bold tracking-tight text-base-content sm:mt-5 sm:text-6xl lg:mt-6 xl:text-6xl"
						>
							<span class="block">Teach how to</span>
							<span class="block bg-gradient-to-r from-primary to-secondary bg-clip-text pb-3 text-transparent sm:pb-5">
								install your PWA
							</span>
						</h1>

						<!-- Body -->
						<p class="text-base text-base-content sm:text-xl lg:text-lg xl:text-xl">
							Installing a PWA is not straightforward on all platforms. We help your users install your PWA regardless
							of their device. For free.
						</p>

						<!-- Action -->
						<div class="mt-10 sm:mt-12">
							<form
								action="/guides#website-url"
								class="sm:mx-auto sm:max-w-xl lg:mx-0"
								method="GET"
								on:submit|preventDefault={onSubmit}
							>
								<div class="sm:flex">
									<div class="min-w-0 flex-1">
										<label
											class="sr-only"
											for="website-url">Website URL</label
										>
										<input
											class="block w-full rounded-md border-0 px-4 py-3 text-base text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-primary-content"
											id="website-url"
											name="website-url"
											placeholder="Enter your website URL"
											required
											autocapitalize="none"
											autocomplete="url"
											bind:this={urlInputEl}
											bind:value={urlInput}
											inputmode="url"
											spellcheck="false"
											type="text"
											aria-invalid={formError ? 'true' : undefined}
											aria-describedby={formError ? 'website-url-error' : undefined}
										/>
									</div>
									<div class="mt-3 sm:ml-3 sm:mt-0">
										<button
											class="block w-full rounded-md bg-gradient-to-r from-primary to-secondary px-4 py-3 font-medium text-primary-content shadow hover:brightness-75 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-primary-content"
											type="submit"
										>
											Create install page
										</button>
									</div>
								</div>

								{#if formError}
									<div
										bind:this={formErrorEl}
										class="mt-3 scroll-my-4 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-left text-sm font-medium text-rose-900"
										id="website-url-error"
										role="alert"
									>
										{formError}
									</div>
								{/if}

								<div class="mt-8 space-y-4 text-center sm:text-left">
									<div>
										<span class="text-sm"> Or </span>

										<a
											class="link link-neutral block text-sm sm:inline"
											href="/from/paste.photos"
										>
											View example
										</a>
									</div>

									<nav
										aria-label="Tools"
										class="flex flex-wrap items-center justify-center gap-2.5 pt-2 sm:justify-start"
									>
										<a
											class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
											href="/guides"
										>
											Device Install Guides
										</a>
										<a
											class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
											href="/check"
										>
											PWA Install Prompt Checker
										</a>
										<a
											class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
											href="/embed"
										>
											Embed &amp; Badge Builder
										</a>
									</nav>
								</div>
							</form>
						</div>
					</div>
				</div>
				<div class="mt-12 lg:relative lg:m-0">
					<div class="mx-auto max-w-md px-6 sm:max-w-2xl lg:max-w-none lg:px-0">
						<img
							width="738"
							height="729"
							alt="App installation illustration"
							class="w-full lg:absolute lg:inset-y-0 lg:left-0 lg:h-full lg:w-auto lg:max-w-none"
							src="/media/img/undraw_app_installation.svg"
						/>
					</div>
				</div>
			</div>
		</div>
	</div>

	<div class="mx-auto max-w-7xl space-y-14 px-6 pb-16 pt-12 sm:pb-24 lg:px-8 lg:pb-32">
		<section aria-labelledby="how-it-works-heading">
			<h2
				class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
				id="how-it-works-heading"
			>
				How it works
			</h2>
			<ol class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
				<li class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-900">1. Enter your website</p>
					<p class="mt-2 text-sm leading-relaxed text-gray-700">
						Type any website address above to create a ready-to-share install page in seconds.
					</p>
				</li>
				<li class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-900">2. Show each visitor their device steps</p>
					<p class="mt-2 text-sm leading-relaxed text-gray-700">
						The page detects iPhone, iPad, Android, Windows, and Mac and shows step-by-step instructions for their
						browser.
					</p>
				</li>
				<li class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
					<p class="text-sm font-semibold text-sky-900">3. Share the link or put it in your site</p>
					<p class="mt-2 text-sm leading-relaxed text-gray-700">
						Send users straight to the link, or add an interactive install guide, badge, or QR code to your own site.
					</p>
				</li>
			</ol>
		</section>

		<section
			aria-labelledby="what-is-pwa-heading"
			class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8"
		>
			<h2
				class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
				id="what-is-pwa-heading"
			>
				What is a PWA?
			</h2>
			<p class="mt-3 max-w-3xl text-base leading-relaxed text-gray-700">
				A Progressive Web App (PWA) is a website you can install on your phone or computer directly from your browser
				without an app store. It adds an icon to your home screen or desktop, opens in its own window, and stays up to
				date automatically.
			</p>
		</section>

		<section aria-labelledby="popular-guides-heading">
			<h2
				class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
				id="popular-guides-heading"
			>
				Popular install guides
			</h2>
			<ul class="mt-5 flex flex-wrap gap-2.5">
				{#each POPULAR_GUIDE_DOMAINS as domain (domain)}
					<li>
						<a
							class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:border-sky-300 hover:bg-sky-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={`/from/${domain}`}
						>
							{domain}
						</a>
					</li>
				{/each}
			</ul>
		</section>

		<section aria-labelledby="device-guides-heading">
			<h2
				class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl"
				id="device-guides-heading"
			>
				Device install guides
			</h2>
			<ul class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each GUIDES as guide (guide.slug)}
					<li class="flex min-w-0">
						<a
							class="group flex min-h-[44px] w-full min-w-0 items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3.5 shadow-sm transition hover:border-sky-300 hover:bg-sky-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={`/guides/${guide.slug}`}
						>
							<span class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-900">
								<GuideIcon
									className="h-4 w-4"
									icon={guide.icon}
								/>
							</span>
							<span class="min-w-0">
								<span class="block text-sm font-semibold text-gray-900 group-hover:text-sky-900">
									{guide.cardTitle}
								</span>
								<span class="block text-xs text-gray-600">{guide.covers}</span>
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	</div>
</main>
