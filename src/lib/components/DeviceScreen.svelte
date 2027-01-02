<script>
	import AppIcon from '$lib/components/AppIcon.svelte'
	import Glyph from '$lib/components/Glyph.svelte'
	import StatusSignals from '$lib/components/StatusSignals.svelte'
	import { CAPTURE_SIZES, DEVICES } from '$lib/data/devices.js'

	/**
	 * The screen of one device, redrawn from the real one. Every state of the
	 * walkthrough is a [data-layer]; every button the finger goes to is a [data-target].
	 * picture-player.js opens the layers and measures the targets.
	 */

	/** @type {import('$lib/data/devices.js').DeviceKey} */
	export let deviceKey
	/** @type {string} */
	export let domain
	/** @type {string | null} */
	export let icon
	/** @type {string} */
	export let capture

	/** @typedef {[icon: import('$lib/data/glyphs.js').GlyphName, label: string, target?: string] | null} MenuRow Null draws a separator. */

	/** @type {MenuRow[]} */
	const IOS_27_MENU = [
		['share', 'Share', 'share'],
		['bookmark', 'Add to Bookmarks'],
		['book', 'Add Bookmark to…'],
		null,
		['hide', 'Hide Distracting Items'],
		['computer', 'Request Desktop Website'],
		null,
		['extension', 'Manage Extensions'],
		['plus', 'Describe Extension'],
		null,
		['find', 'Find on Page'],
		['print', 'Print']
	]
	/** @type {MenuRow[]} */
	const IOS_26_MENU = [
		['share', 'Share', 'share'],
		['bookmark', 'Add to Bookmarks'],
		['book', 'Add Bookmark to…'],
		null,
		['new-tab', 'New Tab'],
		['book', 'Bookmarks'],
		['tabs', 'All Tabs']
	]
	/** @type {MenuRow[]} */
	const CHROME_MENU = [
		['plus', 'New tab'],
		['glasses', 'New Incognito tab'],
		['tab-group', 'Add tab to new group'],
		null,
		['history', 'History'],
		['trash', 'Delete browsing data'],
		['tune', 'Site controls'],
		null,
		['download', 'Downloads'],
		['star', 'Bookmarks'],
		['computer', 'Recent tabs'],
		null,
		['share-nodes', 'Share…'],
		['find', 'Find in page'],
		['translate', 'Translate…'],
		['reading', 'Show Reading mode'],
		['install', 'Install and create shortcut', 'install'],
		['computer', 'Desktop site'],
		null,
		['gear', 'Settings'],
		['notes', 'Help & feedback']
	]
	/** @type {MenuRow[]} */
	const MAC_SHARE_MENU = [
		['airdrop', 'AirDrop'],
		['mail', 'Mail'],
		['messages', 'Messages'],
		['bookmark', 'Add Bookmark…'],
		['dock', 'Add to Dock…', 'dock']
	]
	/** @type {{ icon: import('$lib/data/glyphs.js').GlyphName, label: string, color: string }[]} */
	const SHARE_APPS = [
		{ icon: 'airdrop', label: 'AirDrop', color: '#1e88f7' },
		{ icon: 'messages', label: 'Messages', color: '#34c759' },
		{ icon: 'mail', label: 'Mail', color: '#2196f3' },
		{ icon: 'notes', label: 'Notes', color: '#f5b915' }
	]
	/** @type {[icon: import('$lib/data/glyphs.js').GlyphName, lines: string[], target?: string][]} */
	const SHARE_ACTIONS = [
		['copy', ['Copy']],
		['bookmark', ['Add to', 'Bookmarks']],
		['glasses', ['Add to', 'Reading List']],
		['chevron-down', ['View More'], 'more']
	]
	/** @type {MenuRow[]} */
	const SHARE_LIST = [
		['book', 'Add Bookmark to…'],
		['star', 'Add to Favorites'],
		['find', 'Find on Page'],
		['plus', 'Add to Home Screen', 'add-to-home'],
		['markup', 'Markup'],
		['print', 'Print']
	]
	const KEYBOARD = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

	$: frame = DEVICES[deviceKey].frame
	$: isIos26 = deviceKey === 'iphone-26'
	$: isClassicIos = deviceKey === 'iphone-18' || deviceKey === 'ipad-18'
	$: isMac = deviceKey === 'mac-safari'

	/** @type {string | null} */
	let failedCapture = null
</script>

<div
	class="drawing {frame}"
	class:classic={isClassicIos}
	class:mac={isMac}
