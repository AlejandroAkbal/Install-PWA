import { SITE_ORIGIN } from '../domain.js'

export const GUIDES_LAST_VERIFIED = '2026-12-22'
export const GUIDES_LAST_VERIFIED_ISO = '2026-12-22T00:00:00Z'
export const GUIDES_LAST_VERIFIED_LABEL = 'December 22, 2026'

/**
 * @typedef {'phone' | 'android' | 'samsung' | 'mac' | 'desktop' | 'inapp'} GuideIcon
 * @typedef {{ label: string, steps: string[] }} StepGroup
 * @typedef {{ title: string, answer: string }} ProblemItem
 * @typedef {{ title: string, url: string, note: string }} OfficialSource
 * @typedef {{
 *   slug: string,
 *   icon: GuideIcon,
 *   shortTitle: string,
 *   cardTitle: string,
 *   title: string,
 *   metaDescription: string,
 *   cardSummary: string,
 *   covers: string,
 *   quickAction: string,
 *   directAnswer: string,
 *   quickSteps: string[],
 *   stepGroups: StepGroup[],
 *   verifyPoints: string[],
 *   removeGroups: StepGroup[],
 *   removeNote?: string,
 *   problems: ProblemItem[],
 *   sources: OfficialSource[]
 * }} Guide
 */

