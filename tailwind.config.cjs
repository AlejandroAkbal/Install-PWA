const defaultTheme = require('tailwindcss/defaultTheme')
const defaultColors = require('tailwindcss/colors')

/** @type {import('tailwindcss').Config} */
module.exports = {
	content: ['./src/**/*.{html,js,svelte,ts}'],

	theme: {
		extend: {
			fontFamily: {
				sans: [
					'Inter var',
					'Inter Fallback',
					'Inter Fallback Android',
					'Inter Fallback Mac',
					'Inter Fallback Linux',
					...defaultTheme.fontFamily.sans
				]
			}
		}
	},

	plugins: [require('daisyui')],

	daisyui: {
		themes: [
			{
				custom: {
					'color-scheme': 'light',

					primary: defaultColors.sky[700],
					'primary-content': '#ffffff',

					secondary: defaultColors.sky[800],
					'secondary-content': '#ffffff',

					accent: defaultColors.sky[700],
					'accent-content': '#ffffff',

					neutral: defaultColors.slate[900],
					'neutral-content': '#ffffff',

					'base-0': defaultColors.white,
					'base-100': defaultColors.slate[100],
					'base-200': defaultColors.slate[200],
					'base-300': defaultColors.slate[300],
					'base-content': defaultColors.slate[700],

					info: defaultColors.sky[700],
					'info-content': '#ffffff',

					'--rounded-box': '1rem',
					'--rounded-btn': '99rem',
					'--rounded-badge': '1rem',
					'--tab-radius': '99rem'
				}
			}
		]
	}
}
