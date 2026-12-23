<script>
	/** @type {'phone' | 'android' | 'samsung' | 'mac' | 'desktop' | 'inapp'} */
	export let icon
	export let className = 'h-5 w-5'
</script>

{#if icon === 'phone'}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<rect
			height="18"
			rx="3"
			width="12"
			x="6"
			y="3"
		/>
		<path d="M10 18h4" />
	</svg>
{:else if icon === 'android'}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<circle
			cx="12"
			cy="12"
			r="9"
		/>
		<circle
			cx="12"
			cy="12"
			r="3.5"
		/>
		<path d="M12 8.5h7.8M8.9 13.75 5 7M15.1 13.75 11.2 20.5" />
	</svg>
{:else if icon === 'samsung'}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<circle
			cx="12"
			cy="12"
			r="8.5"
		/>
		<ellipse
			cx="12"
			cy="12"
			rx="11"
			ry="4"
			transform="rotate(-24 12 12)"
		/>
	</svg>
{:else if icon === 'mac'}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<rect
			height="12"
			rx="2"
			width="16"
			x="4"
			y="5"
		/>
		<path d="M2 19h20" />
	</svg>
{:else if icon === 'desktop'}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<rect
			height="12"
			rx="2"
			width="18"
			x="3"
			y="4"
		/>
		<path d="M8 20h8M12 16v4" />
	</svg>
{:else}
	<svg
		aria-hidden="true"
		class={className}
		fill="none"
		stroke="currentColor"
		stroke-linecap="round"
		stroke-linejoin="round"
		stroke-width="1.75"
		viewBox="0 0 24 24"
	>
		<path d="M14 4h6v6" />
		<path d="M10 14 20 4" />
		<path d="M20 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4" />
	</svg>
{/if}
