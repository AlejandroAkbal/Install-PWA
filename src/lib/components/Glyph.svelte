<script>
	import { GLYPHS } from '$lib/data/glyphs.js'

	/** @type {import('$lib/data/glyphs.js').GlyphName} */
	export let name
</script>

<svg
	aria-hidden="true"
	viewBox="0 0 24 24"
>
	{@html GLYPHS[name]}
</svg>

<style>
	/* The surrounding element sets the size through --glyph. */
	svg {
		display: block;
		flex: none;
		width: var(--glyph, 22px);
		height: var(--glyph, 22px);
		fill: none;
		stroke: currentColor;
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
