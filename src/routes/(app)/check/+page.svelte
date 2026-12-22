<script>
	import { SITE_ORIGIN } from '$lib/domain.js'

	/** @type {import('./$types').PageData} */
	export let data

	const SAMPLE_DOMAINS = ['youtube.com', 'open.spotify.com', 'squoosh.app', 'example.com']

	const structuredData = JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'WebApplication',
			name: 'Install PWA Installability Checker',
			url: `${SITE_ORIGIN}/check`,
			applicationCategory: 'DeveloperApplication',
			operatingSystem: 'Any',
			description:
				'Check if any website meets Chrome and Edge web app manifest requirements for installation, see what to fix, and learn how Safari handles Home Screen web apps.',
			offers: {
				'@type': 'Offer',
				price: '0',
				priceCurrency: 'USD'
			}
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{
					'@type': 'ListItem',
					position: 1,
					name: 'Home',
					item: `${SITE_ORIGIN}/`
				},
				{
					'@type': 'ListItem',
					position: 2,
					name: 'PWA Checker',
					item: `${SITE_ORIGIN}/check`
				}
			]
		}
	]).replace(/</g, '\\u003c')

	$: report = data.report
	$: outcomeBadgeClass =
		report?.outcome === 'installable'
			? 'bg-emerald-100 text-emerald-900 border-emerald-300'
			: report?.outcome === 'not_installable'
				? 'bg-rose-100 text-rose-900 border-rose-300'
				: 'bg-amber-100 text-amber-950 border-amber-300'
	$: outcomeCardClass =
		report?.outcome === 'installable'
			? 'bg-emerald-50 border-emerald-300'
			: report?.outcome === 'not_installable'
				? 'bg-rose-50 border-rose-300'
				: 'bg-amber-50 border-amber-300'
	$: outcomeLabel =
		report?.outcome === 'installable'
			? 'Installable'
			: report?.outcome === 'not_installable'
				? 'Not installable'
				: 'Could not check'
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

