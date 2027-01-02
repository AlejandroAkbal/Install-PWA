<script>
	/**
	 * Pure SVG/CSS visual walkthrough cards for leaving Instagram, Facebook,
	 * TikTok, and other in-app browsers so visitors can see where to tap at a glance.
	 */
</script>

<section
	aria-labelledby="visual-walkthrough-heading"
	class="mt-10 border-t border-slate-200 pt-8"
>
	<h2
		class="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
		id="visual-walkthrough-heading"
	>
		Visual guide: escape the in-app browser
	</h2>
	<p class="mt-1.5 text-sm text-slate-600">
		In-app browsers hide the install button. Open the page in Safari or Chrome first:
	</p>

	<!-- Flow 1: Instagram & Facebook -->
	<div class="mt-5">
		<h3 class="text-sm font-bold uppercase tracking-wide text-slate-500">Instagram &amp; Facebook</h3>
		<ol class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
			<!-- Step 1 -->
			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						1
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Tap ••• at top right</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-none"
				>
					<div class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2.5 py-2">
						<span class="text-xs font-semibold text-slate-400">✕</span>
						<span class="truncate text-[11px] font-medium text-slate-600">example.com</span>
						<span
							class="inline-flex h-6 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold tracking-widest text-white ring-2 ring-amber-400 ring-offset-1"
						>
							•••
						</span>
					</div>
					<div class="space-y-1.5 p-2.5">
						<div class="h-2.5 w-2/3 rounded bg-slate-200" />
						<div class="h-2 w-full rounded bg-slate-100" />
						<div class="h-2 w-5/6 rounded bg-slate-100" />
					</div>
				</div>
			</li>

			<!-- Step 2 -->
			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						2
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Open in external browser</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white p-2 shadow-none"
				>
					<div class="space-y-1 text-[11px]">
						<div class="flex items-center justify-between rounded-md px-2 py-1 text-slate-400">
							<span>Copy link</span>
							<span>⧉</span>
						</div>
						<div
							class="flex items-center justify-between rounded-md bg-slate-900 px-2 py-1.5 font-semibold text-white ring-2 ring-amber-400 ring-offset-1"
						>
							<span>Open in external browser</span>
							<span>↗</span>
						</div>
						<div class="flex items-center justify-between rounded-md px-2 py-1 text-slate-400">
							<span>Report website</span>
							<span>!</span>
						</div>
					</div>
				</div>
			</li>

			<!-- Step 3 -->
			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						3
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Install in Safari or Chrome</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-none"
				>
					<div class="space-y-1.5 p-2.5">
						<span class="ds-tag ds-tag-pass text-[10px]">✓ Full browser unlocked</span>
						<div class="h-2 w-4/5 rounded bg-slate-100" />
					</div>
					<div
						class="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
					>
						<span class="text-slate-400">‹ ›</span>
						<span class="rounded bg-slate-900 px-2 py-0.5 font-semibold text-white">Share / Install</span>
						<span class="text-slate-400">⋮</span>
					</div>
				</div>
			</li>
		</ol>
	</div>

	<!-- Flow 2: TikTok & other apps -->
	<div class="mt-6">
		<h3 class="text-sm font-bold uppercase tracking-wide text-slate-500">TikTok &amp; other apps</h3>
		<ol class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						1
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Copy the page link</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white p-2.5 shadow-none"
				>
					<div class="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5 text-[11px]">
						<span class="truncate font-mono text-slate-600">example.com</span>
						<span class="shrink-0 rounded bg-slate-900 px-2 py-0.5 font-semibold text-white ring-2 ring-amber-400">
							Copy
						</span>
					</div>
					<p class="mt-2 text-[11px] text-slate-500">Or tap the external-browser prompt if shown.</p>
				</div>
			</li>

			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						2
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Paste in Safari or Chrome</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white p-2.5 shadow-none"
				>
					<div class="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-[11px]">
						<span class="text-slate-400">🔒</span>
						<span class="truncate font-mono font-medium text-slate-900">example.com</span>
						<span class="ml-auto shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">Go</span>
					</div>
					<p class="mt-2 text-[11px] text-slate-500">Open Safari, Chrome, or Samsung Browser.</p>
				</div>
			</li>

			<li class="flex flex-col rounded-xl border border-slate-200 bg-slate-50 p-3.5">
				<div class="flex items-start gap-2">
					<span
						class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white"
					>
						3
					</span>
					<p class="text-sm font-semibold leading-snug text-slate-900">Add to Home Screen</p>
				</div>

				<div
					aria-hidden="true"
					class="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white p-2.5 shadow-none"
				>
					<div class="flex items-center gap-2.5">
						<span
							class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white"
						>
							App
						</span>
						<div class="min-w-0">
							<p class="truncate text-xs font-semibold text-slate-900">On your Home Screen</p>
							<p class="text-[11px] text-slate-500">Opens outside TikTok</p>
						</div>
					</div>
				</div>
			</li>
		</ol>
	</div>
</section>