/** @type {Guide[]} */
export const GUIDES = [
	{
		slug: 'ios-safari',
		icon: 'phone',
		shortTitle: 'iPhone & iPad (Safari)',
		cardTitle: 'iPhone & iPad (Safari)',
		title: 'How to install a website as an app on iPhone and iPad (Safari)',
		metaDescription:
			'Step-by-step Safari guide to add any website to your iPhone or iPad Home Screen with Open as Web App, verify it works, and remove it.',
		cardSummary: 'Add any site to your Home Screen in Safari using Share, Add to Home Screen, and Open as Web App.',
		covers: 'iPhone and iPad using Safari',
		quickAction: 'Share → Add to Home Screen → Open as Web App',
		directAnswer:
			'Open the website in Safari, open Share, tap Add to Home Screen, keep Open as Web App turned on, and tap Add. Safari places an icon on your Home Screen that opens the website in its own app window without browser toolbars. On iOS 26 and iPadOS 26 or later, this works for any website.',
		quickSteps: [
			'Open the website in **Safari**.',
			'Tap **Share** (on iOS 26+ Compact tabs, tap **•••** or **Page Menu** first).',
			'Tap **Add to Home Screen**. On iOS 26 and iPadOS 26 or later, keep **Open as Web App** turned on.',
			'Tap **Add**. On iOS 26 and iPadOS 26 or later, the icon opens full screen like an app.'
		],
		stepGroups: [
			{
				label: 'On iPhone (Safari)',
				steps: [
					'Open the **Safari** app on your iPhone and go to the website.',
					'Tap **Share** in the toolbar. If your iPhone uses the default iOS 26+ Compact bar, tap **More** (•••) or **Page Menu** first, then tap **Share**.',
					'If **Add to Home Screen** is not in the list, tap **View More** to open the full list.',
					'Scroll down the list of options and tap **Add to Home Screen**.',
					'Make sure **Open as Web App** is turned on (Safari 26 and later turn it on by default).',
					'Tap **Add**.'
				]
			},
			{
				label: 'On iPad (Safari)',
				steps: [
					'Open the **Safari** app on your iPad and go to the website.',
					'Tap the **Share** button, then tap **View More** (or the **More** button on iPadOS 26).',
					'Tap **Add to Home Screen**.',
					'Turn on **Open as Web App**, then tap **Add**.'
				]
			}
		],
		verifyPoints: [
			'Look for the new icon on your **Home Screen**. Apple notes the icon appears only on the device where you add it.',
			'Tap the icon. The website opens in a standalone window without Safari tabs or address bar, and you can quit it like any other app.',
			'You can also search for the app name in **App Library**. MDN notes Home Screen web apps are searchable in App Library, but do not appear alongside App Store apps in **Settings**.'
		],
		removeGroups: [
			{
				label: 'Remove from iPhone or iPad',
				steps: [
					'Go to the **Home Screen** and touch and hold the web app icon.',
					'Tap **Remove App**, then tap **Delete App** (some iOS versions show **Delete Bookmark**).',
					'Tap **Delete** to confirm.'
				]
			}
		],
		removeNote:
			'Apple notes that choosing Remove from Home Screen moves regular apps to App Library without deleting them. For Safari Home Screen web apps, MDN notes that removing the icon from the Home Screen deletes the web app.',
		problems: [
			{
				title: 'Add to Home Screen is missing from the Share list',
				answer:
					'Scroll to the bottom of the Share sheet, tap **Edit Actions**, and add **Add to Home Screen** to your actions list.'
			},
			{
				title: 'The icon opens inside a normal Safari tab',
				answer:
					'Delete the icon and add the site again. Confirm **Open as Web App** is turned on before tapping **Add**.'
			},
			{
				title: 'You opened the link from Instagram, TikTok, or Facebook',
				answer:
					'In-app browsers inside social apps hide Safari controls. Open the page in **Safari** first, then add it to your Home Screen.'
			},
			{
				title: 'Using Brave, DuckDuckGo, or another browser on iPhone',
				answer:
					'Some iPhone browsers such as Brave and Arc do not include **Add to Home Screen**. Open the site in **Safari**, then tap Share → **Add to Home Screen**.'
			},
			{
				title: 'Using Chrome on iPhone or iPad instead of Safari',
				answer:
					'In Chrome on iPhone or iPad, tap **Share** to the right of the address bar, tap **Add to Home Screen**, edit the details if needed, and tap **Add**.'
			}
		],
		sources: [
			{
				title: 'Turn a website into an app in Safari on iPhone — Apple Support',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios',
				note: 'Page Menu / Share, Add to Home Screen, Edit Actions, Open as Web App.'
			},
			{
				title: 'Turn a website into an app in Safari on iPhone (iOS 26) — Apple Support',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/26/ios/26',
				note: 'iOS 26 More button before Share.'
			},
			{
				title: 'Turn a website into an app in Safari on iPad — Apple Support',
				url: 'https://support.apple.com/guide/ipad/open-as-web-app-ipad8f1f7a29/ipados',
				note: 'Share, View More (More on iPadOS 26), Add to Home Screen, Open as Web App.'
			},
			{
				title: 'Remove or delete apps from iPhone — Apple Support',
				url: 'https://support.apple.com/guide/iphone/remove-or-delete-apps-iph248b543ca/ios',
				note: 'Touch and hold, Remove App, Delete App, Delete, and Home Screen vs App Library for regular apps.'
			},
			{
				title: 'News from WWDC25: WebKit in Safari 26 beta — WebKit',
				url: 'https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/',
				note: 'Open as Web App enabled by default for every site added to Home Screen in Safari 26+.'
			},
			{
				title: 'Create shortcuts for websites in Chrome (iPhone & iPad) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DiOS&hl=en',
				note: 'Share > Add to Home Screen > Add in Chrome on iOS.'
			},
			{
				title: 'Browser web app installation concepts — MDN',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'App Library search, Settings exclusion, and iOS Home Screen removal behavior.'
			}
		]
	},
	{
		slug: 'android-chrome',
		icon: 'android',
		shortTitle: 'Android (Chrome)',
		cardTitle: 'Android (Chrome)',
		title: 'How to install a website as an app on Android (Chrome)',
		metaDescription:
			'Install any website as a web app in Google Chrome on Android using More > Install and create shortcut > Install, check it, and uninstall it.',
		cardSummary: 'Install a web app or Home screen shortcut in Google Chrome on Android phones and tablets.',
		covers: 'Android phones and tablets using Chrome',
		quickAction: 'More (⋮) → Install and create shortcut → Install',
		directAnswer:
			'Open the website in Chrome on Android, tap More (three dots) next to the address bar, tap Install and create shortcut, and tap Install. Chrome installs the web app to your Home screen and app launcher so it opens in its own window. On older Chrome versions, the menu option is labeled Add to Home screen.',
		quickSteps: [
			'Open the website in **Chrome** on Android.',
			'Tap **More (⋮)** next to the address bar.',
			'Tap **Install and create shortcut** (or **Add to Home screen** on older Chrome).',
			'Tap **Install** to add it to your Home screen and app drawer.'
		],
		stepGroups: [
			{
				label: 'Install a web app in Chrome on Android',
				steps: [
					'Open **Chrome** on your Android device and go to the website.',
					'To the right of the address bar, tap **More** (three vertical dots).',
					'Tap **Install and create shortcut** (older Chrome versions label this **Add to Home screen**).',
					'Tap **Install** (or **Install app**), then follow the on-screen instructions.'
				]
			},
			{
				label: 'Create a browser shortcut instead (optional)',
				steps: [
					'Tap **More** (three vertical dots) to the right of the address bar.',
					'Tap **Install and create shortcut** > **Create shortcut**.',
					'Keep or edit the name, then tap **Add**. Shortcuts with the Chrome logo open in Chrome.'
				]
			}
		],
		verifyPoints: [
			'Check your **Home screen** and **app launcher** for the new icon.',
			'On Android devices with Google Mobile Services, installed web apps appear in **Settings > Apps > See all apps** and open without Chrome’s address bar.',
			'If the icon shows a small Chrome badge, Chrome created a Home screen shortcut that opens in Chrome instead of a full WebAPK.'
		],
		removeGroups: [
			{
				label: 'Uninstall a web app on Android',
				steps: [
					'Open your Android device’s **Settings** app.',
					'Tap **Apps**, then tap **See all apps**.',
					'Tap the web app’s icon.',
					'Tap **Uninstall**.'
				]
			}
		],
		removeNote:
			'Plain Home screen shortcuts do not appear in Settings > Apps (per web.dev). Remove them directly from your Home screen.',
		problems: [
			{
				title: 'The menu says Add to Home screen instead of Install and create shortcut',
				answer:
					'Chrome updated the menu label across releases. Tap **Add to Home screen**, then choose **Install app** (or **Create shortcut**).'
			},
			{
				title: 'The icon has a Chrome badge and is not listed in Settings > Apps',
				answer:
					'Chrome creates a Home screen shortcut when a device lacks Google Mobile Services, when the WebAPK service is unavailable, or when you choose **Create shortcut**.'
			},
			{
				title: 'No automatic install prompt appeared when opening the site',
				answer:
					'Chrome does not show an automatic prompt on every visit. You can still install manually from **More > Install and create shortcut > Install**.'
			},
			{
				title: 'Chrome asks about an app name update',
				answer:
					'Chrome notifies you when an installed web app tries to change its name. Tap **OK** if you trust the change, or tap **Uninstall app > Uninstall > OK** if it looks suspicious.'
			}
		],
		sources: [
			{
				title: 'Use web apps (Android phone & tablet) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'More > Install and create shortcut > Install, uninstall via Settings > Apps > See all apps, and app name update alerts.'
			},
			{
				title: 'Create shortcuts for websites in Chrome (Android phone & tablet) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'Create shortcut > Add and Chrome-logo shortcut behavior.'
			},
			{
				title: 'How Chrome helps users install the apps they value — Chrome for Developers',
				url: 'https://developer.chrome.com/blog/how_chrome_helps_users_install_the_apps_they_value',
				note: 'Add to Home screen > Install app menu wording and manual app install.'
			},
			{
				title: 'Installation — web.dev',
				url: 'https://web.dev/learn/pwa/installation',
				note: 'Difference between WebAPK installs and Home screen shortcuts on Android.'
			}
		]
	},
	{
		slug: 'samsung-browser',
		icon: 'samsung',
		shortTitle: 'Samsung Browser',
		cardTitle: 'Samsung Browser',
		title: 'How to install a website as an app on Samsung Browser',
		metaDescription:
			'Install websites as apps in Samsung Browser on Galaxy and Android phones using the address bar plus icon or browser menu, and remove them.',
		cardSummary: 'Use the "+" install badge in the URL bar or the browser menu on Samsung Galaxy and Android.',
		covers: 'Samsung Galaxy and Android phones using Samsung Browser',
		quickAction: 'URL bar "+" icon or Menu → Add page to → Home screen',
		directAnswer:
			'Open the website in Samsung Browser (formerly Samsung Internet) and tap the "+" icon in the address bar when it appears, or open the browser menu and select Add page to > Home screen (older versions show Add shortcut on Home screen). On Samsung Galaxy phones and tablets, qualifying web apps install as standalone Android apps. On non-Samsung Android devices, Samsung Browser creates a Home screen shortcut.',
		quickSteps: [
			'Open the website in **Samsung Browser** (formerly Samsung Internet).',
			'Tap the **+** icon in the address bar when it appears — or open **Menu (≡) → Add page to → Home screen**.',
			'Tap **Add** to install it to your Home screen (and Apps screen on Galaxy devices).'
		],
		stepGroups: [
			{
				label: 'Using the address bar "+" icon (qualifying PWAs)',
				steps: [
					'Open **Samsung Browser** and go to the website.',
					'Look for the **+** (plus) icon in the URL bar. Samsung’s developer docs note that the browser shows this badge when it detects a qualifying Progressive Web App.',
					'Tap the **+** icon and confirm to add the web app to your Home screen.'
				]
			},
			{
				label: 'From the Samsung Browser menu (any website)',
				steps: [
					'Open **Samsung Browser** and go to the website.',
					'Open the Samsung Browser menu (three lines in the bottom corner).',
					'Select **Add page to** > **Home screen**, then tap **Add** to confirm. Older versions show **Add shortcut on Home screen** instead. (Samsung’s current written docs cover the URL bar **+** icon, install criteria, and Galaxy uninstall steps, but do not publish the current menu label; Samsung’s older developer docs name **Add shortcut on Home screen**.)'
				]
			}
		],
		verifyPoints: [
			'Look for the web app icon on your **Home screen**. On Samsung Galaxy devices, qualifying PWAs install as a WebAPK and also appear on your **Apps screen** and under **Settings > Apps**.',
			'Tap the icon. If the website’s manifest sets `display` to `standalone` or `fullscreen`, the app opens without the browser URL bar.',
			'On **Samsung DeX**, Samsung Browser adds the web app icon to your DeX desktop.'
		],
		removeGroups: [
			{
				label: 'Uninstall on a Samsung Galaxy phone or tablet',
				steps: [
					'From a Home screen, swipe up or down to open the **Apps screen**.',
					'Touch and hold the web app icon.',
					'Tap **Uninstall** and confirm if prompted.'
				]
			}
		],
		removeNote:
			'Samsung US Support documents uninstalling apps from the Apps screen. Plain Home screen shortcuts that do not appear on the Apps screen can be removed directly from the Home screen.',
		problems: [
			{
				title: 'The "+" icon does not appear in the URL bar',
				answer:
					'Samsung’s ambient badging docs list these requirements for the **+** icon: HTTPS, a registered Service Worker, and a manifest with a name, start URL, an icon at least 144×144 px, and `standalone` or `fullscreen` display (and note criteria may change in newer versions). Use the browser menu to add other sites.'
			},
			{
				title: 'The app is not listed in the Apps screen or Settings > Apps',
				answer:
					'According to web.dev, Samsung Browser mints full WebAPKs only on Samsung-manufactured devices. On other Android phones, or for non-PWA sites, it creates a Home screen shortcut instead.'
			},
			{
				title: 'The site opened inside Instagram, TikTok, or Facebook',
				answer:
					'In-app browsers do not show Samsung Browser’s URL bar badge or menu. Open the link in Samsung Browser first.'
			}
		],
		sources: [
			{
				title: 'Samsung Browser for Android — Samsung Developer',
				url: 'https://developer.samsung.com/browser/android/overview.html',
				note: 'Official product name, URL bar "+" indication badge, and shortcut promotion banner.'
			},
			{
				title: 'Progressive Web Apps — Samsung Developer Hub (legacy docs)',
				url: 'https://samsunginternet.github.io/docs/progressive-web-apps',
				note: 'Legacy menu option "Add shortcut on Home screen", URL bar plus icon, standalone display, and Samsung DeX.'
			},
			{
				title: 'Ambient Badging — Samsung Developer Hub (legacy docs)',
				url: 'https://samsunginternet.github.io/docs/ambient-badging',
				note: 'Criteria for the "+" symbol to appear in the URL bar.'
			},
			{
				title: 'Manage apps on your Galaxy phone or tablet — Samsung US Support',
				url: 'https://www.samsung.com/us/support/answer/ANS10001912/',
				note: 'Swipe to Apps screen, touch and hold app, tap Uninstall.'
			},
			{
				title: 'Installation — web.dev',
				url: 'https://web.dev/learn/pwa/installation',
				note: 'WebAPK support on Samsung devices vs shortcuts on non-Samsung devices.'
			}
		]
	},
	{
		slug: 'macos-safari',
		icon: 'mac',
		shortTitle: 'Mac (Safari)',
		cardTitle: 'Mac (Safari)',
		title: 'How to install a website as an app on Mac (Safari)',
		metaDescription:
			'Turn any webpage into a Mac web app in Safari with File > Add to Dock, check Spotlight and Dock, and delete it from your home Applications folder.',
		cardSummary: 'Save any webpage to your Mac Dock using Safari’s File > Add to Dock on macOS Sonoma 14 or later.',
		covers: 'Mac computers using Safari',
		quickAction: 'File → Add to Dock (or Share → Add to Dock)',
		directAnswer:
			'Open the webpage in Safari on your Mac, choose File > Add to Dock from the menu bar (or click Share > Add to Dock), enter a name, and click Add. Safari saves the web app in your home folder’s Applications folder and adds it to your Dock. Each Safari web app runs independently with its own window and cookies.',
		quickSteps: [
			'Open the webpage in **Safari** on macOS Sonoma 14 or later.',
			'Click **File → Add to Dock** (or **Share → Add to Dock**).',
			'Name the app and click **Add** — it opens in its own Dock window with separate cookies.'
		],
		stepGroups: [
			{
				label: 'Create a web app in Safari on Mac',
				steps: [
					'Open **Safari** on your Mac and go to the webpage you want to use as a web app.',
					'In the menu bar, choose **File > Add to Dock**. You can also click the **Share** button in the Safari toolbar and choose **Add to Dock**.',
					'Type the name you want for the web app, then click **Add**.'
				]
			}
		],
		verifyPoints: [
			'Check your **Dock** for the new icon, or search for the app name in **Spotlight**.',
			'Open the web app. It runs in its own window with a streamlined toolbar (back, forward, Share, and Safari extension buttons) instead of full Safari tabs.',
			'You can change its name, URL, or icon later by opening the web app, clicking the app’s name in the menu bar, and choosing **Settings**.'
		],
		removeGroups: [
			{
				label: 'Delete a Safari web app on Mac',
				steps: [
					'Open **Finder** on your Mac.',
					'In the menu bar, choose **Go > Home**.',
					'Open the **Applications** folder inside your home folder.',
					'Drag the web app to the **Trash**.'
				]
			}
		],
		removeNote:
			'Safari saves web apps in the Applications folder inside your home folder, not the system-wide Applications folder.',
		problems: [
			{
				title: 'Add to Dock is not in the File or Share menu',
				answer:
					'Safari web apps require **macOS Sonoma 14 or later**. On older macOS releases, install the site with Chrome or Microsoft Edge instead.'
			},
			{
				title: 'You have to sign in again inside the web app',
				answer:
					'Apple states that Safari web apps run independently of Safari and share no browsing history, cookies, website data, or settings with Safari.'
			},
			{
				title: 'You need full Safari tabs or bookmarks for that page',
				answer: 'Click the **Share** button in the web app toolbar and choose **Open in Safari**.'
			},
			{
				title: 'Dragging the icon off the Dock did not delete the app',
				answer: 'Open **Finder**, choose **Go > Home**, open **Applications**, and drag the web app to the **Trash**.'
			}
		],
		sources: [
			{
				title: 'Use Safari web apps on Mac — Apple Support',
				url: 'https://support.apple.com/en-us/104996',
				note: 'macOS Sonoma 14+ requirement, File > Add to Dock, Share > Add to Dock, Settings, independent cookies, and deletion from home Applications folder.'
			},
			{
				title: 'Browser web app installation concepts — MDN',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'macOS 14+ Safari support alongside other desktop browsers.'
			}
		]
	},
	{
		slug: 'windows-mac-chrome-edge',
		icon: 'desktop',
		shortTitle: 'Windows & Mac (Chrome, Edge & Windows Firefox)',
		cardTitle: 'Windows & Mac (Chrome, Edge & Windows Firefox)',
		title: 'Install web apps: Chrome & Edge (Windows/Mac), Firefox (Windows)',
		metaDescription:
			'Install any website as a desktop app in Chrome or Edge on Windows and Mac, or in Firefox on Windows only (143+). Includes verification and uninstall steps.',
		cardSummary:
			'Install any site as a desktop app in Chrome or Edge on Windows and Mac, or in Firefox on Windows only.',
		covers: 'Windows and Mac (Chrome or Edge), plus Firefox on Windows only',
		quickAction: 'Address bar Install / web apps button or browser menu → Install as app',
		directAnswer:
			'In Chrome, click the Install icon in the address bar or choose More > Cast, save, and share > Install page as app. In Microsoft Edge, click the App available icon in the address bar or choose Settings and more (…) > More tools > Apps > Install this site as an app. In Firefox on Windows (version 143+, or 150+ from the Microsoft Store), click the web apps button (Add tab to taskbar) in the address bar. Chrome and Edge apps can be managed at chrome://apps or edge://apps.',
		quickSteps: [
			'**Chrome:** Click the address bar **Install** icon, or **More (⋮) → Cast, save, and share → Install page as app**.',
			'**Edge:** Click **App available** in the address bar, or **… → More tools → Apps → Install this site as an app**.',
			'**Firefox (Windows 143+):** Click **Add tab to taskbar** in the address bar.',
			'Manage installed apps anytime at `chrome://apps` or `edge://apps`.'
		],
		stepGroups: [
			{
				label: 'Google Chrome (Windows and Mac)',
				steps: [
					'Open **Chrome** on your computer and go to the website.',
					'If an **Install** icon appears at the right side of the address bar, select **Install**.',
					'If no address bar icon appears, select **More** (three dots) at the top right, then choose **Cast, save, and share > Install page as app…**.',
					'Follow the on-screen instructions to finish installing.'
				]
			},
			{
				label: 'Microsoft Edge (Windows and Mac)',
				steps: [
					'Open **Microsoft Edge** and go to the website.',
					'If the site is an installable PWA, click the **App available** icon in the address bar, then click **Install**.',
					'To install any other website, select **Settings and more (…)** in the top-right corner, then choose **More tools > Apps > Install this site as an app**.'
				]
			},
			{
				label: 'Firefox (Windows 143+)',
				steps: [
					'Open **Firefox** on Windows (version 143 or later, or 150 or later for Microsoft Store installs) and go to the website in a regular (non-private) window.',
					'Click the **web apps** button (**Add tab to taskbar**) in the address bar.',
					'Firefox installs the site, adds it to your Windows taskbar and **Start** menu, and may prompt you to pin it—click **Yes** to keep it pinned.'
				]
			}
		],
		verifyPoints: [
			'The website opens in its own standalone app window.',
			'In **Chrome**, open `chrome://apps` in the address bar to view, launch, or configure **Launch at startup** for your installed web apps.',
			'In **Microsoft Edge**, open `edge://apps` to see your installed apps, pin them (**Pin to taskbar**, **Pin to Start**, **Create Desktop shortcut**), or turn on **Auto-start on device login**.',
			'On Windows, installed Edge PWAs appear in the **Start** menu, **Taskbar**, and **Alt+Tab** switcher.',
			'In **Firefox on Windows**, the web app opens in its own simplified window and appears on your Windows **taskbar** and in the **Start** menu (typically in the **Firefox Web Apps** folder).'
		],
		removeGroups: [
			{
				label: 'Uninstall from Google Chrome',
				steps: [
					'Open the installed web app window.',
					'At the top right of the app window, select **More** (three dots).',
					'Select **Uninstall [app name]** > **Remove**.',
					'To clear stored site data too, select **"Also delete data from Chrome"** before removing. You can also manage apps at `chrome://apps`.'
				]
			},
			{
				label: 'Uninstall from Microsoft Edge',
				steps: [
					'Open Microsoft Edge and go to `edge://apps`.',
					'Select **Details** on the app card.',
					'Select **Uninstall**, choose whether to delete app history and data, then select **Uninstall** to confirm.'
				]
			},
			{
				label: 'Uninstall from Firefox (Windows)',
				steps: [
					'Open the web app window in Firefox.',
					'Click the **web apps** button (**Remove tab from taskbar**) in the web app’s address bar to move the tab back into Firefox.',
					'Moving the last open window for that site uninstalls the web app and unpins it from the taskbar.'
				]
			}
		],
		removeNote:
			'On Windows, Microsoft Edge PWAs can also be uninstalled from Settings > Add or remove programs. In Firefox on Windows, unpinning a web app from the taskbar does not remove its Start menu shortcut; use the web apps button (Remove tab from taskbar) to uninstall it.',
		problems: [
			{
				title: 'There is no Install or App available icon in the address bar',
				answer:
					'The address bar icon appears only when a website meets PWA installability criteria. Use **More > Cast, save, and share > Install page as app…** in Chrome or **Settings and more (…) > More tools > Apps > Install this site as an app** in Edge to install any site manually.'
			},
			{
				title: 'I installed the site in Chrome, but Edge still asks to install it',
				answer:
					'MDN notes that installed PWAs belong to the browser that installed them. Installing the same site in Chrome and Edge creates two separate copies that do not share cookies or login state.'
			},
			{
				title: 'I want a plain shortcut that opens in a browser tab in Chrome',
				answer:
					'In Chrome, select **More > Cast, save, and share > Create shortcut…**, edit the name if needed, and select **Create**.'
			},
			{
				title: 'Using Firefox on Windows, Mac, or Linux',
				answer:
					'On **Windows**, Firefox 143+ (150+ for Microsoft Store installs) lets you pin any site to your taskbar as a web app in regular (non-private) windows: click the **web apps** button (**Add tab to taskbar**) in the address bar, click **Yes** if prompted to pin it, and click **Remove tab from taskbar** in the web app’s address bar to move it back and uninstall it. On **macOS**, Firefox does not currently support web apps—use Safari, Chrome, or Microsoft Edge for built-in installation (or a third-party extension if staying in Firefox). On **Linux**, Firefox Help states web apps are Windows-only; Firefox Source Docs note Linux support exists behind `browser.taskbarTabs.enabled` and is disabled by default, so use Chrome or Microsoft Edge for built-in installation.'
			}
		],
		sources: [
			{
				title: 'Use web apps (Computer) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DDesktop&hl=en',
				note: 'Install icon, More > Cast, save, and share > Install page as app, uninstall flow, and chrome://apps.'
			},
			{
				title: 'Create shortcuts for websites in Chrome (Computer) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DDesktop&hl=en',
				note: 'More > Cast, save, and share > Create shortcut > Create.'
			},
			{
				title: 'Install, manage, or uninstall apps in Microsoft Edge — Microsoft Support',
				url: 'https://support.microsoft.com/en-us/edge/install-manage-or-uninstall-apps-in-microsoft-edge',
				note: 'Settings and more > More tools > Apps > Install this site as an app, edge://apps, pinning, and uninstall.'
			},
			{
				title: 'Use Progressive Web Apps (PWAs) in Microsoft Edge — Microsoft Learn',
				url: 'https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/ux',
				note: 'App available address bar icon, Windows Start/Taskbar/Alt+Tab integration, and Add or remove programs.'
			},
			{
				title: 'Use web apps in Firefox for Windows — Firefox Help',
				url: 'https://support.mozilla.org/en-US/kb/web-apps-firefox-windows',
				note: 'Firefox 143+ (150+ Microsoft Store) on Windows, address bar web apps button, taskbar pin prompt, Start menu shortcut, uninstall, and no macOS/Linux support.'
			},
			{
				title: 'Web Apps in Firefox — Firefox Source Docs',
				url: 'https://firefox-source-docs.mozilla.org/browser/components/taskbartabs/docs/index.html',
				note: 'Exact button labels (Add tab to taskbar / Remove tab from taskbar), Windows enabled by default, Linux disabled by default (browser.taskbarTabs.enabled), and macOS unsupported.'
			},
			{
				title: 'Firefox 143.0 Release Notes — Mozilla',
				url: 'https://www.firefox.com/en-US/firefox/143.0/releasenotes/',
				note: 'Introduced Windows taskbar web apps in Firefox 143.'
			},
			{
				title: 'Browser web app installation concepts — MDN',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'Per-browser app isolation (separate browser installs do not share cookies or data).'
			}
		]
	},
	{
		slug: 'in-app-browsers',
		icon: 'inapp',
		shortTitle: 'Instagram, TikTok & in-app browsers',
		cardTitle: 'Inside Instagram, TikTok & other apps',
		title: 'How to install a website opened inside Instagram, TikTok, or Facebook',
		metaDescription:
			'Open a website from Instagram, Facebook, or TikTok in Safari, Chrome, or Samsung Browser so you can install it to your Home Screen.',
		cardSummary:
			'Leave the in-app browser in Instagram, Facebook, or TikTok so your real browser can install the site.',
		covers: 'Links opened inside Instagram, Facebook, TikTok, and similar apps',
		quickAction:
			'Instagram/Facebook: More → Open in external browser. TikTok: copy link into Safari, Chrome, or Samsung Browser.',
		directAnswer:
			'Links tapped inside Instagram, Facebook, or TikTok open in a built-in in-app browser that hides your phone’s Add to Home Screen and Install controls. In Instagram and Facebook, open the top-right More menu and tap Open in external browser. In TikTok—or any app without an external browser menu option—copy the link, open Safari, Chrome, or Samsung Browser, paste the address, and install the website from there.',
		quickSteps: [
			'**Instagram & Facebook:** Tap **•••** (top right) → **Open in external browser**.',
			'**TikTok & other apps:** Copy the link and paste it into **Safari**, **Chrome**, or **Samsung Browser**.',
			'Once the page opens in your real browser, install it to your Home Screen as usual.'
		],
		stepGroups: [
			{
				label: 'From Instagram or Facebook (documented by Meta)',
				steps: [
					'Tap the link in a post, Story, Reel, ad, or message so it opens in the in-app browser.',
					'Tap **More** (three dots) in the top-right corner.',
					'Tap **Open in external browser** to open the site in your phone’s default browser (Safari, Chrome, or Samsung Browser).',
					'Once the site loads in your full browser, follow the install steps for iPhone/iPad, Android Chrome, or Samsung Browser.'
				]
			},
			{
				label: 'From TikTok and other apps',
				steps: [
					'Copy the website link from the TikTok profile or in-app browser.',
					'Open **Safari**, **Chrome**, or **Samsung Browser** on your phone.',
					'Paste the address into the address bar, load the page, and follow the install steps for that browser.',
					'If TikTok shows a prompt to open the page in your device’s web browser, you can tap that instead. (TikTok’s Help Center notes that profile links open in its in-app browser and may prompt you to open in your device’s web browser, but does not document a menu item for opening an external browser.)'
				]
			}
		],
		verifyPoints: [
			'Confirm you left the social app: you should see your normal browser toolbar (**Share** / **Page Menu** in Safari, **More** three dots in Chrome, or the **+** / menu bar in Samsung Browser).',
			'After following your browser’s install steps, the website’s icon appears on your **Home Screen** and opens without launching Instagram, Facebook, or TikTok.'
		],
		removeGroups: [
			{
				label: 'Remove the app after installing it',
				steps: [
					'**iPhone and iPad (Safari):** Touch and hold the icon on the **Home Screen**, tap **Remove App > Delete App > Delete**.',
					'**Android (Chrome):** Open **Settings > Apps > See all apps**, tap the web app, and tap **Uninstall**.',
					'**Samsung Galaxy (Samsung Browser):** Open the **Apps screen**, touch and hold the icon, and tap **Uninstall**.'
				]
			}
		],
		removeNote:
			'Opening a link in your external browser installs nothing by itself. Remove the web app using the browser you installed it from.',
		problems: [
			{
				title: 'Why is Add to Home Screen or Install missing inside social apps?',
				answer:
					'Instagram, Facebook, and TikTok open links inside an in-app browser so you stay inside their app. Full browser installation controls live in Safari, Chrome, and Samsung Browser.'
			},
			{
				title: 'Open in external browser opens the wrong browser on Android',
				answer:
					'Change your default browser in Android **Settings > Apps > Choose default apps** (on Samsung Galaxy), or copy the link and paste it into Chrome or Samsung Browser.'
			},
			{
				title: 'I had to sign in again after opening in Safari or Chrome',
				answer:
					'In-app browsers do not share cookies or logins with your device’s main browser. Sign in once in Safari, Chrome, or Samsung Browser before installing.'
			}
		],
		sources: [
			{
				title: 'About in-app browsing on Instagram — Instagram Help Center',
				url: 'https://help.instagram.com/1076828371437103',
				note: 'Documented steps: tap More in the top right, then Open in external browser.'
			},
			{
				title: 'About in-app browsing on Facebook — Facebook Help Center',
				url: 'https://www.facebook.com/help/1601749424720842',
				note: 'Documented steps: tap More in the top right, then Open in external browser.'
			},
			{
				title: 'Adding a website link to your profile — TikTok Support',
				url: 'https://www.tiktok.com/support/faq_detail?id=7581821550328896012',
				note: 'Notes profile links open in TikTok’s in-app browser and may show a prompt to open in your device’s web browser (no external-browser menu item is documented).'
			},
			{
				title: 'Turn a website into an app in Safari on iPhone — Apple Support',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios',
				note: 'Install steps once opened in Safari.'
			},
			{
				title: 'Use web apps (Android phone & tablet) — Google Chrome Help',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'Install and uninstall steps once opened in Chrome.'
			},
			{
				title: 'Manage apps on your Galaxy phone or tablet — Samsung US Support',
				url: 'https://www.samsung.com/us/support/answer/ANS10001912/',
				note: 'Default browser settings and Galaxy uninstall steps.'
			}
		]
	}
]

