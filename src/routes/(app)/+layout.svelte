<script>
	import '../../app.css'

	import { onMount } from 'svelte'
	import { page } from '$app/stores'
	import { SITE_ORIGIN } from '$lib/domain.js'

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'

	onMount(() => {
		document.documentElement.dataset.hydrated = '1'
	})

	$: pageTitle = $page.data.title
		? $page.data.omitTitleSuffix
			? $page.data.title
			: `${$page.data.title} – Install PWA`
		: 'Install PWA – Easy App installation instructions'
	$: pageDescription = $page.data.description ?? 'Easily explain how to install your PWA to your end users. For free!'
	$: canonicalUrl = $page.data.canonicalUrl ?? `${SITE_ORIGIN}${$page.url.pathname}`
	$: isGuidePage = $page.route.id === '/(app)/from/[domain]' && !$page.error
	$: isGuidesRoute = Boolean($page.route.id?.startsWith('/(app)/guides'))
	$: isEmbedRoute = $page.route.id === '/(app)/embed'
</script>

<svelte:head>
	<title>{pageTitle}</title>

	<link
		href={canonicalUrl}
		rel="canonical"
	/>

	<meta
		content={pageDescription}
		name="description"
	/>

	<!-- OpenGraph -->
	<meta
		content="website"
		property="og:type"
	/>
	<meta
		content="Install PWA"
		property="og:site_name"
	/>
	<meta
		content={pageTitle}
		property="og:title"
	/>
	<meta
		content={pageDescription}
		property="og:description"
	/>
	<meta
		content={canonicalUrl}
		property="og:url"
	/>
	{#if $page.data.imageUrl}
		<meta
			property="og:image"
			content={$page.data.imageUrl}
		/>
	{/if}

	<!-- Twitter -->
	<meta
		content={pageTitle}
		name="twitter:title"
	/>
	<meta
		content={pageDescription}
		name="twitter:description"
	/>
	{#if $page.data.imageUrl}
		<meta
			content={$page.data.imageUrl}
			name="twitter:image"
		/>
	{/if}
</svelte:head>

<div class="flex min-h-screen flex-col bg-slate-100 text-slate-900">
	<!-- The guide draws its own compact logo bar, because the guide fills the first screen. -->
	{#if !isGuidePage}
		<header class="shrink-0 border-b border-slate-200 bg-white">
			<nav
				aria-label="Global"
				class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 min-[380px]:px-5 sm:px-6 lg:px-8"
			>
				<a
					class={`inline-flex min-h-[44px] items-center rounded-lg ${FOCUS_RING}`}
					href="/"
				>
					<span class="sr-only">Install PWA</span>
					<img
						alt=""
						class="h-[28px] w-auto sm:h-[32px]"
						height="193"
						src="/favicon.svg"
						width="512"
					/>
				</a>

				<div class="flex flex-wrap items-center gap-1 sm:gap-2">
					<a
						aria-current={isGuidesRoute ? 'page' : undefined}
						class={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition ${FOCUS_RING} ${
							isGuidesRoute ? 'bg-sky-50 text-sky-700' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
						}`}
						href="/guides"
					>
						Guides
					</a>
					<a
						aria-current={isEmbedRoute ? 'page' : undefined}
						class={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition ${FOCUS_RING} ${
							isEmbedRoute ? 'bg-sky-50 text-sky-700' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
						}`}
						href="/embed"
					>
						Embed
					</a>
				</div>
			</nav>
		</header>
	{/if}

	<div class="flex-1">
		<slot />
	</div>

	<footer class="shrink-0 border-t border-slate-200 bg-white">
		{#if isGuidePage}
			<div class="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-5 gap-y-1 px-5 py-3.5 sm:px-6">
				<div class="flex h-5 items-center space-x-4">
					<a
						class={`rounded text-slate-600 transition hover:text-slate-900 ${FOCUS_RING}`}
						href="https://redirect.akbal.dev/twitter"
						rel="noopener"
						target="_blank"
					>
						<span class="sr-only">Twitter</span>
						<svg
							aria-hidden="true"
							class="h-4 w-4"
							fill="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								d="M8.29 20.251c7.547 0 11.675-6.253 11.675-11.675 0-.178 0-.355-.012-.53A8.348 8.348 0 0022 5.92a8.19 8.19 0 01-2.357.646 4.118 4.118 0 001.804-2.27 8.224 8.224 0 01-2.605.996 4.107 4.107 0 00-6.993 3.743 11.65 11.65 0 01-8.457-4.287 4.106 4.106 0 001.27 5.477A4.072 4.072 0 012.8 9.713v.052a4.105 4.105 0 003.292 4.022 4.095 4.095 0 01-1.853.07 4.108 4.108 0 003.834 2.85A8.233 8.233 0 012 18.407a11.616 11.616 0 006.29 1.84"
							/>
						</svg>
					</a>

					<a
						class={`rounded text-slate-600 transition hover:text-slate-900 ${FOCUS_RING}`}
						href="https://github.com/AlejandroAkbal/Install-PWA"
						rel="noopener"
						target="_blank"
					>
						<span class="sr-only">GitHub</span>
						<svg
							aria-hidden="true"
							class="h-4 w-4"
							fill="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								clip-rule="evenodd"
								d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
								fill-rule="evenodd"
							/>
						</svg>
					</a>
				</div>

				<p class="text-center text-xs leading-5 text-slate-600">
					Made with <span
						aria-hidden="true"
						class="text-rose-600">&#9829;</span
					>
					by
					<a
						class={`font-medium text-slate-700 underline decoration-slate-400 underline-offset-2 hover:text-slate-900 ${FOCUS_RING}`}
						href="https://akbal.dev"
						rel="noopener"
						target="_blank"
					>
						Alejandro Akbal</a
					>.
				</p>
			</div>
		{:else}
			<div class="mx-auto max-w-6xl px-4 py-10 [overflow-wrap:anywhere] min-[380px]:px-5 sm:px-6 lg:px-8">
				<nav
					aria-label="Footer"
					class="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-center text-sm"
				>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 font-medium text-slate-700 transition hover:text-sky-700 ${FOCUS_RING}`}
						href="/guides"
					>
						Device guides
					</a>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 font-medium text-slate-700 transition hover:text-sky-700 ${FOCUS_RING}`}
						href="/embed"
					>
						Embed &amp; Badge Builder
					</a>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 font-medium text-slate-700 transition hover:text-sky-700 ${FOCUS_RING}`}
						href="/embed#qr-section-heading"
					>
						QR Code
					</a>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 font-medium text-slate-700 transition hover:text-sky-700 ${FOCUS_RING}`}
						data-sveltekit-preload-data="off"
						href="/check"
					>
						Install Prompt Checker
					</a>
				</nav>

				<div class="mt-6 flex items-center justify-center space-x-6">
					<a
						class={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
						href="https://redirect.akbal.dev/twitter"
						rel="noopener"
						target="_blank"
					>
						<span class="sr-only">Twitter</span>
						<svg
							aria-hidden="true"
							class="h-5 w-5"
							fill="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								d="M8.29 20.251c7.547 0 11.675-6.253 11.675-11.675 0-.178 0-.355-.012-.53A8.348 8.348 0 0022 5.92a8.19 8.19 0 01-2.357.646 4.118 4.118 0 001.804-2.27 8.224 8.224 0 01-2.605.996 4.107 4.107 0 00-6.993 3.743 11.65 11.65 0 01-8.457-4.287 4.106 4.106 0 001.27 5.477A4.072 4.072 0 012.8 9.713v.052a4.105 4.105 0 003.292 4.022 4.095 4.095 0 01-1.853.07 4.108 4.108 0 003.834 2.85A8.233 8.233 0 012 18.407a11.616 11.616 0 006.29 1.84"
							/>
						</svg>
					</a>

					<a
						class={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
						href="https://github.com/AlejandroAkbal/Install-PWA"
						rel="noopener"
						target="_blank"
					>
						<span class="sr-only">GitHub</span>
						<svg
							aria-hidden="true"
							class="h-5 w-5"
							fill="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								clip-rule="evenodd"
								d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
								fill-rule="evenodd"
							/>
						</svg>
					</a>
				</div>

				<p class="mt-4 text-center text-xs leading-5 text-slate-600">
					Made with <span
						aria-hidden="true"
						class="text-rose-600">&#9829;</span
					>
					by
					<a
						class={`font-medium text-slate-700 underline decoration-slate-400 underline-offset-2 hover:text-slate-900 ${FOCUS_RING}`}
						href="https://akbal.dev"
						rel="noopener"
						target="_blank"
					>
						Alejandro Akbal</a
					>.
				</p>
			</div>
		{/if}
	</footer>
</div>
