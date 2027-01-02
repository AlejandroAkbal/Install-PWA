<script>
	/** @type {import('$lib/data/guides.js').SiteBadgeIcon} */
	export let icon
	/** @type {string} */
	export let name

	/** @type {Record<import('$lib/data/guides.js').SiteBadgeIcon, { bg: string, fg: string }>} */
	const BADGE_STYLES = {
		youtube: { bg: '#fee2e2', fg: '#dc2626' },
		instagram: { bg: '#fce7f3', fg: '#db2777' },
		spotify: { bg: '#dcfce7', fg: '#15803d' },
		telegram: { bg: '#e0f2fe', fg: '#0284c7' },
		whatsapp: { bg: '#dcfce7', fg: '#16a34a' },
		pinterest: { bg: '#ffe4e6', fg: '#be123c' },
		starbucks: { bg: '#d1fae5', fg: '#047857' },
		reddit: { bg: '#ffedd5', fg: '#ea580c' }
	}

	$: style = BADGE_STYLES[icon] ?? { bg: '#e2e8f0', fg: '#0f172a' }
</script>

<span
	aria-hidden="true"
	class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
	style:background-color={style.bg}
	style:color={style.fg}
>
	{#if icon === 'youtube'}
		<svg
			class="h-4 w-4"
			fill="currentColor"
			viewBox="0 0 24 24"
		>
			<path
				d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5a2.7 2.7 0 0 0-1.9 1.9C1.9 8.9 1.9 12 1.9 12s0 3.1.5 4.8a2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.5-1.7.5-4.8.5-4.8s0-3.1-.5-4.8ZM10 15.2V8.8l5.3 3.2-5.3 3.2Z"
			/>
		</svg>
	{:else if icon === 'instagram'}
		<svg
			class="h-4 w-4"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			viewBox="0 0 24 24"
		>
			<rect
				height="18"
				rx="5"
				width="18"
				x="3"
				y="3"
			/>
			<circle
				cx="12"
				cy="12"
				r="4"
			/>
			<circle
				cx="17.5"
				cy="6.5"
				fill="currentColor"
				r="1"
				stroke="none"
			/>
		</svg>
	{:else if icon === 'spotify'}
		<svg
			class="h-4 w-4"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-width="2.2"
			viewBox="0 0 24 24"
		>
			<path d="M5.5 9.2c4.4-1.3 9.7-.9 13.4 1.3" />
			<path d="M6.8 13.3c3.6-1 7.9-.7 10.9 1.1" />
			<path d="M8.1 17.2c2.8-.8 6.1-.5 8.4.9" />
		</svg>
	{:else if icon === 'telegram'}
		<svg
			class="h-4 w-4"
			fill="currentColor"
			viewBox="0 0 24 24"
		>
			<path
				d="M21.2 4.3a1 1 0 0 0-1.1-.1L3.3 11a1 1 0 0 0 .1 1.9l4.2 1.4 1.6 5a1 1 0 0 0 1.7.4l2.4-2.5 4.2 3.1a1 1 0 0 0 1.6-.6l2.6-14.3a1 1 0 0 0-.5-1.1ZM9.4 13.7l8.2-5.4-6.3 6.8-.3 2.5-1.1-3.3-3-.9 2.5.3Z"
			/>
		</svg>
	{:else if icon === 'whatsapp'}
		<svg
			class="h-4 w-4"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			viewBox="0 0 24 24"
		>
			<path d="M20 11.5a8.5 8.5 0 0 1-12.5 7.5L4 20l1-3.5A8.5 8.5 0 1 1 20 11.5Z" />
			<path
				d="M9.5 9.2c.3-.5.7-.5 1-.2l.8 1c.2.3.1.7-.1 1l-.4.4c.5 1 1.3 1.8 2.3 2.3l.4-.4c.3-.2.7-.3 1-.1l1 .8c.3.3.3.7-.2 1-.7.5-1.7.6-2.7.2a8.4 8.4 0 0 1-3.3-3.3c-.4-1-.3-2 .2-2.7Z"
			/>
		</svg>
	{:else if icon === 'pinterest'}
		<svg
			class="h-4 w-4"
			fill="currentColor"
			viewBox="0 0 24 24"
		>
			<path
				d="M12.2 3C7.4 3 4.8 6.2 4.8 9.6c0 1.6.9 3.6 2.3 4.2.2.1.4 0 .4-.2l.3-1.2c.1-.2 0-.3-.1-.5-.5-.6-.8-1.5-.8-2.5 0-2.4 1.8-4.7 4.9-4.7 2.6 0 4.5 1.7 4.5 4.2 0 2.9-1.5 5-3.4 5-1.1 0-1.9-.9-1.6-2 .3-1.3.9-2.7.9-3.6 0-.8-.4-1.5-1.4-1.5-1.1 0-2 1.1-2 2.7 0 1 .3 1.6.3 1.6l-1.3 5.4c-.4 1.6-.1 3.7 0 3.9 0 .1.2.1.2.1.1-.1 1.4-1.8 1.9-3.4l.7-2.6c.4.7 1.4 1.2 2.5 1.2 3.3 0 5.6-3 5.6-6.8C18.7 5.8 16 3 12.2 3Z"
			/>
		</svg>
	{:else if icon === 'starbucks'}
		<svg
			class="h-4 w-4"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			viewBox="0 0 24 24"
		>
			<path d="M6 8h10v6a5 5 0 0 1-10 0V8Z" />
			<path d="M16 9.5h2a2 2 0 0 1 0 4h-2" />
			<path d="M5 19h12" />
			<path d="M9 4.5v1.5M13 4.5v1.5" />
		</svg>
	{:else if icon === 'reddit'}
		<svg
			class="h-4 w-4"
			fill="none"
			stroke="currentColor"
			stroke-linecap="round"
			stroke-linejoin="round"
			stroke-width="2"
			viewBox="0 0 24 24"
		>
			<circle
				cx="12"
				cy="14"
				r="6"
			/>
			<path d="M12 8V5l3.5-1" />
			<circle
				cx="17"
				cy="4"
				fill="currentColor"
				r="1"
				stroke="none"
			/>
			<circle
				cx="10"
				cy="13.5"
				fill="currentColor"
				r="1"
				stroke="none"
			/>
			<circle
				cx="14"
				cy="13.5"
				fill="currentColor"
				r="1"
				stroke="none"
			/>
		</svg>
	{:else}
		<span class="text-sm font-bold leading-none">{name.slice(0, 1).toUpperCase()}</span>
	{/if}
</span>