/**
 * Look up a guide by its URL slug.
 * @param {string} slug
 * @returns {Guide | undefined}
 */
export function getGuideBySlug(slug) {
	return GUIDES.find((guide) => guide.slug === slug)
}

/**
 * Return all guides except the current one.
 * @param {string} slug
 * @returns {Guide[]}
 */
export function getRelatedGuides(slug) {
	return GUIDES.filter((guide) => guide.slug !== slug)
}

/**
 * Map a detected browser/device (from `detectDevice`) to the matching guide pointer.
 * Returns null when the device is unknown (e.g. SSR default).
 * @param {{ os: string, browser: string, isWebView: boolean }} device
 * @returns {{ guide: Guide, label: string } | null}
 */
export function matchGuideForDevice(device) {
	if (!device) return null

	if (device.isWebView) {
		const guide = getGuideBySlug('in-app-browsers')
		return guide ? { guide, label: 'Opened inside an app?' } : null
	}

	if (device.os === 'ios') {
		const guide = getGuideBySlug('ios-safari')
		return guide ? { guide, label: 'On iPhone or iPad?' } : null
	}

	if (device.os === 'android' && device.browser === 'samsung') {
		const guide = getGuideBySlug('samsung-browser')
		return guide ? { guide, label: 'Using Samsung Browser?' } : null
	}

	if (device.os === 'android') {
		const guide = getGuideBySlug('android-chrome')
		return guide ? { guide, label: 'On Android?' } : null
	}

	if (device.os === 'macos' && device.browser === 'safari') {
		const guide = getGuideBySlug('macos-safari')
		return guide ? { guide, label: 'Using Safari on Mac?' } : null
	}

	if (device.os === 'macos' || device.os === 'windows' || device.os === 'linux') {
		const guide = getGuideBySlug('windows-mac-chrome-edge')
		const label =
			device.os === 'windows'
				? 'On Windows?'
				: device.os === 'macos'
					? device.browser === 'chrome' || device.browser === 'edge'
						? 'Using Chrome or Edge on Mac?'
						: 'On Mac?'
					: 'On desktop?'
		return guide ? { guide, label } : null
	}

	return null
}

