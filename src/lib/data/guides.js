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
		covers: 'iOS 26–27 and iPadOS 26–27 (Safari); includes Bottom/Top tab bar layout',
		quickAction: 'Share → Add to Home Screen → Open as Web App',
		directAnswer:
			'Open the website in Safari, open Share, tap Add to Home Screen, keep Open as Web App turned on, and tap Add. Safari places an icon on your Home Screen that opens the website in its own app window without browser toolbars. This works for any website on iPhone and iPad.',
		stepGroups: [
			{
				label: 'On iPhone (Safari)',
				steps: [
					'Open the **Safari** app on your iPhone and go to the website.',
					'Tap the **Page Menu** button (or the **More** button on iOS 26), then tap **Share**. If your Safari Tabs layout is set to Bottom or Top, tap the **Share** button directly.',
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
			'Search for the app name in **App Library** if you moved it. MDN notes Home Screen web apps do not appear alongside App Store apps in **Settings**.'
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
			'Removing an app icon from the Home Screen without deleting it moves regular apps to App Library. For Home Screen web apps, MDN notes removing the icon from the Home Screen deletes the web app.',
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
				title: 'Using Chrome on iPhone or iPad instead of Safari',
				answer:
					'In Chrome on iPhone or iPad, tap **Share** to the right of the address bar, tap **Add to Home Screen**, edit the details if needed, and tap **Add**.'
			}
		],
		sources: [
			{
				title: 'Apple Support — Turn a website into an app in Safari on iPhone',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios',
				note: 'Page Menu / Share, Add to Home Screen, Edit Actions, Open as Web App.'
			},
			{
				title: 'Apple Support — Turn a website into an app in Safari on iPhone (iOS 26)',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/26/ios/26',
				note: 'iOS 26 More button before Share.'
			},
			{
				title: 'Apple Support — Turn a website into an app in Safari on iPad',
				url: 'https://support.apple.com/guide/ipad/ipad8f1f7a29/ipados',
				note: 'Share, View More, Add to Home Screen, Open as Web App.'
			},
			{
				title: 'Apple Support — Remove or delete apps from iPhone',
				url: 'https://support.apple.com/guide/iphone/remove-or-delete-apps-iph248b543ca/ios',
				note: 'Touch and hold, Remove App, Delete App, Delete.'
			},
			{
				title: 'WebKit — News from WWDC25: Safari 26 beta',
				url: 'https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/',
				note: 'Open as Web App enabled by default for sites added to Home Screen in Safari 26+.'
			},
			{
				title: 'Google Chrome Help — Create shortcuts on iPhone and iPad',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DiOS&hl=en',
				note: 'Share > Add to Home Screen > Add in Chrome on iOS.'
			},
			{
				title: 'MDN — Installing and uninstalling web apps',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'App Library search and iOS removal behavior.'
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
		covers: 'Android phones and tablets with Google Chrome',
		quickAction: 'More (⋮) → Install and create shortcut → Install',
		directAnswer:
			'Open the website in Chrome on Android, tap More (three dots) next to the address bar, tap Install and create shortcut, and tap Install. Chrome installs the web app to your Home screen and app launcher so it opens in its own window. On older Chrome versions, the menu option is labeled Add to Home screen.',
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
					'Chrome shows an automatic prompt only when a site meets installability criteria and you have engaged with it. You can still install manually from **More > Install and create shortcut > Install**.'
			},
			{
				title: 'Chrome asks about an app name update',
				answer:
					'Chrome notifies you when an installed web app tries to change its name. Tap **OK** if you trust the change, or tap **Uninstall app > Uninstall > OK** if it looks suspicious.'
			}
		],
		sources: [
			{
				title: 'Google Chrome Help — Use web apps (Android)',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'More > Install and create shortcut > Install, uninstall via Settings > Apps > See all apps, and app name update alerts.'
			},
			{
				title: 'Google Chrome Help — Create shortcuts for websites in Chrome (Android)',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'Create shortcut > Add and Chrome-logo shortcut behavior.'
			},
			{
				title: 'Chrome for Developers — How Chrome helps users install the apps they value',
				url: 'https://developer.chrome.com/blog/how_chrome_helps_users_install_the_apps_they_value',
				note: 'Add to Home screen > Install app menu wording and manual app install.'
			},
			{
				title: 'web.dev — Learn PWA: Installation',
				url: 'https://web.dev/learn/pwa/installation',
				note: 'Difference between WebAPK installs and Home screen shortcuts on Android.'
			}
		]
	},
	{
		slug: 'samsung-internet',
		icon: 'samsung',
		shortTitle: 'Samsung Internet',
		cardTitle: 'Samsung Internet',
		title: 'How to install a website as an app on Samsung Internet',
		metaDescription:
			'Install websites as apps in Samsung Internet on Galaxy and Android phones using the address bar plus icon or browser menu, and remove them.',
		cardSummary: 'Use the "+" install badge in the URL bar or the browser menu on Samsung Galaxy and Android.',
		covers: 'Samsung Internet for Android (Samsung Galaxy and other Android devices)',
		quickAction: 'URL bar "+" icon or Menu → Add shortcut on Home screen',
		directAnswer:
			'Open the website in Samsung Internet and tap the "+" icon in the address bar when it appears, or open the browser menu and select Add shortcut on Home screen. On Samsung Galaxy phones and tablets, qualifying web apps install as standalone Android apps. On non-Samsung Android devices, Samsung Internet creates a Home screen shortcut.',
		stepGroups: [
			{
				label: 'Using the address bar "+" icon (qualifying PWAs)',
				steps: [
					'Open **Samsung Internet** and go to the website.',
					'Look for the **+** (plus) icon in the URL bar. Samsung Internet shows this badge when it detects a Progressive Web App.',
					'Tap the **+** icon and confirm to add the web app to your Home screen.'
				]
			},
			{
				label: 'From the Samsung Internet menu (any website)',
				steps: [
					'Open **Samsung Internet** and go to the website.',
					'Open the Samsung Internet browser menu.',
					'Choose **Add shortcut on Home screen** and confirm. (Samsung’s public developer docs use this label; newer One UI builds may group Home screen under an add-page option.)'
				]
			}
		],
		verifyPoints: [
			'Look for the web app icon on your **Home screen**. On Samsung Galaxy devices, qualifying PWAs install as a WebAPK and also appear on your **Apps screen** and under **Settings > Apps**.',
			'Tap the icon. If the website’s manifest sets `display` to `standalone` or `fullscreen`, the app opens without the browser URL bar.',
			'On **Samsung DeX**, Samsung Internet adds the web app icon to your DeX desktop.'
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
			'Touching and holding an app on the Home screen and tapping Remove only removes it from the Home screen while leaving it on the Apps screen. For a plain shortcut that does not appear on the Apps screen, touch and hold it on the Home screen and tap Remove.',
		problems: [
			{
				title: 'The "+" icon does not appear in the URL bar',
				answer:
					'Samsung’s ambient badging docs state the **+** icon appears only when the site uses HTTPS, registers a Service Worker, and has a manifest with a name, start URL, an icon at least 144×144 px, and `standalone` or `fullscreen` display. Use the browser menu to add other sites.'
			},
			{
				title: 'The app is not listed in the Apps screen or Settings > Apps',
				answer:
					'According to web.dev, Samsung Internet mints full WebAPKs only on Samsung-manufactured devices. On other Android phones, or for non-PWA sites, it creates a Home screen shortcut instead.'
			},
			{
				title: 'The site opened inside Instagram, TikTok, or Facebook',
				answer:
					'In-app browsers do not show Samsung Internet’s URL bar badge or menu. Open the link in Samsung Internet first.'
			}
		],
		sources: [
			{
				title: 'Samsung Developer — Samsung Internet for Android Overview',
				url: 'https://developer.samsung.com/internet/android/overview.html',
				note: 'Progressive Web App "+" indication badge in URL bar and shortcut promotion banner.'
			},
			{
				title: 'Samsung Internet Developer Hub — Progressive Web Apps',
				url: 'https://samsunginternet.github.io/docs/progressive-web-apps',
				note: 'Menu option "Add shortcut on Home screen", URL bar plus icon, and Samsung DeX.'
			},
			{
				title: 'Samsung Internet Developer Hub — Ambient Badging',
				url: 'https://samsunginternet.github.io/docs/ambient-badging',
				note: 'Criteria for the "+" symbol to appear in the URL bar.'
			},
			{
				title: 'Samsung US Support — Manage apps on your Galaxy phone or tablet',
				url: 'https://www.samsung.com/us/support/answer/ANS10001912',
				note: 'Swipe to Apps screen, touch and hold app, tap Uninstall.'
			},
			{
				title: 'web.dev — Learn PWA: Installation',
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
		covers: 'macOS Sonoma 14 or later (including macOS 26) with Safari',
		quickAction: 'File → Add to Dock (or Share → Add to Dock)',
		directAnswer:
			'Open the webpage in Safari on your Mac, choose File > Add to Dock from the menu bar (or click Share > Add to Dock), enter a name, and click Add. Safari saves the web app in your home folder’s Applications folder and adds it to your Dock. Each Safari web app runs independently with its own window and cookies.',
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
				title: 'Apple Support — Use Safari web apps on Mac',
				url: 'https://support.apple.com/en-us/104996',
				note: 'macOS Sonoma 14+ requirement, File > Add to Dock, Share > Add to Dock, Settings, independent cookies, and deletion from home Applications folder.'
			},
			{
				title: 'MDN — Installing and uninstalling web apps',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'macOS 14+ Safari support alongside other desktop browsers.'
			}
		]
	},
	{
		slug: 'windows-mac-chrome-edge',
		icon: 'desktop',
		shortTitle: 'Windows & Mac (Chrome & Edge)',
		cardTitle: 'Windows & Mac (Chrome & Edge)',
		title: 'How to install a website as an app on Windows and Mac (Chrome and Edge)',
		metaDescription:
			'Install any website as a desktop app in Google Chrome or Microsoft Edge on Windows and Mac, manage apps at chrome://apps or edge://apps, and uninstall them.',
		cardSummary: 'Install any site as a desktop app using Chrome or Microsoft Edge on Windows and macOS.',
		covers: 'Windows and macOS with Google Chrome or Microsoft Edge',
		quickAction: 'Address bar Install icon or browser menu → Install as app',
		directAnswer:
			'In Chrome, click the Install icon in the address bar or choose More > Cast, save, and share > Install page as app. In Microsoft Edge, click the App available icon in the address bar or choose Settings and more (…) > More tools > Apps > Install this site as an app. Both browsers open the website in its own window and let you manage installed apps at chrome://apps or edge://apps.',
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
			}
		],
		verifyPoints: [
			'The website opens in its own standalone app window.',
			'In **Chrome**, open `chrome://apps` in the address bar to view, launch, or configure **Launch at startup** for your installed web apps.',
			'In **Microsoft Edge**, open `edge://apps` to see your installed apps, pin them (**Pin to taskbar**, **Pin to Start**, **Create Desktop shortcut**), or turn on **Auto-start on device login**.',
			'On Windows, installed Edge PWAs appear in the **Start** menu, **Taskbar**, and **Alt+Tab** switcher.'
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
			}
		],
		removeNote: 'On Windows, Microsoft Edge PWAs can also be uninstalled from Settings > Add or remove programs.',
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
				title: 'Using Firefox on Windows or Mac',
				answer:
					'MDN notes desktop Firefox requires a third-party extension for PWA installation. Use Chrome, Microsoft Edge, or Safari (on Mac) for built-in installation.'
			}
		],
		sources: [
			{
				title: 'Google Chrome Help — Use web apps (Computer)',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DDesktop&hl=en',
				note: 'Install icon, More > Cast, save, and share > Install page as app, uninstall flow, and chrome://apps.'
			},
			{
				title: 'Google Chrome Help — Create shortcuts for websites in Chrome (Computer)',
				url: 'https://support.google.com/chrome/answer/15085120?co=GENIE.Platform%3DDesktop&hl=en',
				note: 'More > Cast, save, and share > Create shortcut > Create.'
			},
			{
				title: 'Microsoft Support — Install, manage, or uninstall apps in Microsoft Edge',
				url: 'https://support.microsoft.com/en-us/topic/install-manage-or-uninstall-apps-in-microsoft-edge-0c156575-a94a-45e4-a54f-3a84846f6113',
				note: 'Settings and more > More tools > Apps > Install this site as an app, edge://apps, pinning, and uninstall.'
			},
			{
				title: 'Microsoft Learn — Use Progressive Web Apps (PWAs) in Microsoft Edge',
				url: 'https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/ux',
				note: 'App available address bar icon, Windows Start/Taskbar/Alt+Tab integration, and Add or remove programs.'
			},
			{
				title: 'MDN — Installing and uninstalling web apps',
				url: 'https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing',
				note: 'Per-browser app isolation and desktop Firefox extension note.'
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
			'Open a website from Instagram, Facebook, or TikTok in Safari, Chrome, or Samsung Internet so you can install it to your Home Screen.',
		cardSummary:
			'Leave the in-app browser in Instagram, Facebook, or TikTok so your real browser can install the site.',
		covers: 'iPhone, iPad, and Android links opened inside Instagram, Facebook, TikTok, and similar apps',
		quickAction: 'Top-right menu → Open in external browser → install in Safari/Chrome',
		directAnswer:
			'Links tapped inside Instagram, Facebook, or TikTok open in a built-in in-app browser that hides your phone’s Add to Home Screen and Install controls. Open the page in your device’s default browser from the top-right menu—or copy the link into Safari, Chrome, or Samsung Internet—then install the website from there.',
		stepGroups: [
			{
				label: 'From Instagram or Facebook',
				steps: [
					'Tap the link in a post, Story, Reel, ad, or message so it opens in the in-app browser.',
					'Tap **More** (three dots) in the top-right corner.',
					'Tap **Open in external browser** to open the site in your phone’s default browser (Safari, Chrome, or Samsung Internet).',
					'Once the site loads in your full browser, follow the install steps for iPhone/iPad, Android Chrome, or Samsung Internet.'
				]
			},
			{
				label: 'From TikTok and other apps',
				steps: [
					'Tap the link so it opens inside the app’s in-app browser.',
					'Tap the **More options (…)** button at the top of the screen.',
					'Choose the option to open the page in your device’s web browser. (TikTok’s public Help Center notes that profile links open in its in-app browser and may prompt you to open in your device’s browser, but does not document a fixed menu label across versions.)',
					'If no external browser button appears, copy the link, open **Safari**, **Chrome**, or **Samsung Internet** yourself, paste the address, and install the site from there.'
				]
			}
		],
		verifyPoints: [
			'Confirm you left the social app: you should see your normal browser toolbar (**Share** / **Page Menu** in Safari, **More** three dots in Chrome, or the **+** / menu bar in Samsung Internet).',
			'After following your browser’s install steps, the website’s icon appears on your **Home Screen** and opens without launching Instagram, Facebook, or TikTok.'
		],
		removeGroups: [
			{
				label: 'Remove the app after installing it',
				steps: [
					'**iPhone and iPad (Safari):** Touch and hold the icon on the **Home Screen**, tap **Remove App > Delete App > Delete**.',
					'**Android (Chrome):** Open **Settings > Apps > See all apps**, tap the web app, and tap **Uninstall**.',
					'**Samsung Galaxy (Samsung Internet):** Open the **Apps screen**, touch and hold the icon, and tap **Uninstall**.'
				]
			}
		],
		removeNote:
			'Opening a link in your external browser installs nothing by itself. Remove the web app using the browser you installed it from.',
		problems: [
			{
				title: 'Why is Add to Home Screen or Install missing inside social apps?',
				answer:
					'Instagram, Facebook, and TikTok open links inside an in-app browser so you stay inside their app. Full browser installation controls live in Safari, Chrome, and Samsung Internet.'
			},
			{
				title: 'Open in external browser opens the wrong browser on Android',
				answer:
					'Change your default browser in Android **Settings > Apps > Choose default apps** (on Samsung Galaxy), or copy the link and paste it into Chrome or Samsung Internet.'
			},
			{
				title: 'I had to sign in again after opening in Safari or Chrome',
				answer:
					'In-app browsers do not share cookies or logins with your device’s main browser. Sign in once in Safari, Chrome, or Samsung Internet before installing.'
			}
		],
		sources: [
			{
				title: 'Instagram Help Center — About in-app browsing on Instagram',
				url: 'https://help.instagram.com/1076828371437103',
				note: 'More in top right > Open in external browser.'
			},
			{
				title: 'Facebook Help Center — About in-app browsing on Facebook',
				url: 'https://www.facebook.com/help/1601749424720842',
				note: 'More in top right > Open in external browser.'
			},
			{
				title: 'TikTok Support — Adding and viewing a website link on a profile',
				url: 'https://support.tiktok.com/en/getting-started/setting-up-your-profile/linking-another-social-media-account',
				note: 'In-app browser behavior, More options (...) button, and device web browser prompt.'
			},
			{
				title: 'Apple Support — Turn a website into an app in Safari on iPhone',
				url: 'https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios',
				note: 'Install steps once opened in Safari.'
			},
			{
				title: 'Google Chrome Help — Use web apps (Android)',
				url: 'https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en',
				note: 'Install and uninstall steps once opened in Chrome.'
			},
			{
				title: 'Samsung US Support — Manage apps on your Galaxy phone or tablet',
				url: 'https://www.samsung.com/us/support/answer/ANS10001912',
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
		const guide = getGuideBySlug('samsung-internet')
		return guide ? { guide, label: 'Using Samsung Internet?' } : null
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
			device.os === 'windows' ? 'On Windows?' : device.os === 'macos' ? 'Using Chrome or Edge on Mac?' : 'On desktop?'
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
