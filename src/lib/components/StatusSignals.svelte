<script>
	/** @type {'apple' | 'android'} */
	export let platform
</script>

<span aria-hidden="true">
	{#if platform === 'apple'}
		<svg
			fill="currentColor"
			height="12"
			viewBox="0 0 19 12"
			width="19"
			><rect
				height="4"
				rx=".8"
				width="3.2"
				y="8"
			/><rect
				height="6.5"
				rx=".8"
				width="3.2"
				x="5"
				y="5.5"
			/><rect
				height="9"
				rx=".8"
				width="3.2"
				x="10"
				y="3"
			/><rect
				height="12"
				rx=".8"
				width="3.2"
				x="15"
			/></svg
		>
		<svg
			fill="currentColor"
			height="12"
			viewBox="0 0 17 12"
			width="17"
			><path
				d="M8.5 2.3c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8.5.5C5.7.5 3.2 1.6 1.3 3.4l1.2 1.3a8.7 8.7 0 0 1 6-2.4zm0 3.9c1.3 0 2.5.5 3.4 1.3l1.2-1.3a6.7 6.7 0 0 0-9.2 0l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3zm2.1 2.7a3 3 0 0 0-4.2 0l2.1 2.3z"
			/></svg
		>
		<svg
			height="13"
			viewBox="0 0 27 13"
			width="27"
			><rect
				fill="none"
				height="12"
				opacity=".4"
				rx="3.8"
				stroke="currentColor"
				width="23"
				x=".5"
				y=".5"
			/><rect
				fill="currentColor"
				height="9"
				rx="2.5"
				width="20"
				x="2"
				y="2"
			/><path
				d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2z"
				fill="currentColor"
				opacity=".45"
			/></svg
		>
	{:else}
		<svg
			fill="currentColor"
			height="15"
			viewBox="0 0 19 15"
			width="19"><path d="M9.5 14.5 0 3.3a14.5 14.5 0 0 1 19 0z" /></svg
		>
		<svg
			fill="currentColor"
			height="15"
			viewBox="0 0 15 15"
			width="15"><path d="M14.5 0v14.5H0z" /></svg
		>
		<svg
			fill="currentColor"
			height="16"
			viewBox="0 0 10 16"
			width="10"
			><path d="M3.2 0h3.6v1.5H9A1 1 0 0 1 10 2.5V15a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1h2.2z" /></svg
		>
	{/if}
</span>

<style>
	span {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	svg {
		display: block;
		flex: none;
	}
</style>