/**
 * Split a step/text string containing **bold** and `code` markers into plain segments.
 * Avoids raw HTML injection while keeping guide copy readable in plain data.
 * @param {string} text
 * @returns {Array<{ kind: 'text' | 'strong' | 'code', value: string }>}
 */
export function parseInlineFormatting(text) {
	/** @type {Array<{ kind: 'text' | 'strong' | 'code', value: string }>} */
	const tokens = []
	const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g
	let lastIndex = 0
	let match

	while ((match = pattern.exec(text)) !== null) {
		if (match.index > lastIndex) {
			tokens.push({ kind: 'text', value: text.slice(lastIndex, match.index) })
		}
		if (match[1] !== undefined) {
			tokens.push({ kind: 'strong', value: match[1] })
		} else if (match[2] !== undefined) {
			tokens.push({ kind: 'code', value: match[2] })
		}
		lastIndex = pattern.lastIndex
	}

	if (lastIndex < text.length) {
		tokens.push({ kind: 'text', value: text.slice(lastIndex) })
	}

	return tokens
}

/**
 * Build Google-documented BreadcrumbList JSON-LD for /guides.
 * (HowTo and FAQPage are omitted because Google no longer supports them.)
 */
export function buildGuidesHubStructuredData() {
	return JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
			{ '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_ORIGIN}/guides` }
		]
	}).replace(/</g, '\\u003c')
}

