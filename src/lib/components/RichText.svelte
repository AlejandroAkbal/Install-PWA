<script>
	import { parseInlineFormatting } from '$lib/data/guides.js'

	/** @type {string} */
	export let text

	$: segments = parseInlineFormatting(text)
</script>

{#each segments as segment}
	{#if segment.kind === 'strong'}
		<strong class="font-semibold text-gray-900">{segment.value}</strong>
	{:else if segment.kind === 'code'}
		<code class="rounded bg-gray-100 px-1 py-0.5 font-mono text-[0.9em] text-gray-900">{segment.value}</code>
	{:else}
		{segment.value}
	{/if}
{/each}
