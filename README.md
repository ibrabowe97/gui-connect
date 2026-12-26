# GUI CONNECT Website & Cloudflare Pages Functions

Professional showcase website for **GUI CONNECT**, an IT and digital services agency. The application runs end-to-end on **Cloudflare Pages** (static frontend built into `dist/`), **Cloudflare Pages Functions** (`/functions`) for the Brevo transactional email bridge and webhook receiver, and a companion **Cloudflare Worker** (`workers/health-monitor/`) for scheduled health checks.

- **Production URL:** [https://app.gui-connect.com](https://app.gui-connect.com) (with `301` edge redirects from `gui-connect.com` and `www.gui-connect.com`)

## Features

- **Static multi-page frontend:** Home, services, resources, projects, about, contact, and bilingual `404.html` (`noindex`).
- **Claude-inspired editorial design:** Warm cream canvas, coral CTAs, serif display headings, compact sticky navigation, responsive mobile menu (`960px` breakpoint), and light/dark theme support ([DESIGN.md](DESIGN.md)).
- **Bilingual i18n (FR / EN):** All visible copy and form placeholders are managed via `data-i18n-key` / `data-i18n-placeholder-key` and `translations` in `script.js`.
- **Secure contact form:** Submits same-origin to `POST /api/send-email`, which validates input, enforces rate limits and payload bounds, HTML-escapes fields, and sends email via Brevo's HTTP API without exposing keys client-side.
- **Brevo transactional webhooks:** `POST /api/webhooks/brevo` receives delivery/bounce events authenticated via `BREVO_WEBHOOK_SECRET` (`Authorization: Basic`, `Authorization: Bearer`, or `X-Webhook-Secret`) and logs sanitized metadata without PII.
- **SEO & edge hardening:** Clean canonical URLs, unique meta descriptions, Open Graph / Twitter metadata, `ProfessionalService` JSON-LD, `robots.txt`, `sitemap.xml`, edge security/cache headers (`_headers`), and relative redirects (`_redirects`).
- **Scheduled health monitoring:** Companion Worker (`workers/health-monitor/`) runs every 15 minutes (`*/15 * * * *`) against `/api/health` and can send Brevo downtime alerts.

## Project Structure

```text
.
├── .github/workflows/
│   └── ci.yml               # CI checks (build, test, diff) + optional Pages deploy on main
├── functions/
│   ├── _lib/
│   │   └── security.js      # CORS allowlist, 10kb JSON limit, validation, rate limit, headers
│   ├── api/
│   │   ├── _middleware.js   # API security headers, CORS guard, error handling
│   │   ├── health.js        # GET /api/health
│   │   ├── send-email.js    # POST /api/send-email (Brevo bridge)
│   │   └── webhooks/
│   │       └── brevo.js     # POST /api/webhooks/brevo (authenticated event receiver)
│   └── health.js            # GET /health (legacy compatibility)
├── workers/
│   └── health-monitor/      # Companion Cloudflare Worker cron health check (*/15 * * * *)
├── scripts/
│   └── build.js             # Copies only the 14 allowlisted public assets into dist/
├── tests/
│   ├── verify-site.js       # i18n, nav, responsive, theme, CSP, build isolation checks
│   ├── verify-functions.mjs # Pages Functions, CORS, rate limit, webhook, cron tests
│   └── verify-seo.mjs       # SEO tags, canonical URLs, sitemap, robots, edge header checks
├── _headers                 # Cloudflare Pages static edge security & cache headers
├── _redirects               # Relative path redirects (/home -> /, /partners -> /projects)
├── wrangler.toml            # Cloudflare Pages config (pages_build_output_dir = "dist")
├── robots.txt               # Search crawler directives (disallows /api/)
├── sitemap.xml              # Canonical clean-URL sitemap
├── 404.html                 # Styled bilingual 404 page (noindex, root-relative links)
├── index.html, services.html, resources.html, projects.html, about.html, contact.html
├── style.css, script.js, favicon.svg
├── DESIGN.md, AGENTS.md, GEMINI.md
└── .dev.vars.example        # Local Cloudflare Pages secrets template
```

## API Endpoints

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/health` (and `/health`) | `GET` | Public | Returns `200 OK` (`text/plain`, `Cache-Control: no-store`). |
| `/api/send-email` | `POST` | Same-origin / CORS allowlist | Validates contact form JSON (`<= 10kb`), rate-limits, and forwards via Brevo. |
| `/api/webhooks/brevo` | `POST` | `BREVO_WEBHOOK_SECRET` | Accepts Brevo delivery/bounce events via `Authorization: Basic`, `Authorization: Bearer`, or `X-Webhook-Secret` (constant-time verified; returns `503` if unset). |

## Local Development

1. Install dev dependencies (Wrangler):

```bash
npm install
```

2. Create `.dev.vars` from `.dev.vars.example` with local test values (never commit `.dev.vars`).

3. Build `dist/` and start the local Cloudflare Pages emulator (static assets + Pages Functions):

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

- `npm run build` copies only public static assets into `dist/` so `functions/`, `tests/`, `workers/`, and docs are never served.
- `npm test` runs `tests/verify-site.js`, `tests/verify-functions.mjs`, and `tests/verify-seo.mjs`.

## Deployment & Cloudflare Configuration

### Cloudflare Pages (`gui-connect`)

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Manual deploy:** `npm run deploy`
- **Non-secret vars (`wrangler.toml`):** `ENVIRONMENT`, `ALLOWED_ORIGINS`, `BREVO_SENDER`, `BREVO_RECIPIENT`
- **Production secrets:**
  ```bash
  npx wrangler pages secret put BREVO_API_KEY --project-name=gui-connect
  npx wrangler pages secret put BREVO_WEBHOOK_SECRET --project-name=gui-connect
  ```
  > **Note:** Cloudflare Pages snapshots secrets at deployment time. Run `npm run deploy` after adding or rotating secrets.

### Zone, DNS, Edge Security & Brevo

- **DNS:** `app.gui-connect.com` (`CNAME` → `gui-connect.pages.dev`, proxied); `gui-connect.com` and `www.gui-connect.com` proxied for edge redirects; retired Hetzner/Coolify records removed.
- **Canonical Redirect Rule (`http_request_dynamic_redirect`):** `gui-connect.com/*` and `www.gui-connect.com/*` → `https://app.gui-connect.com<path>` (`301`, query strings preserved). Cloudflare Pages `_redirects` only accepts relative source paths.
- **TLS & Speed:** SSL/TLS **Full (strict)**, **Always Use HTTPS** ON, **Automatic HTTPS Rewrites** ON, **Rocket Loader** OFF (preserves strict `script-src` CSP).
- **WAF Rate Limiting (`http_ratelimit`):** Blocks `POST /api/send-email` exceeding 5 requests per 10 seconds per IP at the edge (in addition to Function-level rate limiting and optional `RATE_LIMIT_KV`).
- **Brevo Outbound Webhook:** Point Brevo transactional events (`delivered`, `hard_bounce`, `soft_bounce`, `blocked`, `spam`, `invalid_email`, `error`) to `https://app.gui-connect.com/api/webhooks/brevo` with `BREVO_WEBHOOK_SECRET`.

### Optional Cron Health Monitor (`workers/health-monitor/`)

Cloudflare Pages does not run `[triggers] crons`, so scheduled uptime checks live in a standalone Worker (`gui-connect-health-monitor`, `*/15 * * * *`):

```bash
npx wrangler deploy --config workers/health-monitor/wrangler.toml
# Optional: enable Brevo downtime alert emails in addition to Cloudflare logs
npx wrangler secret put BREVO_API_KEY --config workers/health-monitor/wrangler.toml
```

### GitHub Actions CI/CD

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs `npm ci`, `npm run build`, `npm test`, and `git diff --check` on pushes and pull requests to `main` (and supports manual `workflow_dispatch`). To enable automatic Cloudflare Pages deployments from CI on `main`, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to the repository's GitHub Actions secrets.