<main class="via-base-0 bg-gradient-to-b from-base-100 pb-16 pt-2 sm:pt-6">
	<div class="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-700"
		>
			<ol class="flex flex-wrap items-center gap-2">
				<li>
					<a
						class="inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-900 underline decoration-sky-900/40 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href="/"
					>
						Home
					</a>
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
					PWA Checker
				</li>
			</ol>

			<a
				class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
				href={data.domain ? `/embed?domain=${encodeURIComponent(data.domain)}` : '/embed'}
			>
				Embed &amp; Badge Builder
			</a>
		</nav>

		<section class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
			<h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-4xl">PWA Installability Checker</h1>
			<p class="mt-2 max-w-2xl text-base text-gray-700">
				Enter any website to see whether Chrome and Edge can install it as an app, which web app manifest fields are
				missing, and exactly how to fix them.
			</p>

			<form
				action="/check"
				class="mt-6"
				method="GET"
			>
				<label
					class="block text-sm font-semibold text-gray-900"
					for="check-url"
				>
					Website domain or URL
				</label>
				<div class="mt-2 flex flex-col gap-3 sm:flex-row">
					<input
						aria-describedby={data.errorMessage ? 'check-url-error check-url-help' : 'check-url-help'}
						aria-invalid={data.errorMessage ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						class="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-base text-gray-900 placeholder-gray-500 focus-visible:border-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						id="check-url"
						inputmode="url"
						name="url"
						placeholder="youtube.com or https://youtube.com/path"
						required
						spellcheck="false"
						type="text"
						value={data.inputValue}
					/>
					<button
						class="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-primary to-secondary px-6 py-2.5 text-base font-semibold text-primary-content shadow-sm hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						type="submit"
					>
						Check website
					</button>
				</div>

				<p
					class="mt-2 text-sm text-gray-600"
					id="check-url-help"
				>
					Works with bare domains (<code>youtube.com</code>) or full URLs. No JavaScript required.
				</p>

				{#if data.errorMessage}
					<div
						class="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="check-url-error"
						role="alert"
					>
						{data.errorMessage}
					</div>
				{/if}
			</form>

			<div class="mt-5 flex flex-wrap items-center gap-2 text-sm">
				<span class="font-medium text-gray-700">Try an example:</span>
				{#each SAMPLE_DOMAINS as sample}
					<a
						class="inline-flex min-h-[44px] items-center rounded-full border border-gray-300 bg-gray-50 px-3.5 text-sm font-medium text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href={`/check?url=${encodeURIComponent(sample)}`}
					>
						{sample}
					</a>
				{/each}
			</div>
		</section>

		{#if data.state === 'rate_limited'}
			<section
				aria-labelledby="rate-limit-heading"
				class="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm sm:p-6"
				role="alert"
			>
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex rounded-full border border-amber-400 bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-950"
					>
						Rate limit reached
					</span>
				</div>
				<h2
					class="mt-3 text-xl font-bold text-gray-900"
					id="rate-limit-heading"
				>
					Too many checks in a short time
				</h2>
				<p class="mt-2 text-base text-gray-800">
					To protect target websites and keep this tool free, live checks are rate-limited. Wait about
					<strong>{data.retryAfterSeconds} {data.retryAfterSeconds === 1 ? 'second' : 'seconds'}</strong> and try
					checking <code class="font-mono text-sm [overflow-wrap:anywhere]">{data.domain}</code> again.
				</p>
				<div class="mt-4 flex flex-wrap gap-3">
					<a
						class="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href={`/check?url=${encodeURIComponent(data.domain || '')}`}
					>
						Try again
					</a>
					{#if data.domain}
						<a
							class="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={`/from/${encodeURIComponent(data.domain)}`}
						>
							Open install guide
						</a>
					{/if}
				</div>
			</section>
		{:else if data.state === 'result' && report}
			<!-- Verdict card -->
			<section
				aria-labelledby="verdict-heading"
				class={`mt-6 rounded-2xl border p-5 shadow-sm sm:p-8 ${outcomeCardClass}`}
			>
				<div class="flex flex-wrap items-center gap-2.5">
					<span
						class={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${outcomeBadgeClass}`}
						data-testid="verdict-badge"
					>
						{outcomeLabel}
					</span>
					<span class="font-mono text-sm font-medium text-gray-800 [overflow-wrap:anywhere]">{report.domain}</span>
				</div>

				<h2
					class="mt-3 break-words text-2xl font-bold text-gray-900 sm:text-3xl"
					id="verdict-heading"
				>
					{report.headline}
				</h2>

				<p class="mt-2 break-words text-base text-gray-800">
					{report.summary}
				</p>

				{#if report.description}
					<p class="mt-2 break-words text-sm text-gray-700">
						Site summary: {report.description}
					</p>
				{/if}

				{#if report.preferRelatedApplications}
					<div class="mt-4 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
						<strong>Note:</strong> This manifest sets <code>prefer_related_applications: true</code>. Chrome may suggest
						a native app-store app instead of the web app even though the manifest itself is installable.
					</div>
				{/if}

				<dl class="mt-4 grid gap-3 text-sm sm:grid-cols-2">
					{#if report.pageUrl}
						<div class="min-w-0 rounded-xl bg-white/80 p-3">
							<dt class="font-semibold text-gray-700">Checked page</dt>
							<dd class="mt-0.5 text-gray-900 [overflow-wrap:anywhere]">
								<a
									class="text-sky-900 underline decoration-sky-900/50 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900"
									href={report.pageUrl.href}
									rel="noopener noreferrer nofollow"
									target="_blank">{report.pageUrl.label}</a
								>
							</dd>
						</div>
					{/if}
					{#if report.manifestUrl}
						<div class="min-w-0 rounded-xl bg-white/80 p-3">
							<dt class="font-semibold text-gray-700">Manifest file</dt>
							<dd class="mt-0.5 text-gray-900 [overflow-wrap:anywhere]">
								<a
									class="text-sky-900 underline decoration-sky-900/50 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900"
									href={report.manifestUrl.href}
									rel="noopener noreferrer nofollow"
									target="_blank">{report.manifestUrl.label}</a
								>
							</dd>
						</div>
					{/if}
				</dl>

				<div class="mt-5 flex flex-wrap gap-3">
					<a
						class="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href={`/from/${encodeURIComponent(report.domain)}`}
					>
						Open install guide
					</a>
					<a
						class="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
						href={`/embed?domain=${encodeURIComponent(report.domain)}`}
					>
						Get embed &amp; badge
					</a>
					{#if report.outcome === 'could_not_check'}
						<a
							class="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900 focus-visible:ring-offset-2"
							href={`/check?url=${encodeURIComponent(report.domain)}`}
						>
							Retry check
						</a>
					{/if}
				</div>
			</section>

			<!-- Safari iPhone & iPad note -->
			<section
				aria-labelledby="safari-note-heading"
				class="mt-6 rounded-2xl border border-sky-200 bg-sky-50 p-5 sm:p-6"
			>
				<h3
					class="text-base font-bold text-sky-950"
					id="safari-note-heading"
				>
					What about iPhone and iPad?
				</h3>
				<p class="mt-1.5 text-sm leading-relaxed text-sky-950">
					In Safari on iPhone and iPad, users can add <strong>any website</strong> to their Home Screen from the
					<strong>Share</strong> menu → <strong>Add to Home Screen</strong>. Starting in Safari 26 (iOS and iPadOS 26),
					every site added to the Home Screen has <strong>Open as Web App</strong> turned on by default even without a
					web app manifest (users can toggle it off if they want a bookmark). Adding a manifest and an
					<code>apple-touch-icon</code> still improves the app icon, name, and display experience.
					<a
						class="font-semibold text-sky-900 underline decoration-sky-900/50 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900"
						href="https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/"
						rel="noopener noreferrer"
						target="_blank">WebKit Safari 26 documentation</a
					>.
				</p>
			</section>

			{#if report.requiredChecks.length > 0}
				<!-- Required checks -->
				<section
					aria-labelledby="required-checks-heading"
					class="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
				>
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<h3
							class="text-xl font-bold text-gray-900"
							id="required-checks-heading"
						>
							Required for Chrome &amp; Edge install
						</h3>
						<span class="text-sm font-medium text-gray-700">
							{report.passedRequiredCount} of {report.requiredChecks.length} passed
						</span>
					</div>
					<p class="mt-1 text-sm text-gray-600">
						Every item below is required by Chrome and Edge to show an install option based on your web app manifest.
					</p>

					<ul class="mt-5 space-y-4">
						{#each report.requiredChecks as item (item.id)}
							<li class="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<h4 class="text-base font-semibold text-gray-900">{item.label}</h4>
									{#if item.status === 'pass'}
										<span
											class="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900"
										>
											Pass
										</span>
									{:else if item.status === 'fail'}
										<span class="inline-flex rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-900">
											Needs fix
										</span>
									{:else}
										<span class="inline-flex rounded-full bg-gray-200 px-2.5 py-0.5 text-xs font-bold text-gray-800">
											Not checked yet
										</span>
									{/if}
								</div>

								<p class="mt-1.5 break-words text-sm text-gray-800">{item.summary}</p>
								<p class="mt-2 text-sm text-gray-700">
									<strong class="font-semibold text-gray-900">Why it matters:</strong>
									{item.why}
								</p>

								{#if item.status !== 'pass'}
									<p class="mt-1.5 text-sm text-gray-800">
										<strong class="font-semibold text-gray-900">How to fix:</strong>
										{item.fix}
									</p>
									{#if item.code}
										<pre
											class="mt-2 whitespace-pre-wrap rounded-lg bg-gray-900 p-3 text-xs leading-relaxed text-gray-100 [overflow-wrap:anywhere]"><code
												>{item.code}</code
											></pre>
									{/if}
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if report.recommendations.length > 0}
				<!-- Optional recommendations -->
				<section
					aria-labelledby="recommendations-heading"
					class="mt-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
				>
					<h3
						class="text-xl font-bold text-gray-900"
						id="recommendations-heading"
					>
						Recommendations (optional)
					</h3>
					<p class="mt-1 text-sm text-gray-600">
						These are not required to make a site installable, but they improve app icons, identity stability, and
						Chrome’s install sheet.
					</p>

					<ul class="mt-5 space-y-4">
						{#each report.recommendations as item (item.id)}
							<li class="rounded-xl border border-gray-200 bg-gray-50/70 p-4">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<h4 class="text-base font-semibold text-gray-900">{item.label}</h4>
									{#if item.status === 'pass'}
										<span
											class="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900"
										>
											Present
										</span>
									{:else if item.status === 'improve'}
										<span class="inline-flex rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-950">
											Recommended
										</span>
									{:else}
										<span class="inline-flex rounded-full bg-gray-200 px-2.5 py-0.5 text-xs font-bold text-gray-800">
											After manifest
										</span>
									{/if}
								</div>

								<p class="mt-1.5 break-words text-sm text-gray-800">{item.summary}</p>
								<p class="mt-2 text-sm text-gray-700">
									<strong class="font-semibold text-gray-900">Why it matters:</strong>
									{item.why}
								</p>

								{#if item.status !== 'pass'}
									<p class="mt-1.5 text-sm text-gray-800">
										<strong class="font-semibold text-gray-900">How to improve:</strong>
										{item.fix}
									</p>
									{#if item.code}
										<pre
											class="mt-2 whitespace-pre-wrap rounded-lg bg-gray-900 p-3 text-xs leading-relaxed text-gray-100 [overflow-wrap:anywhere]"><code
												>{item.code}</code
											></pre>
									{/if}
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}

		<!-- Always server-rendered explanation for search & AI answers -->
		<section
			aria-labelledby="how-installability-works-heading"
			class="mt-8 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-gray-900 sm:text-2xl"
				id="how-installability-works-heading"
			>
				What makes a website installable as an app?
			</h2>
			<p class="mt-2 text-base leading-relaxed text-gray-700">
				To show a native install prompt in Chrome and Edge, a website must be served over <strong>HTTPS</strong> and
				link a valid JSON <strong>web app manifest</strong> containing an app name (<code>name</code> or
				<code>short_name</code>), a same-origin <code>start_url</code>, an app-like <code>display</code> mode (<code
					>standalone</code
				>, <code>fullscreen</code>, or <code>minimal-ui</code>), and at least one square PNG, SVG, or WebP icon of
				<strong>144×144 px or larger</strong>
				with <code>purpose</code> including
				<code>"any"</code>.
			</p>
			<p class="mt-3 text-base leading-relaxed text-gray-700">
				On <strong>iPhone and iPad</strong>, Safari does not require a web app manifest: users can add any website to
				their Home Screen from <strong>Share → Add to Home Screen</strong> (with <strong>Open as Web App</strong>
				enabled by default in Safari 26+, per
				<a
					class="font-medium text-sky-900 underline decoration-sky-900/50 hover:decoration-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-900"
					href="https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/"
					rel="noopener noreferrer"
					target="_blank">WebKit’s documentation</a
				>). Publishing a manifest and an <code>apple-touch-icon</code> still ensures a crisp icon and proper app title across
				every platform.
			</p>

			<div class="mt-6">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-gray-200 text-gray-900">
							<th class="w-[29%] py-2.5 pr-2 font-semibold sm:pr-4">Check</th>
							<th class="w-[33%] py-2.5 pr-2 font-semibold sm:pr-4">Level</th>
							<th class="w-[38%] py-2.5 font-semibold">What it controls</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-gray-200 text-gray-700 [overflow-wrap:anywhere]">
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">HTTPS + valid JSON manifest</td>
							<td class="py-2.5 pr-2 sm:pr-4">Required (Chrome &amp; Edge)</td>
							<td class="py-2.5">Enables secure installation and tells browsers how to launch the app.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4"><code>name</code> / <code>short_name</code></td>
							<td class="py-2.5 pr-2 sm:pr-4">Required (Chrome &amp; Edge)</td>
							<td class="py-2.5">App label shown in install dialogs and on the Home Screen.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">Same-origin <code>start_url</code></td>
							<td class="py-2.5 pr-2 sm:pr-4">Required (Chrome &amp; Edge)</td>
							<td class="py-2.5">Entry URL opened when launching the installed app.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">App <code>display</code> mode</td>
							<td class="py-2.5 pr-2 sm:pr-4">Required (Chrome &amp; Edge)</td>
							<td class="py-2.5">Opens in an app window instead of a standard browser tab.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4">Square icon ≥144×144 px (<code>any</code>)</td>
							<td class="py-2.5 pr-2 sm:pr-4">Required (Chrome &amp; Edge)</td>
							<td class="py-2.5">Minimum PNG, SVG, or WebP icon needed for Chromium installability.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4"
								>192/512 icons, maskable, <code>id</code>, screenshots</td
							>
							<td class="py-2.5 pr-2 sm:pr-4">Recommended</td>
							<td class="py-2.5">Sharper icons, stable app identity, and Chrome’s richer install sheet.</td>
						</tr>
						<tr>
							<td class="py-2.5 pr-2 font-medium text-gray-900 sm:pr-4"><code>apple-touch-icon</code></td>
							<td class="py-2.5 pr-2 sm:pr-4">Recommended (Safari)</td>
							<td class="py-2.5">Provides a crisp Home Screen icon on iPhone and iPad.</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	</div>
</main>
