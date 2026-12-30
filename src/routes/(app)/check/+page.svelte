<script>
	import { tick } from 'svelte'
	import { afterNavigate, goto } from '$app/navigation'
	import { navigating } from '$app/stores'
	import { buildToolStructuredData } from '$lib/domain.js'

	/** @type {import('./$types').PageData} */
	export let data

	const SAMPLE_TARGETS = ['youtube.com', 'open.spotify.com', 'squoosh.app', 'example.com']
	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'

	const CRITERIA_ROWS = [
		[
			'HTTPS + valid JSON manifest',
			'Required (Chrome & Edge)',
			'Enables the automatic install prompt and configures app launch.'
		],
		['name / short_name', 'Required (Chrome & Edge)', 'App label shown in the install prompt and on the Home Screen.'],
		['Same-origin start_url', 'Required (Chrome & Edge)', 'Entry URL opened when launching the installed app.'],
		['App display mode', 'Required (Chrome & Edge)', 'Opens in an app window instead of a standard browser tab.'],
		[
			'Square icon ≥144×144 px (any)',
			'Required (Chromium)',
			'Minimum PNG, SVG, or WebP icon enforced by Chromium; web.dev & MDN ask for 192×192 and 512×512.'
		],
		[
			'User engagement (Chrome)',
			'Runtime (not in manifest)',
			'At least one click or tap and 30 seconds of viewing (per web.dev), so a passing site may not prompt immediately.'
		],
		[
			'192/512 icons, maskable, id, screenshots',
			'Recommended',
			'Sharper icons, stable app identity, and Chrome’s richer install sheet.'
		],
		['apple-touch-icon', 'Recommended (Safari)', 'Provides a crisp Home Screen icon on iPhone and iPad.']
	]

	/** @type {Record<string, { badge: string, card: string, label: string }>} */
	const OUTCOME_STYLES = {
		installable: {
			badge: 'bg-emerald-800 text-white border-emerald-900',
			card: 'bg-emerald-50 border-emerald-300',
			label: 'Install prompt ready'
		},
		platform_limited: {
			badge: 'bg-sky-900 text-white border-sky-950',
			card: 'bg-sky-50 border-sky-300',
			label: 'Desktop ready · Android store app'
		},
		no_manifest: {
			badge: 'bg-slate-800 text-white border-slate-900',
			card: 'bg-slate-50 border-slate-300',
			label: 'No manifest link found'
		},
		not_installable: {
			badge: 'bg-rose-700 text-white border-rose-800',
			card: 'bg-rose-50 border-rose-300',
			label: 'No automatic prompt'
		},
		could_not_check: {
			badge: 'bg-amber-900 text-white border-amber-950',
			card: 'bg-amber-50 border-amber-300',
			label: 'Could not check'
		}
	}

	/** @type {Record<string, string>} */
	const ITEM_BADGE_CLASSES = {
		pass: 'bg-emerald-100 text-emerald-900',
		fail: 'bg-rose-700 text-white',
		improve: 'bg-sky-100 text-sky-950',
		unverified: 'bg-slate-800 text-white',
		skipped: 'bg-slate-200 text-slate-800'
	}

	const structuredData = buildToolStructuredData({
		name: 'Install PWA Install Prompt Checker',
		path: '/check',
		crumb: 'PWA Checker',
		description:
			'Check if a website meets Chrome and Edge web app manifest criteria for an automatic install prompt, see what to fix, and learn how manual install works in Chrome, Edge, and Safari.'
	})

	let submitting = false
	let checkingTarget = ''
	let liveAnnouncement = ''
	let pendingAnnouncement = false

	/** @type {HTMLInputElement | null} */
	let urlInputEl = null
	/** @type {HTMLElement | null} */
	let resultSectionEl = null
	/** @type {HTMLElement | null} */
	let resultHeadingEl = null

	$: isChecking = submitting || Boolean($navigating && $navigating.to?.url.pathname === '/check')
	$: isCompact = data.state !== 'empty'
	$: report = data.report
	$: outcomeStyle = OUTCOME_STYLES[report?.outcome || 'could_not_check']
	$: verdictBadgeLabel = report?.badgeLabel || outcomeStyle.label

	$: urlCards = report
		? [
				report.pageUrl && { title: 'Checked page', url: report.pageUrl },
				report.manifestUrl && { title: 'Manifest file', url: report.manifestUrl }
			].filter(Boolean)
		: []

	$: checkSections = report
		? [
				report.requiredChecks.length > 0 && {
					id: 'required-checks-heading',
					title:
						report.outcome === 'no_manifest'
							? 'Static HTML checks (manifest not found)'
							: 'Required for Chrome & Edge install prompt',
					subtitle:
						report.outcome === 'no_manifest'
							? 'We check static HTML without running JavaScript. Confirm in Chrome DevTools → Application → Manifest if this site uses scripts or bot protection.'
							: 'Every item below is required for Chrome and Edge to show an automatic install prompt. Visitors can still install any website manually from the browser menu.',
					countText:
						report.outcome === 'no_manifest'
							? 'HTML-only check'
							: `${report.passedRequiredCount} of ${report.requiredChecks.length} passed`,
					fixLabel: report.outcome === 'no_manifest' ? 'How to verify or add:' : 'How to fix:',
					labels: /** @type {Record<string, string>} */ ({
						pass: 'Pass',
						fail: 'Needs fix',
						improve: 'Recommended',
						unverified: 'Not found in HTML',
						skipped: 'Not checked'
					}),
					items: report.requiredChecks
				},
				report.recommendations.length > 0 && {
					id: 'recommendations-heading',
					title: 'Recommendations (optional)',
					subtitle:
						'Not required for the automatic install prompt, but these improve app icons, identity stability, and Chrome’s richer install sheet.',
					countText: '',
					fixLabel: 'How to improve:',
					labels: /** @type {Record<string, string>} */ ({
						pass: 'Present',
						fail: 'Needs fix',
						improve: 'Recommended',
						unverified: 'Not found in HTML',
						skipped: 'Not checked'
					}),
					items: report.recommendations
				}
			].filter(Boolean)
		: []

	/** @param {string} href @param {string} label */
	async function startCheck(href, label) {
		if (isChecking) return
		submitting = true
		checkingTarget = label
		pendingAnnouncement = true
		liveAnnouncement = `Checking ${label}…`
		try {
			await goto(href, { invalidateAll: true, noScroll: true })
		} finally {
			submitting = false
			checkingTarget = ''
		}
	}

	/** @param {SubmitEvent} event */
	function handleFormSubmit(event) {
		if (isChecking) return event.preventDefault()
		const raw = (urlInputEl ? urlInputEl.value : data.inputValue || '').trim()
		if (!raw) return
		event.preventDefault()
		startCheck(`/check?url=${encodeURIComponent(raw)}`, raw)
	}

	afterNavigate(async ({ from }) => {
		submitting = false
		checkingTarget = ''
		if (!pendingAnnouncement && !from) return
		pendingAnnouncement = false

		if (data.state === 'result' && data.report) {
			liveAnnouncement = `Check complete for ${data.report.targetLabel || data.report.target}: ${verdictBadgeLabel}. ${data.report.headline}.`
		} else if (data.state === 'rate_limited') {
			liveAnnouncement = `Rate limit reached. Wait ${data.retryAfterSeconds} seconds and try again.`
		} else {
			if (data.state === 'error' && data.errorMessage) liveAnnouncement = data.errorMessage
			return
		}

		await tick()
		const reduceMotion =
			typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
		resultSectionEl?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
		resultHeadingEl?.focus({ preventScroll: true })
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

<main class={`bg-slate-100 pb-16 ${isCompact ? 'pt-2 sm:pt-4' : 'pt-4 sm:pt-6'}`}>
	<div class="mx-auto max-w-4xl px-4 min-[380px]:px-5 sm:px-6 lg:px-8">
		<nav
			aria-label="Breadcrumb"
			class={`flex items-center justify-between gap-2 text-sm text-slate-700 ${isCompact ? 'mb-2 flex-nowrap' : 'mb-6 flex-wrap'}`}
		>
			<ol class="flex min-w-0 items-center gap-1.5 sm:gap-2">
				<li>
					<a
						class={`inline-flex min-h-[44px] items-center rounded-md px-1 text-sky-700 underline decoration-sky-700/40 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
						href="/">Home</a
					>
				</li>
				<li
					aria-hidden="true"
					class="text-slate-600"
				>
					/
				</li>
				<li
					aria-current="page"
					class="truncate font-medium text-slate-900"
				>
					PWA Checker
				</li>
			</ol>

			<a
				class={`inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 sm:px-4 ${FOCUS_RING}`}
				href={data.domain ? `/embed?domain=${encodeURIComponent(data.domain)}` : '/embed'}
			>
				{isCompact ? 'Embed & Badge' : 'Embed & Badge Builder'}
			</a>
		</nav>

		<div
			aria-live="polite"
			class="sr-only"
			role="status"
		>
			{liveAnnouncement}
		</div>

		<section
			class={`rounded-2xl border border-slate-200 bg-white shadow-sm ${isCompact ? 'p-3 sm:p-4' : 'p-5 sm:p-8'}`}
		>
			<h1
				class={isCompact
					? 'text-base font-bold tracking-tight text-slate-900 sm:text-lg'
					: 'text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl'}
			>
				PWA Install Prompt Checker
			</h1>
			{#if !isCompact}
				<p class="mt-2 max-w-2xl text-base text-slate-700">
					Check whether a page meets Chrome and Edge criteria for an automatic install prompt, inspect its web app
					manifest, and see what to fix.
				</p>
			{/if}

			<form
				action="/check"
				aria-busy={isChecking ? 'true' : undefined}
				class={isCompact ? 'mt-2' : 'mt-6'}
				method="GET"
				on:submit={handleFormSubmit}
			>
				<label
					class={isCompact ? 'sr-only' : 'block text-sm font-semibold text-slate-900'}
					for="check-url">Website domain or URL</label
				>
				<div class={isCompact ? 'flex gap-2' : 'mt-2 flex flex-col gap-3 sm:flex-row'}>
					<input
						aria-describedby={data.errorMessage
							? isCompact
								? 'check-url-error'
								: 'check-url-error check-url-help'
							: isCompact
								? undefined
								: 'check-url-help'}
						aria-invalid={data.errorMessage ? 'true' : undefined}
						autocapitalize="none"
						autocomplete="url"
						bind:this={urlInputEl}
						class={`min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900 placeholder-slate-500 focus-visible:border-sky-700 ${FOCUS_RING}`}
						id="check-url"
						inputmode="url"
						name="url"
						placeholder="youtube.com or https://www.google.com/maps"
						required
						spellcheck="false"
						type="text"
						value={data.inputValue}
					/>
					<button
						aria-disabled={isChecking ? 'true' : undefined}
						class={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-700 font-semibold text-white shadow-sm transition hover:bg-sky-800 disabled:cursor-wait disabled:opacity-75 ${isCompact ? 'px-4 py-2 text-sm sm:px-5 sm:text-base' : 'px-6 py-2.5 text-base'} ${FOCUS_RING}`}
						disabled={isChecking}
						type="submit"
					>
						{#if isChecking}
							<span
								aria-hidden="true"
								class="h-4 w-4 shrink-0 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
							/>
							<span>Checking…</span>
						{:else}
							<span>{isCompact ? 'Check' : 'Check website'}</span>
						{/if}
					</button>
				</div>

				{#if isChecking}
					<div
						class="mt-2.5 flex items-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2.5 text-sm font-medium text-sky-950"
						data-testid="checking-progress"
						role="status"
					>
						<span
							aria-hidden="true"
							class="h-4 w-4 shrink-0 rounded-full border-2 border-sky-700 border-t-transparent motion-safe:animate-spin"
							data-testid="spinner"
						/>
						<span class="[overflow-wrap:anywhere]">
							Checking <strong>{checkingTarget || data.inputValue || 'website'}</strong>… Fetching page and web app
							manifest.
						</span>
					</div>
				{/if}

				{#if !isCompact}
					<p
						class="mt-2 text-sm text-slate-600"
						id="check-url-help"
					>
						Checks static HTML at the exact page path you enter (query strings and <code>#fragments</code> are ignored; does
						not run page JavaScript).
					</p>
				{/if}

				{#if data.errorMessage}
					<div
						class="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
						id="check-url-error"
						role="alert"
					>
						{data.errorMessage}
					</div>
				{/if}
			</form>

			{#if !isCompact}
				<div class="mt-5 flex flex-wrap items-center gap-2 text-sm">
					<span class="font-medium text-slate-700">Try an example:</span>
					{#each SAMPLE_TARGETS as sample}
						<a
							aria-disabled={isChecking ? 'true' : undefined}
							class={`inline-flex min-h-[44px] items-center rounded-full border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-800 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 ${isChecking ? 'pointer-events-none opacity-60' : ''} ${FOCUS_RING}`}
							data-sveltekit-preload-data="off"
							href={`/check?url=${encodeURIComponent(sample)}`}
							on:click|preventDefault={() => startCheck(`/check?url=${encodeURIComponent(sample)}`, sample)}
						>
							{sample}
						</a>
					{/each}
				</div>
			{/if}
		</section>

		{#if data.state === 'rate_limited'}
			<section
				aria-labelledby="rate-limit-heading"
				bind:this={resultSectionEl}
				class="mt-3 scroll-mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm sm:mt-5 sm:p-6"
				role="alert"
			>
				<span
					class="inline-flex rounded-full border border-amber-950 bg-amber-900 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white"
				>
					Rate limit reached
				</span>
				<h2
					bind:this={resultHeadingEl}
					class={`mt-2.5 text-xl font-bold text-slate-900 sm:text-2xl ${FOCUS_RING}`}
					id="rate-limit-heading"
					tabindex="-1"
				>
					Too many checks in a short time
				</h2>
				<p class="mt-1.5 text-base text-slate-800">
					To protect target websites and keep this tool free, live checks are rate-limited. Wait about
					<strong>{data.retryAfterSeconds} {data.retryAfterSeconds === 1 ? 'second' : 'seconds'}</strong> and try
					checking <code class="font-mono text-sm [overflow-wrap:anywhere]">{data.target || data.domain}</code> again.
				</p>
				<div class="mt-4 flex flex-wrap gap-2.5">
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
						data-sveltekit-preload-data="off"
						href={`/check?url=${encodeURIComponent(data.target || data.domain || '')}`}
						on:click|preventDefault={() =>
							startCheck(
								`/check?url=${encodeURIComponent(data.target || data.domain || '')}`,
								data.target || data.domain || ''
							)}
					>
						Try again
					</a>
					{#if data.domain}
						<a
							class={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${FOCUS_RING}`}
							href={`/from/${encodeURIComponent(data.domain)}`}
						>
							Open install guide
						</a>
					{/if}
				</div>
			</section>
		{:else if data.state === 'result' && report}
			<section
				aria-labelledby="verdict-heading"
				bind:this={resultSectionEl}
				class={`mt-3 scroll-mt-4 rounded-2xl border p-4 shadow-sm sm:mt-5 sm:p-6 ${outcomeStyle.card}`}
			>
				<div class="flex flex-wrap items-center gap-2">
					<span
						class={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${outcomeStyle.badge}`}
						data-testid="verdict-badge"
					>
						{verdictBadgeLabel}
					</span>
					<span class="font-mono text-sm font-medium text-slate-900 [overflow-wrap:anywhere]"
						>{report.targetLabel || report.target}</span
					>
				</div>

				<h2
					bind:this={resultHeadingEl}
					class={`mt-2.5 break-words text-xl font-bold leading-snug text-slate-900 sm:text-3xl ${FOCUS_RING}`}
					id="verdict-heading"
					tabindex="-1"
				>
					{report.headline}
				</h2>

				<p class="mt-1.5 break-words text-sm leading-relaxed text-slate-800 sm:text-base">{report.summary}</p>

				{#if report.checkedAtLabel}
					<p class="mt-2 text-xs text-slate-700">
						Checked <time
							data-testid="checked-at"
							datetime={report.checkedAt}>{report.checkedAtLabel}</time
						>{#if report.droppedQuery}{' · '}Query string ignored{/if}
					</p>
				{/if}

				{#if report.refreshCooldownSeconds > 0}
					<div
						class="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950"
						role="status"
					>
						Checked a moment ago — wait {report.refreshCooldownSeconds}
						{report.refreshCooldownSeconds === 1 ? 'second' : 'seconds'} before requesting a fresh copy from this site.
					</div>
				{/if}

				{#if report.description}
					<p class="mt-2 break-words text-sm text-slate-700">Site summary: {report.description}</p>
				{/if}

				{#if report.platformResults.length > 0}
					<div
						class="mt-3 grid gap-2.5 sm:grid-cols-2"
						data-testid="platform-results"
					>
						{#each report.platformResults as item (item.platform)}
							<div class="rounded-xl border border-slate-200 bg-white/90 p-3 text-sm">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="font-semibold text-slate-900">{item.platform}</span>
									<span
										class={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
											item.tone === 'pass' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-900 text-white'
										}`}
									>
										{item.badge}
									</span>
								</div>
								<p class="mt-1.5 text-xs leading-relaxed text-slate-700">{item.detail}</p>
							</div>
						{/each}
					</div>
				{:else if report.preferRelatedApplications && !report.prefersRelatedAndroidApp && !report.prefersRelatedDesktopApp}
					<div class="mt-3 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
						<strong>Note:</strong> This manifest sets <code>prefer_related_applications: true</code>, but lists no
						Google Play or Chrome Web Store app in <code>related_applications</code>, so Chrome still allows the web app
						install prompt.
					</div>
				{/if}

				{#if urlCards.length > 0}
					<dl class="mt-4 grid gap-3 text-sm sm:grid-cols-2">
						{#each urlCards as card}
							{#if card}
								<div class="min-w-0 rounded-xl bg-white/85 p-3">
									<dt class="font-semibold text-slate-700">{card.title}</dt>
									<dd class="mt-0.5 text-slate-900 [overflow-wrap:anywhere]">
										<a
											class={`text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
											href={card.url.href}
											rel="noopener noreferrer nofollow"
											target="_blank">{card.url.label}</a
										>
									</dd>
								</div>
							{/if}
						{/each}
					</dl>
				{/if}

				<div class="mt-4 flex flex-wrap gap-2.5">
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
						href={`/from/${encodeURIComponent(report.domain)}`}>Open install guide</a
					>
					<a
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${FOCUS_RING}`}
						href={`/embed?domain=${encodeURIComponent(report.domain)}`}>Get embed &amp; badge</a
					>
					<a
						aria-disabled={isChecking ? 'true' : undefined}
						class={`inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 ${isChecking ? 'pointer-events-none opacity-60' : ''} ${FOCUS_RING}`}
						data-sveltekit-preload-data="off"
						href={`/check?url=${encodeURIComponent(report.target)}&refresh=1`}
						on:click|preventDefault={() =>
							startCheck(`/check?url=${encodeURIComponent(report.target)}&refresh=1`, report.target)}>Check again</a
					>
				</div>

				{#if report.hasPath}
					<p class="mt-2.5 text-xs text-slate-700">
						Install guides and embeds apply to the domain (<code>{report.domain}</code>), not a specific subpage path.
					</p>
				{/if}
			</section>

			<section
				aria-labelledby="safari-note-heading"
				class="mt-6 rounded-2xl border border-sky-200 bg-sky-50 p-5 sm:p-6"
			>
				<h3
					class="text-base font-bold text-sky-950"
					id="safari-note-heading"
				>
					Manual install in Chrome, Edge, and Safari
				</h3>
				<p class="mt-1.5 text-sm leading-relaxed text-sky-950">
					Visitors can install <strong>any website</strong> as an app from the browser menu in Chrome, Edge, and Safari,
					even without a web app manifest. On iPhone and iPad, Safari’s <strong>Share → Add to Home Screen</strong>
					turns
					<strong>Open as Web App</strong> on by default starting in Safari 26 (<a
						class={`font-semibold text-sky-900 underline decoration-sky-900/50 hover:decoration-sky-900 ${FOCUS_RING}`}
						href="https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/"
						rel="noopener noreferrer"
						target="_blank">WebKit Safari 26</a
					>). Adding a valid manifest and <code>apple-touch-icon</code> unlocks automatic install prompts in Chrome and Edge
					and gives every platform a proper name and icon.
				</p>
			</section>

			{#each checkSections as section}
				{#if section}
					<section
						aria-labelledby={section.id}
						class="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
					>
						<div class="flex flex-wrap items-baseline justify-between gap-2">
							<h3
								class="text-xl font-bold text-slate-900"
								id={section.id}
							>
								{section.title}
							</h3>
							{#if section.countText}
								<span class="text-sm font-medium text-slate-700">{section.countText}</span>
							{/if}
						</div>
						<p class="mt-1 text-sm text-slate-600">{section.subtitle}</p>

						<ul class="mt-5 space-y-4">
							{#each section.items as item (item.id)}
								<li class="rounded-xl border border-slate-200 bg-slate-50 p-4">
									<div class="flex flex-wrap items-center justify-between gap-2">
										<h4 class="text-base font-semibold text-slate-900">{item.label}</h4>
										<span
											class={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${ITEM_BADGE_CLASSES[item.status]}`}
										>
											{section.labels[item.status]}
										</span>
									</div>

									<p class="mt-1.5 break-words text-sm text-slate-800">{item.summary}</p>
									<p class="mt-2 text-sm text-slate-700">
										<strong class="font-semibold text-slate-900">Why it matters:</strong>
										{item.why}
									</p>

									{#if item.status !== 'pass'}
										<p class="mt-1.5 text-sm text-slate-800">
											<strong class="font-semibold text-slate-900">{section.fixLabel}</strong>
											{item.fix}
										</p>
										{#if item.code}
											<pre
												class="mt-2 whitespace-pre-wrap rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-100 [overflow-wrap:anywhere]"><code
													>{item.code}</code
												></pre>
										{/if}
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/each}
		{/if}

		<section
			aria-labelledby="how-installability-works-heading"
			class="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
		>
			<h2
				class="text-xl font-bold text-slate-900 sm:text-2xl"
				id="how-installability-works-heading"
			>
				What triggers an automatic PWA install prompt?
			</h2>
			<p class="mt-2 text-base leading-relaxed text-slate-700">
				Users can install any website manually from the browser menu in Chrome, Edge, and Safari. To let
				<strong>Chrome and Edge promote installation automatically</strong> (for example, an install button in the
				address bar or a custom <code>beforeinstallprompt</code> event), a page must be served over
				<strong>HTTPS</strong> and link a valid JSON <strong>web app manifest</strong> with <code>name</code> or
				<code>short_name</code>, a same-origin <code>start_url</code>, and an app-like <code>display</code> mode (<code
					>standalone</code
				>, <code>fullscreen</code>, or <code>minimal-ui</code>, or a supported
				<code>display_override</code>).
			</p>
			<p class="mt-3 text-base leading-relaxed text-slate-700">
				For icons, Chromium’s source enforces a minimum square PNG, SVG, or WebP icon of <strong>144×144 px</strong>
				with <code>purpose</code> including <code>"any"</code> (<a
					class={`font-medium text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/webapps/browser/installable/installable_evaluator.cc"
					rel="noopener noreferrer"
					target="_blank">Chromium <code>InstallableEvaluator</code></a
				>), while
				<a
					class={`font-medium text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="https://web.dev/articles/install-criteria"
					rel="noopener noreferrer"
					target="_blank">web.dev</a
				>
				and
				<a
					class={`font-medium text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable"
					rel="noopener noreferrer"
					target="_blank">MDN</a
				>
				both ask for <strong>192×192 px and 512×512 px</strong> icons. Chrome also waits for
				<strong>user engagement</strong> before firing an install prompt — per
				<a
					class={`font-medium text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="https://web.dev/articles/install-criteria"
					rel="noopener noreferrer"
					target="_blank">web.dev</a
				>, the visitor must have clicked or tapped the page at least once and spent at least
				<strong>30 seconds</strong> viewing it — so even a passing site may show no prompt at once. If a manifest sets
				<code>prefer_related_applications: true</code> and lists a Google Play app, Chrome on Android stops the automatic
				web app prompt and may offer the Play Store app instead.
			</p>
			<p class="mt-3 text-base leading-relaxed text-slate-700">
				On <strong>iPhone and iPad</strong>, Safari does not require a manifest: users can add any website from
				<strong>Share → Add to Home Screen</strong> (with <strong>Open as Web App</strong> on by default in Safari 26+,
				per
				<a
					class={`font-medium text-sky-700 underline decoration-sky-700/50 underline-offset-2 hover:text-sky-800 hover:decoration-sky-800 ${FOCUS_RING}`}
					href="https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/"
					rel="noopener noreferrer"
					target="_blank">WebKit</a
				>). Publishing a manifest and an <code>apple-touch-icon</code> still ensures a crisp icon and proper app title across
				every platform.
			</p>

			<div class="mt-6">
				<table class="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
					<thead>
						<tr class="border-b border-slate-200 text-slate-900">
							<th class="w-[29%] py-2.5 pr-2 font-semibold sm:pr-4">Check</th>
							<th class="w-[33%] py-2.5 pr-2 font-semibold sm:pr-4">Level</th>
							<th class="w-[38%] py-2.5 font-semibold">What it controls</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-slate-200 text-slate-700 [overflow-wrap:anywhere]">
						{#each CRITERIA_ROWS as [check, level, detail]}
							<tr>
								<td class="py-2.5 pr-2 font-medium text-slate-900 sm:pr-4">{check}</td>
								<td class="py-2.5 pr-2 sm:pr-4">{level}</td>
								<td class="py-2.5">{detail}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>
</main>
