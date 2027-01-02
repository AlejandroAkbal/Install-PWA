/**
 * Everything the install guide knows about each device: the words on the left
 * and the pictures on the right. Change a step here when Apple or Google moves
 * a button; DeviceScreen.svelte draws the screens that the phases name.
 *
 * @typedef {'iphone' | 'iphone-26' | 'iphone-18' | 'android' | 'ipad' | 'ipad-18' | 'desktop' | 'mac-safari'} DeviceKey
 * @typedef {'iphone' | 'android' | 'ipad' | 'desktop'} DeviceTab
 *
 * A step is read from left to right. Icons with a name are announced by screen readers.
 * @typedef {string | { icon: import('./glyphs.js').GlyphName, name?: string } | { strong: string } | { hint: string }} StepPart
 *
 * A phase is one picture: which screen layers are open and which element the finger goes to.
 * `step` is the highlighted step, or one past the last step for the closing picture.
 * @typedef {{ step: number, layers: string, target: string }} Phase
 *
 * @typedef {object} DeviceFallback
 * @property {string} toggleLabel Button label to switch to the fallback visual guide.
 * @property {string} backLabel Button label to switch back to the primary guide.
 * @property {StepPart[][]} steps
 * @property {Phase[]} phases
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
 * @property {DeviceFallback} [fallback]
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
		['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }],
		VIEW_MORE,
		ADD_TO_HOME_SCREEN,
		['Tap ', { strong: 'Add' }]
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
	iphone: iphone(['Tap ', { icon: 'page-menu', name: 'the Page Menu button' }, ' ', { strong: 'Page Menu' }]),
	'iphone-26': iphone(['Tap ', { icon: 'more', name: 'the More button' }, ' ', { strong: 'More' }]),
	'iphone-18': {
		browser: 'Safari',
		capture: 'phone',
		frame: 'iphone',
		width: 402,
		height: 874,
		steps: [['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }], ADD_TO_HOME_SCREEN, ['Tap ', { strong: 'Add' }]],
		phases: [
			{ step: 1, layers: '', target: 'share' },
			{ step: 2, layers: 'dim sheet', target: 'add-to-home' },
			{ step: 3, layers: 'dim add', target: 'confirm' },
			{ step: 4, layers: 'home', target: 'app' }
		]
	},
	android: {
		browser: 'Chrome',
		capture: 'phone',
		frame: 'android',
		width: 412,
		height: 892,
		steps: [
			['Tap ', { icon: 'kebab', name: 'the three dots menu' }, ' then scroll down'],
			['Tap ', { icon: 'install' }, ' ', { strong: 'Install and create shortcut' }],
			['Tap ', { strong: 'Install' }],
			['Tap ', { strong: 'Install' }, ' again']
		],
		fallback: {
			toggleLabel: 'Install greyed out? Show Create shortcut',
			backLabel: 'Back to Install steps',
			steps: [
				['Tap ', { icon: 'kebab', name: 'the three dots menu' }, ' then scroll down'],
				['Tap ', { icon: 'install' }, ' ', { strong: 'Install and create shortcut' }],
				['Tap ', { strong: 'Create shortcut' }],
				['Tap ', { strong: 'Add' }]
			],
			phases: [
				{ step: 1, layers: '', target: 'menu' },
				{ step: 2, layers: 'menu end', target: 'install' },
				{ step: 3, layers: 'dim options', target: 'shortcut' },
				{ step: 4, layers: 'dim shortcut-confirm', target: 'shortcut-confirm' },
				{ step: 5, layers: 'home', target: 'app' }
			]
		},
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
			['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }],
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
	'ipad-18': {
		browser: 'Safari',
		capture: 'wide',
		frame: 'ipad',
		width: 760,
		height: 790,
		minVisibleWidth: 470,
		anchor: 0.62,
		steps: [['Tap ', { icon: 'share' }, ' ', { strong: 'Share' }], ADD_TO_HOME_SCREEN, ['Tap ', { strong: 'Add' }]],
		phases: [
			{ step: 1, layers: '', target: 'menu' },
			{ step: 2, layers: 'sheet', target: 'add-to-home' },
			{ step: 3, layers: 'dim add', target: 'confirm' },
			{ step: 4, layers: 'home', target: 'app' }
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
			['Click ', { icon: 'install', name: 'the install icon' }, ' ', { strong: 'Install icon' }],
			['Click ', { strong: 'Install' }]
		],
		fallback: {
			toggleLabel: 'No install icon? Show menu steps',
			backLabel: 'Back to address bar icon',
			steps: [
				['Click ', { icon: 'kebab', name: 'the three dots menu' }],
				['Hover ', { strong: 'Cast, save, and share' }],
				['Click ', { icon: 'install' }, ' ', { strong: 'Install page as app' }],
				['Click ', { strong: 'Install' }]
			],
			phases: [
				{ step: 1, layers: '', target: 'kebab' },
				{ step: 2, layers: 'chrome-menu', target: 'cast-share' },
				{ step: 3, layers: 'chrome-menu chrome-submenu', target: 'install-app' },
				{ step: 4, layers: 'dim dialog', target: 'confirm' }
			]
		},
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
			['Click ', { icon: 'share' }, ' ', { strong: 'Share' }],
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
