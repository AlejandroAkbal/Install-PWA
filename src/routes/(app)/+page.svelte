<script>
	import { goto } from '$app/navigation'
	import { domainFromUrlInput, SITE_ORIGIN } from '$lib/domain.js'
	import { revealFormError } from '$lib/form-error.js'

	/** @type {import('./$types').PageData} */
	export let data

	let urlInput = data.urlInput ?? ''
	let formError = data.formError ?? ''
	/** @type {HTMLInputElement | null} */
	let urlInputEl = null
	/** @type {HTMLElement | null} */
	let formErrorEl = null

	let lastData = data
	$: if (data !== lastData) {
		lastData = data
		urlInput = data.urlInput ?? ''
		formError = data.formError ?? ''
	}

	const jsonLd = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebApplication',
		name: 'Install PWA',
		url: `${SITE_ORIGIN}/`,
		applicationCategory: 'UtilitiesApplication',
		operatingSystem: 'Android, iOS, Windows, macOS',
		description: 'Learn how to install any website as an app on Android, iPhone, iPad, Windows, and Mac.'
	})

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
	{#if data.noindex}
		<meta
			content="noindex"
			name="robots"
		/>
	{:else}
		{@html `<script type="application/ld+json">${jsonLd}</script>`}
	{/if}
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
								action="/"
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
									<p
										bind:this={formErrorEl}
										class="mt-2 scroll-my-4 text-left text-sm text-error"
										id="website-url-error"
										role="alert"
									>
										{formError}
									</p>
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

	<!--	TODO: Steps -->
</main>
