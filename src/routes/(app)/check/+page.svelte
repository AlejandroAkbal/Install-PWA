<script>
	import { tick } from 'svelte'
	import { afterNavigate, goto } from '$app/navigation'
	import { navigating } from '$app/stores'
	import { buildToolStructuredData } from '$lib/domain.js'

	/** @type {import('./$types').PageData} */
	export let data

	const SAMPLE_TARGETS = ['youtube.com', 'open.spotify.com', 'squoosh.app', 'example.com']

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

	/** @type {Record<string, { badge: string, surface: string, label: string }>} */
	const OUTCOME_STYLES = {
		installable: {
			badge: 'ds-tag-pass',
			surface: 'border-emerald-200 bg-emerald-50/50',
			label: 'Install prompt ready'
		},
		platform_limited: {
			badge: 'ds-tag-warn',
			surface: 'border-amber-200 bg-amber-50/60',
			label: 'Desktop ready · Android store app'
		},
		no_manifest: {
			badge: 'ds-tag-warn',
			surface: 'border-amber-200 bg-amber-50/60',
			label: 'No manifest link found'
		},
		not_installable: {
			badge: 'ds-tag-fail',
			surface: 'border-rose-200 bg-rose-50/60',
			label: 'No automatic prompt'
		},
		could_not_check: {
			badge: 'ds-tag-warn',
			surface: 'border-amber-200 bg-amber-50/60',
			label: 'Could not check'
		}
	}

	/** @type {Record<string, string>} */
	const ITEM_BADGE_CLASSES = {
		pass: 'ds-tag-pass',
		fail: 'ds-tag-fail',
		improve: 'ds-tag-info',
		unverified: 'ds-tag-warn',
		skipped: 'ds-tag-info'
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
							? 'Confirm in Chrome DevTools → Application → Manifest if this site loads its manifest dynamically or blocks automated requests.'
							: 'Every item below is required for Chrome and Edge to show an automatic install prompt. Visitors can still install any website manually from the browser menu.',
					countText:
						report.outcome === 'no_manifest'
							? 'HTML check'
							: `${report.passedRequiredCount} of ${report.requiredChecks.length} passed`,
					fixLabel: report.outcome === 'no_manifest' ? 'How to verify or add:' : 'How to fix:',
					labels: /** @type {Record<string, string>} */ ({
						pass: 'Pass',
						fail: 'Needs fix',
						improve: 'Recommended',
						unverified: 'Not found',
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
						unverified: 'Not found',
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
		event.preventDefault()
		const raw = (urlInputEl ? urlInputEl.value : data.inputValue || '').trim() || SAMPLE_TARGETS[0]
		if (urlInputEl && !urlInputEl.value.trim()) urlInputEl.value = raw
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

<main class={`bg-white pb-16 [overflow-wrap:anywhere] ${isCompact ? 'pt-5 sm:pt-7' : 'pt-8 sm:pt-10'}`}>
	<div class="mx-auto max-w-4xl px-5 sm:px-6 lg:px-8">
		<div
			aria-live="polite"
			class="sr-only"
			role="status"
		>
			{liveAnnouncement}
		</div>

		<section>
			<h1
				class={isCompact
					? 'text-lg font-bold tracking-tight text-slate-900 sm:text-xl'
					: 'text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl'}
			>
				PWA Install Prompt Checker
			</h1>
			{#if !isCompact}
				<p class="mt-2 max-w-2xl text-base leading-relaxed text-slate-600">
					Check whether a site meets Chrome and Edge criteria for an automatic install prompt, inspect its web app
					manifest, and see what to fix.
				</p>
			{/if}

			<form
				action="/check"
				aria-busy={isChecking ? 'true' : undefined}
				class={isCompact ? 'mt-3' : 'mt-6'}
				method="GET"
				on:submit={handleFormSubmit}
			>
				<label
					class="sr-only"
					for="check-url">Website domain or URL</label
				>
				<div class={isCompact ? 'flex gap-2' : 'flex flex-col gap-2.5 sm:flex-row'}>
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
						class="ds-input ds-focus flex-1"
						id="check-url"
						inputmode="url"
						name="url"
						placeholder="youtube.com"
						spellcheck="false"
						type="text"
						value={data.inputValue}
					/>
					<button
						aria-disabled={isChecking ? 'true' : undefined}
						class="ds-btn-primary ds-focus shrink-0"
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
						class="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800"
						data-testid="checking-progress"
						role="status"
					>
						<span
							aria-hidden="true"
							class="h-4 w-4 shrink-0 rounded-full border-2 border-slate-700 border-t-transparent motion-safe:animate-spin"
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
						class="mt-2 text-xs text-slate-500"
						id="check-url-help"
					>
						Checks HTTPS, web app manifest, and icons for the page you enter.
					</p>
				{/if}

				{#if data.errorMessage}
					<div
						class="ds-alert-error mt-3 px-4 py-3 text-sm font-medium"
						id="check-url-error"
						role="alert"
					>
						{data.errorMessage}
					</div>
				{/if}
			</form>

			{#if !isCompact}
				<div class="mt-4 flex flex-wrap items-center gap-2 text-sm">
					<span class="text-xs font-medium text-slate-500">Try an example:</span>
					{#each SAMPLE_TARGETS as sample}
						<a
							aria-disabled={isChecking ? 'true' : undefined}
							class={`ds-chip ds-focus ${isChecking ? 'pointer-events-none opacity-60' : ''}`}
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
				class="mt-6 scroll-mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
				role="alert"
			>
				<span class="ds-tag ds-tag-warn">Rate limit reached</span>
				<h2
					bind:this={resultHeadingEl}
					class="ds-focus mt-2.5 text-xl font-bold text-slate-900 sm:text-2xl"
					id="rate-limit-heading"
					tabindex="-1"
				>
					Too many checks in a short time
				</h2>
				<p class="mt-1.5 text-sm leading-relaxed text-slate-700 sm:text-base">
					To protect target websites and keep this tool free, live checks are rate-limited. Wait about
					<strong>{data.retryAfterSeconds} {data.retryAfterSeconds === 1 ? 'second' : 'seconds'}</strong> and try
					checking <code class="font-mono text-sm [overflow-wrap:anywhere]">{data.target || data.domain}</code> again.
				</p>
				<div class="mt-4 flex flex-wrap gap-2.5">
					<a
						class="ds-btn-primary ds-focus"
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
							class="ds-btn-secondary ds-focus"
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
				class={`mt-6 scroll-mt-4 rounded-xl border p-5 sm:p-6 ${outcomeStyle.surface}`}
			>
				<div class="flex flex-wrap items-center gap-2.5">
					<span
						class={`ds-tag ${outcomeStyle.badge}`}
						data-testid="verdict-badge"
					>
						{verdictBadgeLabel}
					</span>
					<span class="font-mono text-sm font-medium text-slate-800 [overflow-wrap:anywhere]"
						>{report.targetLabel || report.target}</span
					>
				</div>

				<h2
					bind:this={resultHeadingEl}
					class="ds-focus mt-3 break-words text-xl font-bold leading-snug text-slate-900 sm:text-3xl"
					id="verdict-heading"
					tabindex="-1"
				>
					{report.headline}
				</h2>

				<p class="mt-2 break-words text-sm leading-relaxed text-slate-700 sm:text-base">{report.summary}</p>

				{#if report.checkedAtLabel}
					<p class="mt-2 text-xs text-slate-500">
						Checked <time
							data-testid="checked-at"
							datetime={report.checkedAt}>{report.checkedAtLabel}</time
						>{#if report.droppedQuery}{' · '}Query string ignored{/if}
					</p>
				{/if}

				{#if report.refreshCooldownSeconds > 0}
					<div
						class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
						role="status"
					>
						Checked a moment ago — wait {report.refreshCooldownSeconds}
						{report.refreshCooldownSeconds === 1 ? 'second' : 'seconds'} before requesting a fresh copy from this site.
					</div>
				{/if}

				{#if report.description}
					<p class="mt-2 break-words text-sm text-slate-600">Site summary: {report.description}</p>
				{/if}

				{#if report.platformResults.length > 0}
					<div
						class="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2"
						data-testid="platform-results"
					>
						{#each report.platformResults as item (item.platform)}
							<div class="text-sm">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="font-semibold text-slate-900">{item.platform}</span>
									<span class={`ds-tag ${item.tone === 'pass' ? 'ds-tag-pass' : 'ds-tag-warn'}`}>
										{item.badge}
									</span>
								</div>
								<p class="mt-1.5 text-xs leading-relaxed text-slate-600">{item.detail}</p>
							</div>
						{/each}
					</div>
				{:else if report.preferRelatedApplications && !report.prefersRelatedAndroidApp && !report.prefersRelatedDesktopApp}
					<p class="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">
						<strong>Note:</strong> This manifest sets <code>prefer_related_applications: true</code>, but lists no
						Google Play or Chrome Web Store app in <code>related_applications</code>, so Chrome still allows the web app
						install prompt.
					</p>
				{/if}

				{#if urlCards.length > 0}
					<dl class="mt-4 grid gap-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
						{#each urlCards as card}
							{#if card}
								<div class="min-w-0">
									<dt class="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.title}</dt>
									<dd class="mt-0.5 text-slate-900 [overflow-wrap:anywhere]">
										<a
											class="ds-link ds-focus"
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

				<div class="mt-5 flex flex-wrap gap-2.5">
					<a
						class="ds-btn-primary ds-focus"
						href={`/from/${encodeURIComponent(report.domain)}`}>Open install guide</a
					>
					<a
						class="ds-btn-secondary ds-focus"
						href={`/embed?domain=${encodeURIComponent(report.domain)}`}>Get embed &amp; badge</a
					>
					<a
						aria-disabled={isChecking ? 'true' : undefined}
						class={`ds-btn-secondary ds-focus ${isChecking ? 'pointer-events-none opacity-60' : ''}`}
						data-sveltekit-preload-data="off"
						href={`/check?url=${encodeURIComponent(report.target)}&refresh=1`}
						on:click|preventDefault={() =>
							startCheck(`/check?url=${encodeURIComponent(report.target)}&refresh=1`, report.target)}>Check again</a
					>
				</div>

				{#if report.hasPath}
					<p class="mt-3 text-xs text-slate-500">
						Install guides and embeds apply to the domain (<code>{report.domain}</code>), not a specific subpage path.
					</p>
				{/if}
			</section>

			<section
				aria-labelledby="safari-note-heading"
				class="mt-8 border-t border-slate-200 pt-6"
			>
				<h3
					class="text-base font-bold text-slate-900"
					id="safari-note-heading"
				>
					Manual install in Chrome, Edge, and Safari
				</h3>
				<p class="mt-1.5 text-sm leading-relaxed text-slate-600">
					Visitors can install <strong>any website</strong> as an app from the browser menu in Chrome, Edge, and Safari,
					even without a web app manifest. On iPhone and iPad, Safari’s <strong>Share → Add to Home Screen</strong>
					turns
					<strong>Open as Web App</strong> on by default starting in Safari 26 (<a
						class="ds-link ds-focus"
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
						class="mt-8 border-t border-slate-200 pt-8"
					>
						<div class="flex flex-wrap items-baseline justify-between gap-2">
							<h3
								class="text-xl font-bold tracking-tight text-slate-900"
								id={section.id}
							>
								{section.title}
							</h3>
							{#if section.countText}
								<span class="text-sm font-medium text-slate-600">{section.countText}</span>
							{/if}
						</div>
						<p class="mt-1 text-sm text-slate-600">{section.subtitle}</p>

						<ul class="mt-5 divide-y divide-slate-200 border-y border-slate-200">
							{#each section.items as item (item.id)}
								<li class="py-4">
									<div class="flex flex-wrap items-center justify-between gap-2">
										<h4 class="text-base font-semibold text-slate-900">{item.label}</h4>
										<span class={`ds-tag ${ITEM_BADGE_CLASSES[item.status]}`}>
											{section.labels[item.status]}
										</span>
									</div>

									<p class="mt-1.5 break-words text-sm text-slate-700">{item.summary}</p>
									<p class="mt-2 text-sm text-slate-600">
										<strong class="font-semibold text-slate-900">Why it matters:</strong>
										{item.why}
									</p>

									{#if item.status !== 'pass'}
										<p class="mt-1.5 text-sm text-slate-700">
											<strong class="font-semibold text-slate-900">{section.fixLabel}</strong>
											{item.fix}
										</p>
										{#if item.code}
											<pre
												class="mt-2.5 whitespace-pre-wrap rounded-xl bg-slate-900 p-3.5 text-xs leading-relaxed text-slate-100 [overflow-wrap:anywhere]"><code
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
			class="mt-12 border-t border-slate-200 pt-10"
		>
			<h2
				class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
				id="how-installability-works-heading"
			>
				What triggers an automatic PWA install prompt?
			</h2>
			<p class="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
				Anyone can install <strong>any website</strong> manually from Chrome, Edge, or Safari. To make
				<strong>Chrome and Edge show an automatic install button</strong>, your site only needs four basics:
			</p>
			<ul class="mt-3 space-y-1.5 text-sm leading-relaxed text-slate-600 sm:text-base">
				<li>
					<strong class="font-semibold text-slate-900">1. HTTPS &amp; a manifest file</strong> — a linked JSON manifest with
					an app name, start page, and app window mode.
				</li>
				<li>
					<strong class="font-semibold text-slate-900">2. Square app icons</strong> — at least 144×144 px (Chrome and
					<a
						class="ds-link ds-focus"
						href="https://web.dev/articles/install-criteria"
						rel="noopener noreferrer"
						target="_blank">web.dev</a
					>
					recommend 192×192 px and 512×512 px).
				</li>
				<li>
					<strong class="font-semibold text-slate-900">3. Real visitor engagement</strong> — Chrome waits until a visitor
					has clicked or tapped the page and spent 30 seconds viewing it before showing the prompt.
				</li>
				<li>
					<strong class="font-semibold text-slate-900">4. iPhone &amp; iPad (Safari)</strong> — Safari never shows an
					automatic popup, so visitors always install via <strong>Share → Add to Home Screen</strong> (an
					<code>apple-touch-icon</code> keeps the Home Screen icon sharp).
				</li>
			</ul>
			<p class="mt-3 text-xs leading-relaxed text-slate-500">
				Reference specs:
				<a
					class="ds-link ds-focus"
					href="https://web.dev/articles/install-criteria"
					rel="noopener noreferrer"
					target="_blank">web.dev</a
				>,
				<a
					class="ds-link ds-focus"
					href="https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable"
					rel="noopener noreferrer"
					target="_blank">MDN</a
				>, and
				<a
					class="ds-link ds-focus"
					href="https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/"
					rel="noopener noreferrer"
					target="_blank">WebKit Safari 26</a
				>.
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
					<tbody class="divide-y divide-slate-200 text-slate-600 [overflow-wrap:anywhere]">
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
