# GUI CONNECT Website & Cloudflare Pages Functions

Professional showcase website for **GUI CONNECT**, an IT and digital services agency. The repository runs completely on **Cloudflare Pages** (static frontend built into `dist/`) and **Cloudflare Pages Functions** (`/functions`) for the Brevo email bridge and webhooks.

## Current Features

- **Static multi-page frontend**: Home, services, resources, projects, about, contact, and custom `404.html`.
- **Claude-inspired editorial design**: Warm cream canvas, coral CTAs, serif display headings, compact sticky navigation, responsive mobile menu, and light/dark theme support.
- **Project showcase**: `projects.html` presents selected work and technical delivery context.
- **Secure contact form**: Posts same-origin to `/api/send-email` (Cloudflare Pages Function), which proxies transactional email through Brevo without exposing secrets.
- **Brevo webhooks**: `POST /api/webhooks/brevo` receives authenticated transactional delivery/bounce events.
- **SEO & Edge Headers**: Canonical URLs, Open Graph/Twitter meta tags, JSON-LD, `robots.txt`, `sitemap.xml`, `_headers`, and `_redirects`.
- **Optional Cron Monitor**: Companion Worker in `workers/health-monitor/` runs every 15 minutes (`*/15 * * * *`) to verify `/api/health` and alert via Brevo on downtime.

## Project Structure

```text
.
├── functions/
│   ├── _lib/               # Shared CORS, validation, rate-limit helpers
│   ├── api/
│   │   ├── _middleware.js  # API security headers, CORS, error guard
│   │   ├── health.js       # GET /api/health
│   │   ├── send-email.js   # POST /api/send-email
│   │   └── webhooks/
│   │       └── brevo.js    # POST /api/webhooks/brevo
│   └── health.js           # GET /health (legacy compatibility)
├── workers/
│   └── health-monitor/     # Companion Cloudflare Worker cron health check
├── scripts/
│   └── build.js            # Copies only public static assets into dist/
├── tests/
│   ├── verify-site.js      # i18n, nav, responsive, CSP, build isolation checks
│   ├── verify-functions.mjs # Pages Functions, webhook, cron unit/security checks
│   └── verify-seo.mjs       # SEO, sitemap, robots, edge header checks
├── _headers                # Cloudflare Pages static edge security & cache headers
├── _redirects              # Canonical apex/www -> app.gui-connect.com redirects
├── wrangler.toml           # Cloudflare Pages configuration (dist/ output)
├── robots.txt              # Search crawler directives
├── sitemap.xml             # Canonical clean-URL sitemap
├── 404.html                # Styled bilingual 404 page (noindex)
├── index.html, services.html, resources.html, projects.html, about.html, contact.html
├── style.css, script.js, favicon.svg
└── .dev.vars.example       # Local Cloudflare Pages secrets template
```

## Local Development

1. Install dev dependencies (Wrangler):

```bash
npm install
```

2. Create `.dev.vars` from `.dev.vars.example` with local test values.

3. Build `dist/` and start Cloudflare Pages local emulator (serves static files + Pages Functions):

```bash
npm run dev
```

Open `http://localhost:8788`.

## Verification

Run before committing or deploying:

```bash
npm run build
npm test
git diff --check
```

## Deployment (Cloudflare Pages)

- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Production URL**: `https://app.gui-connect.com`
- **Required secrets** (`wrangler pages secret put <KEY> --project-name=gui-connect`):
  - `BREVO_API_KEY`
  - `BREVO_WEBHOOK_SECRET`
- **Recommended Cloudflare Dashboard settings**:
  - **DNS & Canonical Redirect**: Remove stale Hetzner/Coolify A/AAAA/wildcard records; bind `app.gui-connect.com` to the Pages project and add a Cloudflare Zone Redirect Rule (`gui-connect.com/*` and `www.gui-connect.com/*` -> `https://app.gui-connect.com/$1`, 301), because Cloudflare Pages `_redirects` only accepts relative source paths.
  - **SSL/TLS**: Set encryption mode to **Full (strict)**, enable **Always Use HTTPS** and **Automatic HTTPS Rewrites**.
  - **Speed / Optimization**: Keep **Rocket Loader OFF** so the strict `script-src` CSP is not broken.
  - **Security / WAF**: Add a Cloudflare WAF Rate Limiting rule on `/api/send-email` (e.g., 5 requests per minute per IP) for global edge enforcement across isolates (and optionally bind `RATE_LIMIT_KV` in `wrangler.toml`).
  - **Optional Cron Worker**: Deploy `workers/health-monitor/` separately (`cd workers/health-monitor && npx wrangler deploy`) and set `BREVO_API_KEY` secret on it.