/**
 * Build Google-documented Article + BreadcrumbList JSON-LD for /guides/[slug].
 * Every property reflects visible page content. HowTo and FAQPage are omitted
 * because Google retired both rich result types.
 * @param {Guide} guide
 * @param {string} imageUrl
 */
export function buildGuideStructuredData(guide, imageUrl) {
	const pageUrl = `${SITE_ORIGIN}/guides/${guide.slug}`

	return JSON.stringify([
		{
			'@context': 'https://schema.org',
			'@type': 'Article',
			headline: guide.title,
			description: guide.metaDescription,
			image: [imageUrl],
			datePublished: GUIDES_LAST_VERIFIED_ISO,
			dateModified: GUIDES_LAST_VERIFIED_ISO,
			author: [
				{
					'@type': 'Organization',
					name: 'Install PWA',
					url: `${SITE_ORIGIN}/`
				}
			],
			mainEntityOfPage: pageUrl
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: [
				{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
				{ '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_ORIGIN}/guides` },
				{ '@type': 'ListItem', position: 3, name: guide.shortTitle, item: pageUrl }
			]
		}
	]).replace(/</g, '\\u003c')
}

export const TITLE_SUFFIX = ' – Install PWA'
export const MAX_SUFFIXED_TITLE_LENGTH = 60

/**
 * Omit the site-name suffix when a guide title plus " – Install PWA" exceeds 60 characters.
 * @param {string} title
 */
export function shouldOmitTitleSuffix(title) {
	return `${title}${TITLE_SUFFIX}`.length > MAX_SUFFIXED_TITLE_LENGTH
}

/**
 * @typedef {'youtube' | 'instagram' | 'spotify' | 'telegram' | 'whatsapp' | 'pinterest' | 'starbucks' | 'reddit'} SiteBadgeIcon
 * @typedef {{ domain: string, name: string, icon: SiteBadgeIcon }} PopularSite
 */

/** @type {PopularSite[]} */
export const POPULAR_SITES = [
	{ domain: 'youtube.com', name: 'YouTube', icon: 'youtube' },
	{ domain: 'instagram.com', name: 'Instagram', icon: 'instagram' },
	{ domain: 'open.spotify.com', name: 'Spotify', icon: 'spotify' },
	{ domain: 'web.telegram.org', name: 'Telegram', icon: 'telegram' },
	{ domain: 'web.whatsapp.com', name: 'WhatsApp', icon: 'whatsapp' },
	{ domain: 'pinterest.com', name: 'Pinterest', icon: 'pinterest' },
	{ domain: 'starbucks.com', name: 'Starbucks', icon: 'starbucks' },
	{ domain: 'reddit.com', name: 'Reddit', icon: 'reddit' }
]

export const POPULAR_GUIDE_DOMAINS = POPULAR_SITES.map((site) => site.domain)
