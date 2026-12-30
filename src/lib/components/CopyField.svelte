<script>
	/** @type {string} */
	export let id
	/** @type {string} */
	export let label
	/** @type {string} */
	export let buttonLabel
	/** @type {string} */
	export let announceLabel
	/** @type {string} */
	export let value
	/** @type {number} */
	export let rows = 3
	/** @type {boolean} */
	export let compact = false
	/** @type {'idle' | 'copied' | 'blocked'} */
	export let state = 'idle'
	/** @type {HTMLTextAreaElement | null} */
	export let textareaEl = null
	/** @type {() => void} */
	export let onCopy

	const FOCUS_RING =
		'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 focus-visible:ring-offset-2'
</script>

{#if compact}
	<label
		class="sr-only"
		for={id}>{label}</label
	>
	<textarea
		bind:this={textareaEl}
		class={`mt-3 block w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs text-slate-900 focus-visible:border-sky-700 ${FOCUS_RING}`}
		{id}
		readonly
		{rows}
		{value}
	/>
{:else}
	<div class="mt-5">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<label
				class="text-sm font-semibold text-slate-900"
				for={id}>{label}</label
			>
			<button
				class={`inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 ${FOCUS_RING}`}
				on:click={onCopy}
				type="button"
			>
				{state === 'copied' ? 'Copied!' : buttonLabel}
			</button>
		</div>
		<textarea
			bind:this={textareaEl}
			class={`mt-2 block w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus-visible:border-sky-700 ${FOCUS_RING}`}
			{id}
			readonly
			{rows}
			{value}
		/>
	</div>
{/if}

{#if state === 'copied'}
	<p class="mt-2 text-sm font-medium text-emerald-900">{announceLabel} copied to clipboard.</p>
{:else if state === 'blocked'}
	<p class="mt-2 text-sm font-medium text-amber-950">
		Clipboard is blocked. The {announceLabel.toLowerCase()} is selected above — press Ctrl+C (or ⌘C) to copy.
	</p>
{/if}