>
	<div class="website">
		<div class="website-placeholder">
			<i style="width: 45%" />
			<i style="height: 150px" />
			<i />
			<i style="width: 80%" />
			<i style="height: 220px" />
			<i />
			<i style="width: 65%" />
		</div>
		{#if failedCapture !== capture}
			<img
				alt=""
				class="website-capture"
				decoding="async"
				height={CAPTURE_SIZES[DEVICES[deviceKey].capture].height}
				loading="lazy"
				on:error={() => (failedCapture = capture)}
				src={capture}
				width={CAPTURE_SIZES[DEVICES[deviceKey].capture].width}
			/>
		{/if}
	</div>

	{#if frame === 'iphone'}
		<div class="island" />
		<div class="status">
			<span>9:41</span>
			<StatusSignals platform="apple" />
		</div>
		{#if isClassicIos}
			<div class="ios-classic-bar frost">
				<span class="ios-classic-address">
					<span class="ios-address-button"><Glyph name="page-menu" /></span>
					<span class="ios-address-text">{domain}</span>
					<span class="ios-address-button"><Glyph name="reload" /></span>
				</span>
				<div class="ios-classic-actions">
					<span><Glyph name="back" /></span>
					<span><Glyph name="forward" /></span>
					<span
						class="ios-classic-share"
						data-target="share"><Glyph name="share" /></span
					>
					<span><Glyph name="book" /></span>
					<span><Glyph name="tabs" /></span>
				</div>
			</div>
		{:else}
			<div class="ios-toolbar">
				<span class="ios-round frost"><Glyph name="back" /></span>
				<span class="ios-address frost">
					<span
						class="ios-address-button"
						data-target={isIos26 ? undefined : 'menu'}><Glyph name="page-menu" /></span
					>
					<span class="ios-address-text">{domain}</span>
					<span class="ios-address-button"><Glyph name="reload" /></span>
				</span>
				<span
					class="ios-round frost"
					data-target={isIos26 ? 'menu' : undefined}><Glyph name={isIos26 ? 'more' : 'tabs'} /></span
				>
			</div>
			<div
				class="layer pop ios-menu frost"
				class:from-right={isIos26}
				data-layer="menu"
			>
				{#each isIos26 ? IOS_26_MENU : IOS_27_MENU as row}
					{#if row}
						<div
							class="ios-menu-row"
							data-target={row[2]}
						>
							<Glyph name={row[0]} /><span>{row[1]}</span>
						</div>
					{:else}
						<div class="separator" />
					{/if}
				{/each}
			</div>
		{/if}
	{:else if frame === 'android'}
		<div class="camera-hole" />
		<div class="status">
			<span>9:41</span>
			<StatusSignals platform="android" />
		</div>
		<div class="android-toolbar">
			<span class="android-round"><Glyph name="home" /></span>
			<span class="android-address"><Glyph name="tune" /><span>{domain}</span></span>
			<span class="android-round"><span class="tab-count">1</span></span>
			<span
				class="android-round"
				data-target="menu"><Glyph name="kebab" /></span
			>
		</div>
		<div class="android-gesture-bar" />
		<div
			class="layer pop android-menu"
			data-layer="menu"
		>
			<div data-scroll>
				<div class="android-menu-top">
					<span><Glyph name="back" /></span>
					<span><Glyph name="forward" /></span>
					<span><Glyph name="star" /></span>
					<span><Glyph name="download" /></span>
					<span><Glyph name="reload" /></span>
				</div>
				{#each CHROME_MENU as row}
					{#if row}
						<div
							class="android-menu-row"
							data-target={row[2]}
						>
							<Glyph name={row[0]} /><span>{row[1]}</span>
						</div>
					{:else}
						<div class="separator" />
					{/if}
				{/each}
			</div>
		</div>
	{:else if frame === 'ipad'}
		<div class="status"><span>9:41</span><StatusSignals platform="apple" /></div>
		<div class="ipad-toolbar">
			<span class="capsule frost"><span><Glyph name="sidebar" /></span></span>
			<span class="capsule frost"><span><Glyph name="back" /></span><span><Glyph name="forward" /></span></span>
			<span class="capsule address frost">
				<Glyph name="page-menu" /><em>{domain}</em><Glyph name="reload" />
			</span>
			<span class="capsule frost">
				<span data-target="menu"><Glyph name="share" /></span>
				<span><Glyph name="new-tab" /></span>
				<span><Glyph name="tabs" /></span>
			</span>
		</div>
	{:else if isMac}
		<div class="mac-toolbar">
			<span class="window-buttons"><i /><i /><i /></span>
			<span class="capsule"><span><Glyph name="back" /></span><span><Glyph name="forward" /></span></span>
			<span class="capsule address">
				<Glyph name="page-menu" /><em>{domain}</em><Glyph name="reload" />
			</span>
			<span class="capsule">
				<span><Glyph name="new-tab" /></span>
				<span data-target="menu"><Glyph name="share" /></span>
				<span><Glyph name="tabs" /></span>
			</span>
		</div>
		<div
			class="layer pop mac-menu"
			data-box
			data-layer="menu"
		>
			{#each MAC_SHARE_MENU as row}
				{#if row}
					<div data-target={row[2]}><Glyph name={row[0]} />{row[1]}</div>
				{/if}
			{/each}
		</div>
	{:else}
		<div class="chrome-tabs">
			<span class="window-buttons"><i /><i /><i /></span>
			<span class="chrome-tab"
				><AppIcon
					{domain}
					src={icon}
				/><em>{domain}</em></span
			>
		</div>
		<div class="chrome-toolbar">
			<span><Glyph name="back" /></span>
			<span><Glyph name="forward" /></span>
			<span><Glyph name="reload" /></span>
			<span class="chrome-address">
				<span><Glyph name="tune" /></span>
				<em>{domain}</em>
				<span data-target="menu"><Glyph name="install" /></span>
				<span><Glyph name="star" /></span>
			</span>
			<span data-target="kebab"><Glyph name="kebab" /></span>
		</div>
		<div
			class="layer pop chrome-menu"
			data-box
			data-layer="chrome-menu"
		>
			<div class="chrome-menu-row"><Glyph name="new-tab" /><span>New tab</span></div>
			<div class="chrome-menu-row"><Glyph name="tabs" /><span>New window</span></div>
			<div class="separator" />
			<div class="chrome-menu-row"><Glyph name="star" /><span>Bookmarks and lists</span><Glyph name="forward" /></div>
			<div
				class="chrome-menu-row"
				data-target="cast-share"
			>
				<Glyph name="share-nodes" /><span>Cast, save, and share</span><Glyph name="forward" />
			</div>
			<div class="chrome-menu-row"><Glyph name="tune" /><span>More tools</span><Glyph name="forward" /></div>
			<div class="separator" />
			<div class="chrome-menu-row"><Glyph name="gear" /><span>Settings</span></div>
		</div>
		<div
			class="layer pop chrome-submenu"
			data-box
			data-layer="chrome-submenu"
		>
			<div class="chrome-menu-row"><Glyph name="share-nodes" /><span>Cast…</span></div>
			<div class="chrome-menu-row"><Glyph name="download" /><span>Save page as…</span></div>
			<div
				class="chrome-menu-row"
				data-target="install-app"
			>
				<Glyph name="install" /><span>Install page as app…</span>
			</div>
			<div class="chrome-menu-row"><Glyph name="plus" /><span>Create shortcut…</span></div>
		</div>
	{/if}

	<div
		class="layer dimmer"
		data-layer="dim"
	/>

	{#if frame === 'iphone' || frame === 'ipad'}
		<div
			class="layer share-sheet frost"
			class:pop={frame === 'ipad'}
			class:slide={frame === 'iphone'}
			data-box={frame === 'ipad' ? '' : undefined}
			data-layer="sheet"
		>
			<div class="share-head">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div><b>{domain}</b><em>{domain}</em></div>
				<span class="round-close"><Glyph name="close" /></span>
			</div>
			<div class="share-grid">
				{#each SHARE_APPS as app}
					<div>
						<span
							class="share-app"
							style:background={app.color}><Glyph name={app.icon} /></span
						>{app.label}
					</div>
				{/each}
			</div>
			{#if !isClassicIos}
				<div class="share-grid">
					{#each SHARE_ACTIONS as [glyph, lines, target]}
						<div data-target={target}>
							<span class="share-action"><Glyph name={glyph} /></span>
							<span
								>{lines[0]}{#if lines[1]}<br />{lines[1]}{/if}</span
							>
						</div>
					{/each}
				</div>
			{/if}
			<div class="share-list">
				{#each SHARE_LIST as row}
					{#if row}
						<div data-target={row[2]}>{row[1]}<Glyph name={row[0]} /></div>
					{/if}
				{/each}
			</div>
		</div>
		<div
			class="layer slide add-sheet"
			data-box
			data-layer="add"
		>
			<div class="add-head">
				<span class="add-close"><Glyph name="close" /></span>
				Add to Home Screen
				<span
					class="blue-button"
					data-target="confirm">Add</span
				>
			</div>
			<div class="add-form">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div>
					<p>{domain}</p>
					<p>https://{domain}/</p>
				</div>
			</div>
			{#if !isClassicIos}
				<div class="add-toggle">Open as Web App<i /></div>
			{/if}
			<div class="add-note">An icon will be added to your Home Screen so you can quickly access this website.</div>
			{#if frame === 'iphone'}
				<div class="keyboard">
					{#each KEYBOARD as keys}
						<div>
							{#each keys as letter}<i>{letter}</i>{/each}
						</div>
					{/each}
					<div>
						<i class="key-wide">123</i>
						<i class="key-space" />
						<i class="key-wide key-done">✓</i>
					</div>
				</div>
			{/if}
		</div>
	{:else if frame === 'android'}
		<div
			class="layer slide android-sheet"
			data-layer="options"
		>
			<strong>Install and create shortcut</strong>
			<div class="android-options">
				<div data-target="option">
					<AppIcon
						{domain}
						src={icon}
					/><span>Install</span><Glyph name="forward" />
				</div>
				<div data-target="shortcut">
					<AppIcon
						{domain}
						src={icon}
					/><span>Create shortcut<small>Shortcuts open in Chrome</small></span><Glyph name="forward" />
				</div>
			</div>
		</div>
		<div
			class="layer slide android-sheet android-install"
			data-layer="confirm"
		>
			<div class="android-app">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div><b>{domain}</b><small>{domain}</small></div>
				<span
					class="android-button"
					data-target="confirm">Install</span
				>
			</div>
			<div class="android-shots">
				<i style:background-image={`url("${capture}")`} />
				<i style:background-image={`url("${capture}")`} />
			</div>
		</div>
		<div
			class="layer slide android-sheet android-shortcut-dialog"
			data-layer="shortcut-confirm"
		>
			<strong>Add to Home screen</strong>
			<div class="android-shortcut-preview">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div><b>{domain}</b><small>{domain}</small></div>
			</div>
			<div class="android-shortcut-actions">
				<span class="android-cancel">Cancel</span>
				<span
					class="android-button"
					data-target="shortcut-confirm">Add</span
				>
			</div>
		</div>
	{:else if isMac}
		<div
			class="layer slide mac-dialog"
			data-box
			data-layer="dialog"
		>
			<strong><Glyph name="dock" />Add to Dock</strong>
			<div class="mac-form">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div>
					<p>{domain}</p>
					<p>https://{domain}/</p>
				</div>
			</div>
			<small>An icon will be added to your Dock so you can quickly access this website.</small>
			<div class="dialog-buttons">
				<span>Cancel</span>
				<span
					class="blue-button"
					data-target="confirm">Add</span
				>
			</div>
		</div>
	{:else}
		<div
			class="layer slide chrome-dialog"
			data-box
			data-layer="dialog"
		>
			<strong>Install app</strong>
			<div class="chrome-app">
				<AppIcon
					{domain}
					src={icon}
				/>
				<div>{domain}<small>{domain}</small></div>
			</div>
			<div class="dialog-buttons">
				<span>Cancel</span>
				<span data-target="confirm">Install</span>
			</div>
		</div>
	{/if}

	{#if frame !== 'window'}
		<div
			class="layer home"
			data-layer="home"
		>
			<div class="status">
				<span>9:41</span>
				<StatusSignals platform={frame === 'android' ? 'android' : 'apple'} />
			</div>
			<div class="home-grid">
				<i /><i /><i /><i /><i />
				<div
					class="home-app"
					data-target="app"
				>
					<AppIcon
						{domain}
						src={icon}
					/><span>{domain}</span>
				</div>
			</div>
			<div class="home-done">Done. Open it like any app.</div>
		</div>
	{/if}

	{#if frame === 'iphone'}
		<div class="home-indicator" />
	{/if}
</div>

<style>
	/*
	 * Phone colors follow the visitor's own light or dark setting. Sizes are the
	 * real ones of each system in CSS pixels; the camera scales the whole screen.
	 */
	.drawing {
		--ink: #000;
		--muted: #8a8a8e;
		--frost: rgba(247, 248, 250, 0.92);
		--frost-shadow:
			0 0 0 0.5px rgba(0, 0, 0, 0.09), 0 6px 26px rgba(0, 0, 0, 0.17), inset 0 1px 0 rgba(255, 255, 255, 0.5);
		--row: rgba(120, 120, 128, 0.13);
		--line: rgba(60, 60, 67, 0.18);
		--group: #fff;
		--sheet: #f2f2f7;
		--keyboard: #d6d9df;
		--keyboard-key: #fff;
		--indicator: #000;
		color: var(--ink);
	}

	.android {
		--ink: #1f1f1f;
		--muted: #444746;
		--line: #c9cdd4;
		--bar: #fff;
		--pill: #e9edf4;
		--menu: #eef1f7;
		--button: #0b57d0;
		--button-text: #fff;
		--card: #fff;
		--circle: #dfe4ec;
	}

	@media (prefers-color-scheme: dark) {
		.drawing {
			--ink: #fff;
			--muted: #98989f;
			--frost: rgba(44, 45, 49, 0.9);
			--frost-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 6px 26px rgba(0, 0, 0, 0.4);
			--row: rgba(120, 120, 128, 0.32);
			--line: rgba(235, 235, 245, 0.2);
			--group: #1c1c1e;
			--sheet: #000;
			--keyboard: #2b2c30;
			--keyboard-key: #5b5c62;
			--indicator: #fff;
		}

		.android {
			--ink: #e3e7e5;
			--muted: #b9c2be;
			--line: #454c49;
			--bar: #1b201f;
			--pill: #454b49;
			--menu: #262d2b;
			--button: #a2d2c2;
			--button-text: #0d3a2e;
			--card: #141a18;
			--circle: #101514;
		}
	}

	em {
		font-style: normal;
	}

	strong,
	b {
		font-weight: inherit;
	}

	/* Layers */
	.layer {
		position: absolute;
		z-index: 6;
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 0.22s,
			transform 0.38s cubic-bezier(0.32, 0.72, 0, 1),
			height 0.42s cubic-bezier(0.32, 0.72, 0, 1),
			visibility 0s 0.4s;
	}

	.slide {
		transform: translateY(60px);
	}

	.pop {
		transform: scale(0.92);
	}

	.layer:global(.on) {
		opacity: 1;
		visibility: visible;
		transform: none;
		transition:
			opacity 0.16s,
			transform 0.38s cubic-bezier(0.32, 0.72, 0, 1),
			height 0.42s cubic-bezier(0.32, 0.72, 0, 1);
	}

	.dimmer {
		inset: 0;
		background: rgba(0, 0, 0, 0.26);
	}

	.frost {
		background: var(--frost);
		-webkit-backdrop-filter: blur(22px) saturate(1.7);
		backdrop-filter: blur(22px) saturate(1.7);
		box-shadow: var(--frost-shadow);
	}

	.separator {
		height: 1px;
		margin: 9px 26px;
		background: var(--line);
	}

	/* The visitor's website */
	.website {
		position: absolute;
		inset: 59px 0 0;
		overflow: hidden;
		background: #fff;
	}

	.website-placeholder {
		display: grid;
		gap: 14px;
		padding: 22px;
	}

	.website-placeholder i {
		display: block;
		height: 20px;
		border-radius: 10px;
		background: #e2e8f0;
	}

	.website-capture {
		position: absolute;
		inset: 0 0 auto;
		width: 100%;
		max-width: none;
	}

	.ipad .website-capture,
	.window .website-capture {
		height: 100%;
		object-fit: cover;
		object-position: 50% 0;
	}

	.android .website {
		top: 102px;
	}

	.ipad .website {
		top: 90px;
	}

	.window .website {
		top: 86px;
	}

	.mac .website {
		top: 56px;
	}

	/* iPhone */
	.status {
		position: absolute;
		inset: 0 0 auto;
		z-index: 5;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		height: 59px;
		padding: 21px 32px 0 52px;
		color: #000;
		font-size: 17px;
		font-weight: 600;
	}

	.home .status {
		background: none;
		color: #fff;
	}

	.iphone .status > :global(:last-child) {
		margin-top: 3px;
	}

	.island {
		position: absolute;
		top: 14px;
		left: 50%;
		z-index: 30;
		width: 124px;
		height: 36px;
		margin-left: -62px;
		border-radius: 20px;
		background: #000;
	}

	.home-indicator {
		position: absolute;
		bottom: 8px;
		left: 50%;
		z-index: 12;
		width: 140px;
		height: 5px;
		margin-left: -70px;
		border-radius: 3px;
		background: var(--indicator);
	}

	.ios-toolbar {
		position: absolute;
		right: 34px;
		bottom: 34px;
		left: 34px;
		display: flex;
		gap: 8px;
		height: 48px;
	}

	.ios-classic-bar {
		position: absolute;
		right: 0;
		bottom: 0;
		left: 0;
		padding: 10px 18px 26px;
		border-top: 1px solid var(--line);
	}

	.ios-classic-address {
		display: flex;
		align-items: center;
		height: 44px;
		padding: 0 6px;
		border-radius: 14px;
		background: var(--row);
		font-size: 17px;
	}

	.ios-classic-actions {
		--glyph: 22px;
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		align-items: center;
		justify-items: center;
		height: 46px;
		margin-top: 6px;
	}

	.ios-classic-actions > span {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 22px;
	}

	.ios-classic-share {
		color: #0a84ff;
	}

	.ios-round {
		display: grid;
		flex: none;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 50%;
	}

	.ios-address {
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
		padding: 0 5px;
		border-radius: 24px;
		font-size: 17px;
	}

	.ios-address-text {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.ios-address-button {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border-radius: 19px;
	}

	.ios-menu {
		bottom: 34px;
		left: 82px;
		width: 250px;
		padding: 12px 0;
		overflow: hidden;
		border-radius: 34px;
		font-size: 17px;
		transform-origin: 20% 100%;
	}

	.ios-menu.from-right {
		right: 30px;
		left: auto;
		transform-origin: 90% 100%;
	}

	.ios-menu-row {
		--glyph: 23px;
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 42px;
		padding: 5px 18px 5px 26px;
		line-height: 1.18;
	}

	/* Share sheet, iPhone and iPad */
	.share-sheet {
		overflow: hidden;
	}

	.iphone .share-sheet {
		right: 8px;
		bottom: 8px;
		left: 8px;
		height: 392px;
		padding: 20px 18px 0;
		border-radius: 44px;
	}

	.iphone .share-sheet:global(.tall) {
		height: 742px;
	}

	.iphone.classic .share-sheet {
		height: 556px;
	}

	.ipad .share-sheet {
		top: 84px;
		right: 46px;
		width: 350px;
		padding: 18px 16px;
		border-radius: 34px;
		--list-display: none;
		transform-origin: 70% 0;
	}

	.ipad .share-sheet:global(.tall),
	.ipad.classic .share-sheet {
		--list-display: block;
	}

	.share-head {
		display: flex;
		align-items: center;
		gap: 13px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line);
	}

	.share-head > div {
		min-width: 0;
	}

	.share-head b,
	.share-head em {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.share-head b {
		font-size: 16px;
		font-weight: 600;
	}

	.share-head em {
		color: var(--muted);
		font-size: 14px;
	}

	.round-close {
		--glyph: 14px;
		display: grid;
		flex: none;
		place-items: center;
		align-self: flex-start;
		width: 32px;
		height: 32px;
		margin-left: auto;
		border-radius: 50%;
		background: var(--row);
	}

	.share-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		padding: 16px 0 14px;
		font-size: 12px;
		line-height: 1.2;
		text-align: center;
	}

	.share-grid + .share-grid {
		padding-bottom: 0;
		border-top: 1px solid var(--line);
	}

	.share-grid > div {
		display: grid;
		align-content: start;
		justify-items: center;
		gap: 7px;
	}

	.share-app,
	.share-action {
		display: grid;
		place-items: center;
	}

	.share-app {
		--glyph: 32px;
		width: 60px;
		height: 60px;
		border-radius: 14px;
		color: #fff;
	}

	.share-action {
		--glyph: 25px;
		width: 62px;
		height: 62px;
		border-radius: 50%;
		background: var(--row);
	}

	.share-list {
		--glyph: 23px;
		display: var(--list-display, block);
		margin-top: 18px;
		overflow: hidden;
		border-radius: 26px;
		background: var(--row);
		font-size: 17px;
	}

	.ipad .share-list {
		margin-top: 14px;
	}

	.share-list > div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 52px;
		padding: 0 18px;
	}

	.share-list > div + div {
		border-top: 1px solid var(--line);
	}

	/* Add to Home Screen, iPhone and iPad */
	.add-sheet {
		inset: 57px 0 0;
		border-radius: 38px 38px 0 0;
		background: var(--sheet);
		font-size: 17px;
	}

	.ipad .add-sheet {
		inset: 90px auto auto 50%;
		width: 440px;
		height: 330px;
		margin-left: -220px;
		border-radius: 34px;
		box-shadow: 0 10px 50px rgba(0, 0, 0, 0.3);
	}

	.add-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 58px;
		padding: 0 18px;
		font-weight: 600;
	}

	.add-close {
		--glyph: 19px;
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		border-radius: 50%;
		background: var(--group);
		box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
	}

	.blue-button {
		display: grid;
		place-items: center;
		height: 40px;
		padding: 0 13px;
		border-radius: 21px;
		background: #0a7cff;
		color: #fff;
		font-weight: 600;
	}

	.add-form {
		--icon-size: 54px;
		display: flex;
		align-items: center;
		gap: 14px;
		margin-top: 17px;
		padding-left: 14px;
		border-block: 1px solid var(--line);
		background: var(--group);
	}

	.add-form > div {
		flex: 1;
		min-width: 0;
	}

	.add-form p {
		height: 43px;
		overflow: hidden;
		line-height: 43px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.add-form p + p {
		border-top: 1px solid var(--line);
		color: var(--muted);
	}

	.add-toggle {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 48px;
		margin-top: 32px;
		padding: 0 18px;
		border-block: 1px solid var(--line);
		background: var(--group);
	}

	.add-toggle i {
		position: relative;
		width: 62px;
		height: 28px;
		border-radius: 14px;
		background: #34c759;
	}

	.add-toggle i::after {
		position: absolute;
		top: 2px;
		right: 2px;
		width: 37px;
		height: 24px;
		border-radius: 12px;
		background: #fff;
		content: '';
	}

	.add-note {
		padding: 8px 18px;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.25;
	}

	.keyboard {
		position: absolute;
		inset: auto 0 0;
		display: grid;
		align-content: start;
		gap: 12px;
		height: 316px;
		padding: 50px 4px 0;
		border-radius: 26px 26px 0 0;
		background: var(--keyboard);
	}

	.keyboard div {
		display: flex;
		justify-content: center;
		gap: 6px;
	}

	.keyboard i {
		display: grid;
		place-items: center;
		width: 34px;
		height: 42px;
		border-radius: 9px;
		background: var(--keyboard-key);
		font-size: 22px;
		font-style: normal;
	}

	.keyboard .key-wide {
		width: 84px;
		font-size: 16px;
	}

	.keyboard .key-space {
		width: 190px;
	}

	.keyboard .key-done {
		background: #0a7cff;
		color: #fff;
		font-size: 18px;
	}

	/* Home screen */
	.home {
		inset: 0;
		z-index: 9;
		background:
			radial-gradient(120% 70% at 15% 0, #8fc7ef 0, transparent 60%),
			radial-gradient(120% 80% at 100% 100%, #5b6fd6 0, transparent 65%),
			linear-gradient(160deg, #9cd3e8, #4e7fc4 60%, #3d57a8);
	}

	.home-grid {
		position: absolute;
		top: 84px;
		right: 26px;
		left: 26px;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 26px 0;
		justify-items: center;
	}

	.ipad .home-grid {
		right: 150px;
		left: 150px;
	}

	.home-grid > i {
		width: 64px;
		height: 64px;
		border-radius: 15px;
		background: rgba(255, 255, 255, 0.26);
	}

	.home-app {
		--icon-size: 64px;
		--icon-radius: 15px;
		display: grid;
		justify-items: center;
		gap: 6px;
		max-width: 86px;
		color: #fff;
		font-size: 12px;
		text-align: center;
	}

	.home-app > :global(:first-child) {
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
	}

	.home-app span {
		max-width: 86px;
		overflow: hidden;
		text-overflow: ellipsis;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
		white-space: nowrap;
	}

	.home:global(.on) .home-app > :global(:first-child) {
		animation: app-lands 0.5s cubic-bezier(0.3, 1.5, 0.5, 1) both 0.1s;
	}

	@keyframes app-lands {
		from {
			opacity: 0;
			transform: scale(1.7);
		}
	}

	.home-done {
		position: absolute;
		inset: 300px 0 auto;
		color: #fff;
		font-size: 21px;
		font-weight: 650;
		text-align: center;
		text-shadow: 0 1px 6px rgba(0, 0, 0, 0.35);
	}

	.ipad .home-done {
		right: 116px;
	}

	/* Android Chrome */
	.android .status {
		align-items: center;
		height: 44px;
		padding: 6px 26px 0;
		background: var(--bar);
		color: var(--ink);
		font-size: 14.5px;
		font-weight: 500;
	}

	.android .home .status {
		background: none;
		color: #fff;
	}

	.camera-hole {
		position: absolute;
		top: 13px;
		left: 50%;
		z-index: 30;
		width: 22px;
		height: 22px;
		margin-left: -11px;
		border-radius: 50%;
		background: #000;
	}

	.android-toolbar {
		position: absolute;
		inset: 44px 0 auto;
		display: flex;
		align-items: center;
		gap: 2px;
		height: 58px;
		padding: 0 2px;
		background: var(--bar);
		font-size: 16px;
	}

	.android-round {
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		border-radius: 50%;
	}

	.android-address {
		--glyph: 20px;
		display: flex;
		flex: 1;
		align-items: center;
		gap: 9px;
		min-width: 0;
		height: 42px;
		padding: 0 13px;
		border-radius: 21px;
		background: var(--pill);
	}

	.android-address span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tab-count {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border: 2px solid currentColor;
		border-radius: 5px;
		font-size: 11px;
		font-weight: 700;
	}

	.android-gesture-bar {
		position: absolute;
		inset: auto 0 0;
		height: 26px;
		background: var(--bar);
	}

	.android-gesture-bar::after {
		position: absolute;
		bottom: 8px;
		left: 50%;
		width: 110px;
		height: 4px;
		margin-left: -55px;
		border-radius: 2px;
		background: var(--ink);
		content: '';
	}

	.android .home-grid > i {
		border-radius: 50%;
	}

	.android .home-app {
		--icon-radius: 50%;
	}

	.android-menu {
		top: 50px;
		right: 6px;
		width: 272px;
		height: 706px;
		overflow: hidden;
		border-radius: 18px;
		background: var(--menu);
		box-shadow: 0 4px 18px rgba(0, 0, 0, 0.3);
		font-size: 16px;
		transform-origin: 95% 0;
	}

	.android-menu > div {
		transition: transform 0.7s cubic-bezier(0.4, 0, 0.2, 1) 0.15s;
	}

	.android-menu:global(.on.end) > div {
		transform: translateY(var(--scroll, 0));
	}

	.android-menu-top {
		display: flex;
		justify-content: space-between;
		padding: 9px 10px 8px;
	}

	.android-menu-top span {
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		border-radius: 50%;
		background: var(--circle);
	}

	.android-menu-row {
		display: flex;
		align-items: center;
		gap: 15px;
		height: 48px;
		padding: 0 14px 0 17px;
		white-space: nowrap;
	}

	.android-menu-row > :global(svg) {
		color: var(--muted);
	}

	.android .separator {
		margin: 5px 16px;
	}

	.android-sheet {
		--icon-size: 42px;
		--icon-radius: 50%;
		--icon-letter: 18px;
		right: 0;
		bottom: 0;
		left: 0;
		padding: 26px 24px 46px;
		border-radius: 28px 28px 0 0;
		background: var(--menu);
		font-size: 16px;
	}

	.android-sheet > strong {
		display: block;
		margin-bottom: 20px;
		font-size: 22px;
		text-align: center;
	}

	.android-sheet small {
		display: block;
		color: var(--muted);
	}

	.android-options {
		--glyph: 19px;
		overflow: hidden;
		border-radius: 22px;
		background: var(--card);
	}

	.android-options > div {
		display: flex;
		align-items: center;
		gap: 14px;
		height: 70px;
		padding: 0 16px;
	}

	.android-options > div + div {
		border-top: 2px solid var(--menu);
	}

	.android-options small {
		margin-top: 2px;
		font-size: 13.5px;
	}

	.android-options > div > :global(svg) {
		margin-left: auto;
	}

	.android-install {
		padding: 18px 16px 60px;
	}

	.android-install::before {
		position: absolute;
		top: 8px;
		left: 50%;
		width: 38px;
		height: 4px;
		margin-left: -19px;
		border-radius: 2px;
		background: var(--muted);
		content: '';
		opacity: 0.6;
	}

	.android-app {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 10px 0 14px;
		border-bottom: 1px solid var(--line);
	}

	.android-app > div {
		min-width: 0;
	}

	.android-app b,
	.android-app small {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.android-app small {
		font-size: 14.5px;
	}

	.android-button {
		display: grid;
		flex: none;
		place-items: center;
		height: 42px;
		margin-left: auto;
		padding: 0 26px;
		border-radius: 22px;
		background: var(--button);
		color: var(--button-text);
		font-size: 15px;
		font-weight: 500;
	}

	.android-shots {
		display: flex;
		gap: 14px;
		height: 210px;
		margin-top: 16px;
		overflow: hidden;
	}

	.android-shots i {
		flex: none;
		width: 190px;
		border-radius: 4px;
		background: #dfe3e6 top / cover;
	}

	.android-shots i + i {
		background-position: bottom;
	}

	/* iPad and Mac Safari toolbars */
	.ipad .status {
		height: 24px;
		padding: 5px 22px;
		font-size: 13px;
	}

	.ipad-toolbar {
		position: absolute;
		inset: 24px 0 auto;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 58px;
		padding: 0 16px;
	}

	.capsule {
		--glyph: 21px;
		display: flex;
		align-items: center;
		gap: 2px;
		height: 42px;
		padding: 0 5px;
		border-radius: 21px;
	}

	.capsule > span {
		display: grid;
		place-items: center;
		width: 42px;
		height: 38px;
		border-radius: 19px;
	}

	.capsule.address {
		flex: 1;
		justify-content: space-between;
		min-width: 0;
		padding: 0 14px;
		font-size: 16px;
	}

	.capsule em {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.window-buttons {
		display: flex;
		flex: none;
		align-self: center;
		gap: 8px;
		margin-right: 10px;
	}

	.window-buttons i {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: #ff5f57;
	}

	.window-buttons i:nth-child(2) {
		background: #febc2e;
	}

	.window-buttons i:nth-child(3) {
		background: #28c840;
	}

	.mac-toolbar {
		position: absolute;
		inset: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 10px;
		height: 56px;
		padding: 0 14px;
		border-bottom: 1px solid #e2e2e2;
		background: rgba(246, 246, 247, 0.97);
		color: #4a4a4c;
	}

	.mac-toolbar .capsule {
		--glyph: 18px;
		height: 34px;
		background: #fff;
		box-shadow: 0 1px 5px rgba(0, 0, 0, 0.1);
	}

	.mac-toolbar .capsule > span {
		width: 34px;
		height: 30px;
	}

	.mac-toolbar .capsule.address {
		padding: 0 10px;
		color: #222;
		font-size: 13.5px;
	}

	.mac-menu {
		--glyph: 17px;
		top: 52px;
		right: 24px;
		width: 230px;
		padding: 6px;
		border-radius: 14px;
		background: rgba(250, 250, 251, 0.98);
		box-shadow:
			0 0 0 0.5px rgba(0, 0, 0, 0.2),
			0 10px 36px rgba(0, 0, 0, 0.28);
		color: #111;
		font-size: 14px;
		transform-origin: 70% 0;
	}

	.mac-menu div {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 32px;
		padding: 0 10px;
		border-radius: 8px;
	}

	.mac-dialog {
		top: 100px;
		left: 50%;
		width: 410px;
		margin-left: -205px;
		padding: 20px;
		border-radius: 26px;
		background: #fff;
		box-shadow:
			0 0 0 0.5px rgba(0, 0, 0, 0.3),
			0 16px 50px rgba(0, 0, 0, 0.35);
		color: #111;
		font-size: 14px;
	}

	.mac-dialog > strong {
		--glyph: 20px;
		display: flex;
		align-items: center;
		gap: 9px;
		margin-bottom: 12px;
		font-size: 16px;
		font-weight: 500;
	}

	.mac-form {
		--icon-size: 50px;
		display: flex;
		align-items: center;
		gap: 13px;
		padding: 13px;
		border-radius: 12px;
		background: #f6f6f6;
	}

	.mac-form > div {
		display: grid;
		flex: 1;
		gap: 4px;
		min-width: 0;
	}

	.mac-form p {
		overflow: hidden;
		padding: 4px 7px;
		border: 1px solid #e6e6e6;
		border-radius: 6px;
		background: #fff;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.mac-dialog small {
		display: block;
		margin: 10px 0 12px;
		color: #777;
		font-size: smaller;
	}

	.dialog-buttons {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}

	.dialog-buttons span {
		display: grid;
		place-items: center;
		height: 34px;
		padding: 0 20px;
		border-radius: 17px;
		background: #d3e3fd;
		font-size: 13.5px;
		font-weight: 500;
	}

	.mac-dialog .dialog-buttons {
		gap: 12px;
	}

	.mac-dialog .dialog-buttons span {
		height: 28px;
		padding: 0 24px;
		border-radius: 14px;
		background: #e8e8e8;
		font-size: 14px;
		font-weight: 400;
	}

	.mac-dialog .dialog-buttons .blue-button {
		background: #0a7cff;
		font-weight: 500;
	}

	/* Desktop Chrome */
	.chrome-tabs {
		position: absolute;
		inset: 0 0 auto;
		display: flex;
		align-items: flex-end;
		gap: 8px;
		height: 42px;
		padding: 0 14px;
		background: #d9e3f6;
	}

	.chrome-tab {
		--icon-size: 16px;
		--icon-radius: 4px;
		--icon-letter: 10px;
		display: flex;
		align-items: center;
		gap: 8px;
		width: 210px;
		height: 34px;
		padding: 0 12px;
		border-radius: 10px 10px 0 0;
		background: #fff;
		color: #1f1f1f;
		font-size: 12.5px;
	}

	.chrome-tab em {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.chrome-toolbar {
		--glyph: 18px;
		position: absolute;
		inset: 42px 0 auto;
		display: flex;
		align-items: center;
		gap: 4px;
		height: 44px;
		padding: 0 8px;
		background: #fff;
		color: #444746;
	}

	.chrome-toolbar > span,
	.chrome-address > span {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
	}

	.chrome-toolbar > .chrome-address {
		display: flex;
		flex: 1;
		align-items: center;
		min-width: 0;
		height: 34px;
		padding: 0 4px;
		border-radius: 17px;
		background: #edf1f9;
		color: #1f1f1f;
		font-size: 14px;
	}

	.chrome-address em {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.window:not(.mac) .dimmer {
		top: 86px;
	}

	.chrome-dialog {
		top: 80px;
		left: 50%;
		width: 360px;
		margin-left: -180px;
		padding: 18px 18px 16px;
		border-radius: 12px;
		background: #fff;
		box-shadow: 0 6px 40px rgba(0, 0, 0, 0.4);
		color: #1f1f1f;
		font-size: 14px;
	}

	.chrome-dialog > strong {
		display: block;
		margin-bottom: 20px;
		font-size: 15px;
		font-weight: 600;
	}

	.chrome-app {
		--icon-size: 52px;
		--icon-radius: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		margin-bottom: 22px;
	}

	.chrome-app > div {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.chrome-app small {
		display: block;
		margin-top: 3px;
		color: #5f6368;
		font-size: smaller;
	}

	.chrome-menu,
	.chrome-submenu {
		--glyph: 16px;
		z-index: 8;
		padding: 6px 0;
		border-radius: 10px;
		background: #fff;
		box-shadow:
			0 0 0 1px rgba(0, 0, 0, 0.08),
			0 10px 30px rgba(0, 0, 0, 0.24);
		color: #1f1f1f;
		font-size: 13px;
		transform-origin: 100% 0;
	}

	.chrome-menu {
		top: 84px;
		right: 10px;
		width: 248px;
	}

	.chrome-submenu {
		top: 176px;
		right: 254px;
		width: 218px;
	}

	.chrome-menu-row {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 32px;
		padding: 0 14px;
		white-space: nowrap;
	}

	.chrome-menu-row span {
		flex: 1;
	}

	.chrome-menu .separator {
		margin: 5px 0;
	}

	.android-shortcut-dialog {
		padding: 22px 20px 26px;
	}

	.android-shortcut-dialog > strong {
		display: block;
		margin-bottom: 18px;
		font-size: 18px;
		font-weight: 500;
	}

	.android-shortcut-preview {
		--icon-size: 46px;
		--icon-radius: 12px;
		display: flex;
		align-items: center;
		gap: 14px;
		margin-bottom: 22px;
		padding: 12px 14px;
		border-radius: 14px;
		background: var(--card);
	}

	.android-shortcut-preview > div {
		min-width: 0;
	}

	.android-shortcut-preview b,
	.android-shortcut-preview small {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.android-shortcut-preview small {
		margin-top: 2px;
		color: var(--muted);
		font-size: 13px;
	}

	.android-shortcut-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
	}

	.android-cancel {
		display: grid;
		place-items: center;
		height: 40px;
		padding: 0 18px;
		border-radius: 20px;
		color: var(--muted);
		font-size: 15px;
		font-weight: 500;
	}

	.android-shortcut-actions .android-button {
		margin-left: 0;
		height: 40px;
		display: grid;
		place-items: center;
	}
</style>
