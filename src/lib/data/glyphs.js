/**
 * Inner SVG of every icon in the install guide, drawn on a 24 by 24 grid.
 * Static markup only: nothing here may contain visitor input.
 */
export const GLYPHS = {
	'page-menu': '<g stroke-width="2.1"><path d="M4 7h16M4 12h16M4 17h11"/></g>',
	more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g>',
	kebab:
		'<g fill="currentColor" stroke="none"><circle cx="12" cy="5.2" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="18.8" r="2"/></g>',
	share:
		'<path d="M8.4 9H6.8A1.8 1.8 0 0 0 5 10.8v8.4A1.8 1.8 0 0 0 6.8 21h10.4a1.8 1.8 0 0 0 1.8-1.8v-8.4A1.8 1.8 0 0 0 17.2 9h-1.6M12 14.5V2.6M8.6 5.8 12 2.5l3.4 3.3"/>',
	plus: '<rect x="3.6" y="3.6" width="16.8" height="16.8" rx="4.4"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
	'chevron-down': '<path d="m5 9 7 7 7-7"/>',
	back: '<path d="m15 4.5-7.5 7.5 7.5 7.5"/>',
	forward: '<path d="m9 4.5 7.5 7.5L9 19.5"/>',
	reload: '<path d="M19.5 12.5A7.5 7.5 0 1 1 12 5h3.4M12.6 1.8 15.8 5l-3.2 3.2"/>',
	tabs: '<rect x="8" y="8" width="13" height="13" rx="3.4"/><path d="M5.6 16A2.6 2.6 0 0 1 3 13.4V6.2A3.2 3.2 0 0 1 6.2 3h7.2A2.6 2.6 0 0 1 16 5.6"/>',
	bookmark: '<path d="M6.5 3h11v18L12 16.2 6.5 21z"/>',
	book: '<path d="M12 6c-2-1.6-5-2-9-1.8V18c4-.2 7 .2 9 1.8 2-1.6 5-2 9-1.8V4.2C17 4 14 4.4 12 6zM12 6v13.5"/>',
	hide: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6S18 18 12 18s-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 3.5 20 20.5"/>',
	computer: '<rect x="2.5" y="4" width="19" height="12.5" rx="1.8"/><path d="M8.5 20.5h7"/>',
	extension: '<path d="M4 7h5.5a2 2 0 1 1 4 0H20v4a2 2 0 1 1 0 4v4H4z"/>',
	find: '<path d="M18 10V3.5H5v17h6M8 8h7M8 12h4"/><circle cx="15.5" cy="16" r="3.3"/><path d="m18 18.6 2.8 2.8"/>',
	copy: '<rect x="8.5" y="3" width="11.5" height="14" rx="2.5"/><path d="M15.5 20.5a2 2 0 0 1-1.5.5H6.5A2.5 2.5 0 0 1 4 18.5V9a2 2 0 0 1 1-1.8"/>',
	glasses:
		'<circle cx="6.5" cy="13" r="3.6"/><circle cx="17.5" cy="13" r="3.6"/><path d="M10.1 12.5c1-1 2.8-1 3.8 0"/>',
	close: '<g stroke-width="2.2"><path d="M5 5l14 14M19 5 5 19"/></g>',
	star: '<path d="m12 3.5 2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7z"/>',
	markup: '<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z"/>',
	print: '<path d="M7 8V3.5h10V8M7 17H4V8.5h16V17h-3M7 14h10v6.5H7z"/>',
	airdrop:
		'<circle cx="12" cy="13" r="1.6" fill="currentColor"/><path d="M8.6 17a5.2 5.2 0 1 1 6.8 0M6.3 19.5a8.6 8.6 0 1 1 11.4 0"/>',
	messages:
		'<path fill="currentColor" stroke="none" d="M12 4c5 0 9 3.2 9 7.3s-4 7.3-9 7.3c-.9 0-1.8-.1-2.6-.3L5.5 20.5l.7-3.7C4.2 15.5 3 13.5 3 11.3 3 7.2 7 4 12 4z"/>',
	mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 7.5 8 6.5 8-6.5"/>',
	notes: '<path d="M7 4h10v16l-5-3.5L7 20z"/>',
	install:
		'<path d="M11 4.5H4.8A1.8 1.8 0 0 0 3 6.3v9.4a1.8 1.8 0 0 0 1.8 1.8h14.4a1.8 1.8 0 0 0 1.8-1.8V13M8.5 20.5h7M16.5 3v7.5M13.3 7.6l3.2 3.2 3.2-3.2"/>',
	download: '<path d="M12 4v10M7.8 10.2l4.2 4.2 4.2-4.2M5 19.5h14"/>',
	history: '<path d="M4 5v4.5h4.5M4.3 9.5A8.2 8.2 0 1 1 3.8 13M12 8v4.5l3 2"/>',
	trash: '<path d="M5 6.5h14M9 6.5V4h6v2.5M7 6.5v13.5h10V6.5M10.3 10v6.5M13.7 10v6.5"/>',
	tune: '<circle cx="8" cy="7" r="2.5"/><path d="M13 7h7M4 17h7"/><circle cx="16" cy="17" r="2.5"/>',
	'share-nodes':
		'<circle cx="18" cy="5" r="2.3"/><circle cx="6" cy="12" r="2.3"/><circle cx="18" cy="19" r="2.3"/><path d="m8 11 8-5M8 13l8 5"/>',
	gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>',
	external: '<path d="M8 5.5h10.5V16M18 6 6 18"/>',
	reading: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/>',
	home: '<path d="M4 11 12 4l8 7v9h-5.5v-5.5h-5V20H4z"/>',
	'tab-group':
		'<rect x="4" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/><path d="m16.8 3 3.7 3.7-3.7 3.7-3.7-3.7z"/>',
	translate: '<path d="M4 6h9M8.5 4v2M6 6c.5 3.5 3 6 6 7M11.5 6c-.5 3.5-3 6-7 7.5M12.5 20l4-10 4 10M14 17h5"/>',
	dock: '<g stroke-width="1.7"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M3 8.5h18M7 16h10"/></g>',
	sidebar: '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M9.5 4.5v15"/>',
	'new-tab': '<path d="M12 5v14M5 12h14"/>'
}

/** @typedef {keyof typeof GLYPHS} GlyphName */
