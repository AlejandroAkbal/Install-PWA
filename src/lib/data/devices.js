/**
 * Everything the install guide knows about each device: the words on the left
 * and the pictures on the right. Change a step here when Apple or Google moves
 * a button; DeviceScreen.svelte draws the screens that the phases name.
 *
 * @typedef {'iphone' | 'iphone-26' | 'android' | 'ipad' | 'desktop' | 'mac-safari'} DeviceKey
 * @typedef {'iphone' | 'android' | 'ipad' | 'desktop'} DeviceTab
 *
 * A step is read from left to right. Icons with a name are announced by screen readers.
 * @typedef {string | { icon: import('./glyphs.js').GlyphName, name?: string } | { strong: string } | { hint: string }} StepPart
 *
 * A phase is one picture: which screen layers are open and which element the finger goes to.
 * `step` is the highlighted step, or one past the last step for the closing picture.
 * @typedef {{ step: number, layers: string, target: string }} Phase
 *
 * @typedef {object} Device
 * @property {'Safari' | 'Chrome'} browser
 * @property {'phone' | 'wide'} capture Website picture that fits the drawn screen.
 * @property {'iphone' | 'android' | 'ipad' | 'window'} frame
 * @property {number} width Screen width in CSS pixels before the camera scales it.
 * @property {number} height
 * @property {number} [minVisibleWidth] Wide screens zoom in until only this much of them is visible.
 * @property {number} [anchor] Horizontal place of the target inside the picture, from 0 to 1.
 * @property {StepPart[][]} steps
 * @property {StepPart[]} [note]
 * @property {Phase[]} phases
 */

/** @type {{ key: DeviceTab, label: string }[]} */
export const DEVICE_TABS = [
	{ key: 'iphone', label: 'iPhone' },
	{ key: 'android', label: 'Android' },
	{ key: 'ipad', label: 'iPad' },
	{ key: 'desktop', label: 'Computer' }
]

/** @type {StepPart[]} */
const VIEW_MORE = ['Tap ', { icon: 'chevron-down' }, ' ', { strong: 'View More' }]
/** @type {StepPart[]} */
const ADD_TO_HOME_SCREEN = ['Tap ', { icon: 'plus' }, ' ', { strong: 'Add to Home Screen' }]

/**
 * iOS 27 opens the page menu from the left of the address, iOS 26 from the right.
 * @param {StepPart[]} openMenu
 * @returns {Device}
 */
const iphone = (openMenu) => ({
	browser: 'Safari',
	capture: 'phone',
	frame: 'iphone',
	width: 402,
	height: 874,
	steps: [
		openMenu,
		['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }, ' ', { hint: 'see it? Start here' }],
		VIEW_MORE,
		ADD_TO_HOME_SCREEN,
		['Tap ', { strong: 'Add' }, ' ', { hint: 'top right' }]
	],
	phases: [
		{ step: 1, layers: '', target: 'menu' },
		{ step: 2, layers: 'menu', target: 'share' },
		{ step: 3, layers: 'dim sheet', target: 'more' },
		{ step: 4, layers: 'dim sheet tall', target: 'add-to-home' },
		{ step: 5, layers: 'dim add', target: 'confirm' },
		{ step: 6, layers: 'home', target: 'app' }
	]
})

/** @type {Record<DeviceKey, Device>} */
export const DEVICES = {
	iphone: iphone(['Tap ', { icon: 'page-menu', name: 'the Page Menu button' }, ' ', { hint: 'left of the address' }]),
	'iphone-26': iphone(['Tap ', { icon: 'more', name: 'the More button' }, ' ', { hint: 'right of the address' }]),
	android: {
		browser: 'Chrome',
		capture: 'phone',
		frame: 'android',
		width: 412,
		height: 892,
		steps: [
			['Tap ', { icon: 'kebab', name: 'the three dots menu' }, ' then scroll down'],
			['Tap ', { icon: 'install' }, ' ', { strong: 'Install and create shortcut' }],
			['Tap ', { strong: 'Install' }, ' ', { hint: 'grey? Tap Create shortcut' }],
			['Tap ', { strong: 'Install' }, ' again']
		],
		phases: [
			{ step: 1, layers: '', target: 'menu' },
			{ step: 2, layers: 'menu end', target: 'install' },
			{ step: 3, layers: 'dim options', target: 'option' },
			{ step: 4, layers: 'dim confirm', target: 'confirm' },
			{ step: 5, layers: 'home', target: 'app' }
		]
	},
	ipad: {
		browser: 'Safari',
		capture: 'wide',
		frame: 'ipad',
		width: 760,
		height: 790,
		minVisibleWidth: 470,
		anchor: 0.62,
		steps: [
			['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }, ' ', { hint: 'top right' }],
			VIEW_MORE,
			ADD_TO_HOME_SCREEN,
			['Tap ', { strong: 'Add' }]
		],
		phases: [
			{ step: 1, layers: '', target: 'menu' },
			{ step: 2, layers: 'sheet', target: 'more' },
			{ step: 3, layers: 'sheet tall', target: 'add-to-home' },
			{ step: 4, layers: 'dim add', target: 'confirm' },
			{ step: 5, layers: 'home', target: 'app' }
		]
	},
	desktop: {
		browser: 'Chrome',
		capture: 'wide',
		frame: 'window',
		width: 760,
		height: 470,
		minVisibleWidth: 430,
		anchor: 0.7,
		steps: [
			['Click ', { icon: 'install', name: 'the install icon' }, ' ', { hint: 'right end of the address bar' }],
			['Click ', { strong: 'Install' }, ' ', { hint: 'see Next? Click it first' }]
		],
		note: [
			'No icon? Click ',
			{ icon: 'kebab', name: 'the three dots menu' },
			', ',
			{ strong: 'Cast, save, and share' },
			', ',
			{ strong: 'Install page as app' },
			'.'
		],
		phases: [
			{ step: 1, layers: '', target: 'menu' },
			{ step: 2, layers: 'dim dialog', target: 'confirm' }
		]
	},
	'mac-safari': {
		browser: 'Safari',
		capture: 'wide',
		frame: 'window',
		width: 760,
		height: 470,
		minVisibleWidth: 430,
		anchor: 0.7,
		steps: [
			['Click ', { icon: 'share' }, ' ', { strong: 'Share' }, ' ', { hint: 'top right' }],
			['Click ', { icon: 'dock' }, ' ', { strong: 'Add to Dock' }],
			['Click ', { strong: 'Add' }]
		],
		phases: [
			{ step: 1, layers: '', target: 'menu' },
			{ step: 2, layers: 'menu', target: 'dock' },
			{ step: 3, layers: 'dim dialog', target: 'confirm' }
		]
	}
}

export const DEVICE_KEYS = /** @type {DeviceKey[]} */ (Object.keys(DEVICES))

export const CAPTURE_SIZES = { phone: { width: 360, height: 780 }, wide: { width: 1024, height: 715 } }

/**
 * Picture of the website for the drawn screen. `domain` is already a validated hostname.
 * @param {string} domain
 * @param {'phone' | 'wide'} size
 */
export function captureUrl(domain, size) {
	const { width, height } = CAPTURE_SIZES[size]
	return `https://screenshot.akbal.dev/v1/capture?width=${width}&height=${height}&scale=2&url=https://${domain}/`
}

/** @param {string} domain */
export function iconUrl(domain) {
	return `https://www.google.com/s2/favicons?domain=${domain}&sz=128`
}
