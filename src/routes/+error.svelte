<script>
	import '../app.css'
	import { page } from '$app/stores'

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2'

	$: status = $page.status || 500
	$: isServerError = status >= 500
	$: isEmbed = $page.route.id === '/(app)/from/[domain]/embed' || /^\/from\/[^/]+\/embed\/?$/i.test($page.url.pathname)
	$: rawMessage = !isServerError && $page.error?.message ? $page.error.message.trim() : ''
	$: heading = isServerError
		? 'Something went wrong'
		: rawMessage && rawMessage !== 'Not Found'
			? rawMessage
			: status === 404
				? 'Page not found'
				: status === 400
					? 'Invalid request'
					: 'Unable to load this page'
	$: detail = isServerError
		? 'An unexpected error occurred. Please try again in a moment.'
		: status === 400
			? 'Check the website address and try a valid public domain, such as youtube.com.'
			: status === 404
				? 'The page you requested could not be found.'
				: 'Please check the address and try again.'
</script>

<svelte:head>
	<title>{status} {heading} – Install PWA</title>
	<meta
		content="noindex"
		name="robots"
	/>
</svelte:head>

{#if isEmbed}
	<main class="error-embed-shell flex items-center justify-center bg-slate-100 p-2 sm:p-4">
		<section
			class="w-full max-w-md rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm [overflow-wrap:anywhere] sm:p-5"
		>
			<div class="flex items-center gap-2">
				<span
					class="inline-flex shrink-0 rounded-full bg-rose-700 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white"
				>
					Error {status}
				</span>
				<h1 class="min-w-0 truncate text-sm font-bold text-slate-900 sm:text-base">{heading}</h1>
			</div>
			<p class="mt-1.5 text-xs leading-snug text-slate-700 sm:text-sm">{detail}</p>
			<div class="mt-2.5 flex flex-wrap gap-2">
				<a
					class={`inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 ${FOCUS_RING}`}
					href="/"
					rel="noopener"
					target="_blank">Homepage</a
				>
				<a
					class={`inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 ${FOCUS_RING}`}
					href="/guides"
					rel="noopener"
					target="_blank">Device guides</a
				>
			</div>
		</section>
	</main>
{:else}
	<div class="error-page-shell flex flex-col bg-slate-100 text-slate-900">
		<header class="shrink-0 border-b border-slate-200 bg-white">
			<nav
				aria-label="Global"
				class="mx-auto flex max-w-6xl flex-wrap items-center justify-between px-5 py-3 sm:px-6 lg:px-8"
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
			</nav>
		</header>

		<main class="flex-1 bg-slate-100 px-5 py-8 [overflow-wrap:anywhere] sm:px-6 sm:py-16">
			<section class="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
				<span
					class="inline-flex rounded-full bg-rose-700 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white"
				>
					Error {status}
				</span>
				<h1 class="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{heading}</h1>
				<p class="mt-2 text-base leading-relaxed text-slate-700">{detail}</p>

				<div class="mt-6 flex flex-wrap gap-3">
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 ${FOCUS_RING}`}
						href="/"
					>
						Go to homepage
					</a>
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${FOCUS_RING}`}
						href="/guides"
					>
						Device install guides
					</a>
				</div>
			</section>
		</main>

		<footer class="shrink-0 border-t border-slate-200 bg-white">
			<div class="mx-auto max-w-6xl px-5 py-8 text-center text-xs leading-5 text-slate-600 sm:px-6">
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
				>
			</div>
		</footer>
	</div>
{/if}

<style>
	.error-embed-shell,
	.error-page-shell {
		min-height: 100vh;
		min-height: 100dvh;
	}
</style>
