<p align='center'>
  <img
  src='./static/favicon.svg'
  alt='Install PWA' height='100'/>
</p>

<h1 align='center'>
Install PWA
</h1>

[Install PWA](https://www.installpwa.com/) is a utility website made by [Alejandro Akbal](https://akbal.dev)
for teaching end users how to install a Progressive Web App.

![Preview](https://screenshot.akbal.dev/v1/capture?width=1200&height=630&mime_type=jpeg&url=https%3A%2F%2Fwww.installpwa.com)

## Social

<a href="https://www.producthunt.com/posts/install-pwa?utm_source=badge-featured&utm_medium=badge" target="_blank">
    <img src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=375558&theme=dark" alt="Install&#0032;PWA - Teach&#0032;users&#0032;how&#0032;to&#0032;install&#0032;your&#0032;web&#0032;app&#0032;in&#0032;3&#0032;steps&#0044;&#0032;for&#0032;free | Product Hunt"
    >
</a>

## Sponsors

<a href="https://uptimerobot.com/sponsorship/" target="_blank">
    <img src="./.github/uptimerobot-logo-dark.svg" alt="UptimeRobot sponsorship" height="32">
</a>

Powered by [UptimeRobot](https://uptimerobot.com/) via their sponsorship program.

## Usage

### Developing

```bash
pnpm install

pnpm dev

# or start the server and open the app in a new browser tab
pnpm dev -- --open
```

### Building

To create a production version of your app:

```bash
pnpm build
```

You can preview the production build with `pnpm preview`.

### `/api/inspect` endpoint

`GET /api/inspect?domain=<hostname>` fetches static HTML (without running page JavaScript) and parses any linked web app manifest:

- **`status: "ok"`**: a manifest link was found and parsed as valid JSON. `checks.*` (including `checks.installable`, `checks.prefersRelatedAndroidApp`, and `checks.prefersRelatedDesktopApp`) are booleans.
- **`status: "fallback"`**: no valid manifest was retrieved (for example `reason: "no_manifest"`, `"bot_challenge"`, `"invalid_manifest"`, `"http_error"`, `"timeout"`, `"blocked"`, or `"rate_limited"`). Every field in `checks`, including `checks.installable`, is `null` (never `false`) because failing to find a manifest link in static HTML does not prove a site has no manifest when scripts or bot protection may hide it.

### Reverse proxy configuration

This app uses [`@sveltejs/adapter-node`](https://svelte.dev/docs/kit/adapter-node). Per-client rate limiting on `/api/inspect` uses `event.getClientAddress()`:

- **With `ADDRESS_HEADER` set** (for example `ADDRESS_HEADER=cf-connecting-ip`, or `ADDRESS_HEADER=x-forwarded-for` together with `XFF_DEPTH`): `getClientAddress()` reads the client IP from that header so each visitor receives an independent rate-limit bucket. Only configure `ADDRESS_HEADER` when your reverse proxy or CDN overwrites the header and direct origin access is blocked, because untrusted clients can otherwise spoof it.
- **Without `ADDRESS_HEADER` set** (default): `getClientAddress()` uses the direct socket peer address. Behind a reverse proxy or CDN, all proxied requests appear to come from the proxy IP and share a single rate-limit bucket.

> To deploy your app, you may need to install an [adapter](https://kit.svelte.dev/docs/adapters) for your target environment.
