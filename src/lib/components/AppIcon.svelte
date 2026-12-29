<script>
	/** @type {string} */
	export let domain
	/** @type {string | null} Null shows a letter tile instead. */
	export let src
</script>

{#if src}
	<img
		alt=""
		height="32"
		{src}
		width="32"
	/>
{:else}
	<span aria-hidden="true">{domain[0].toUpperCase()}</span>
{/if}

<style>
	/* The surrounding element sets size and shape through --icon-*. */
	img,
	span {
		flex: none;
		width: var(--icon-size, 60px);
		height: var(--icon-size, 60px);
		border-radius: var(--icon-radius, 14px);
	}

	img {
		object-fit: cover;
	}

	span {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		background: #3b4a63;
		color: #fff;
		font-size: var(--icon-letter, 26px);
		font-weight: 600;
	}
</style>
