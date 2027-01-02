<script>
	import '../../app.css'

	import { onMount } from 'svelte'
	import { page } from '$app/stores'
	import { SITE_ORIGIN } from '$lib/domain.js'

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
	$: isGuidesRoute = Boolean($page.route.id?.startsWith('/(app)/guides')) && !$page.error
	$: isCheckRoute = $page.route.id === '/(app)/check' && !$page.error
	$: isEmbedRoute = $page.route.id === '/(app)/embed' && !$page.error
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

<div class="site-shell flex min-h-screen flex-col">
	<!-- The guide draws its own compact logo bar with nav, because the guide fills the first screen. -->
	{#if !isGuidePage}
		<header class="site-header shrink-0">
			<nav
				aria-label="Global"
				class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 py-3 sm:px-6 lg:px-8"
			>
				<a
					class="ds-focus inline-flex min-h-[44px] shrink-0 items-center rounded-lg"
					href="/"
				>
					<span class="sr-only">Install PWA</span>
					<img
						alt=""
						class="h-[26px] w-auto sm:h-[28px]"
						height="193"
						src="/favicon.svg"
						width="512"
					/>
				</a>

				<div class="flex flex-wrap items-center gap-1 sm:gap-1.5">
					<a
						aria-current={isGuidesRoute ? 'page' : undefined}
						class="site-nav-link ds-focus inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-sm font-medium transition sm:px-3.5"
						class:is-active={isGuidesRoute}
						href="/guides"
					>
						Guides
					</a>
					<a
						aria-current={isCheckRoute ? 'page' : undefined}
						class="site-nav-link ds-focus inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-sm font-medium transition sm:px-3.5"
						class:is-active={isCheckRoute}
						data-sveltekit-preload-data="off"
						href="/check"
					>
						Check
					</a>
					<a
						aria-current={isEmbedRoute ? 'page' : undefined}
						class="site-nav-link ds-focus inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-sm font-medium transition sm:px-3.5"
						class:is-active={isEmbedRoute}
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

	<footer class="site-footer shrink-0">
		<div class="mx-auto max-w-5xl px-5 py-6 [overflow-wrap:anywhere] sm:px-6 lg:px-8">
			<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<nav
					aria-label="Footer"
					class="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm"
				>
					<a
						class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
						href="/"
					>
						Create a guide
					</a>
					<a
						class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
						href="/guides"
					>
						Device guides
					</a>
					<a
						class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
						href="/embed"
					>
						Embed &amp; Badge
					</a>
					<a
						class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
						href="/embed#qr-section-heading"
					>
						QR code
					</a>
					<a
						class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
						data-sveltekit-preload-data="off"
						href="/check"
					>
						Install Prompt Checker
					</a>
				</nav>

				<div
					class="footer-meta flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-3 text-xs sm:border-0 sm:pt-0"
				>
					<p>
						Made with <span aria-hidden="true">♥</span> by
						<a
							class="footer-author ds-focus font-medium underline underline-offset-2 transition"
							href="https://akbal.dev"
							rel="noopener"
							target="_blank"
						>
							Alejandro Akbal</a
						>
					</p>

					<span
						aria-hidden="true"
						class="text-slate-600"
					>
						·
					</span>

					<div class="flex items-center gap-3">
						<a
							class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
							href="https://github.com/AlejandroAkbal/Install-PWA"
							rel="noopener"
							target="_blank"
						>
							GitHub
						</a>
						<a
							class="footer-link ds-focus inline-flex min-h-[32px] items-center rounded-md font-medium transition"
							href="https://redirect.akbal.dev/twitter"
							rel="noopener"
							target="_blank"
						>
							Twitter
						</a>
					</div>
				</div>
			</div>
		</div>
	</footer>
</div>

<style>
	.site-shell {
		background-color: var(--bg-page);
		color: var(--ink);
	}

	.site-header {
		background-color: var(--bg-page);
		border-bottom: 1px solid var(--border);
	}

	.site-nav-link {
		color: var(--ink-muted);
	}

	.site-nav-link:hover {
		color: var(--ink);
		background-color: var(--bg-muted);
	}

	.site-nav-link.is-active {
		color: var(--ink);
		background-color: var(--bg-muted);
		font-weight: 600;
	}

	.site-footer {
		background-color: var(--footer-bg);
		color: var(--footer-ink);
	}

	.footer-link {
		color: var(--footer-ink);
		text-decoration: underline;
		text-decoration-color: rgba(203, 213, 225, 0.35);
		text-underline-offset: 3px;
	}

	.footer-link:hover {
		color: var(--footer-ink-strong);
		text-decoration-color: var(--footer-ink-strong);
	}

	.footer-author {
		color: var(--footer-ink-strong);
		text-decoration-color: rgba(248, 250, 252, 0.35);
	}

	.footer-author:hover {
		text-decoration-color: var(--footer-ink-strong);
	}
</style>
