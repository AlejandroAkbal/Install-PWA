const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 4173)

/** @type {import('@playwright/test').PlaywrightTestConfig} */
const config = {
	webServer: {
		command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${PORT} --strictPort`,
		url: `http://127.0.0.1:${PORT}`
	},
	testDir: 'tests',
	testIgnore: '**/unit/**'
}

export default config
