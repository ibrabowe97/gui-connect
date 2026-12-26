# GUI CONNECT Website

Instructional context for the **GUI CONNECT** Cloudflare Pages application. This project is a professional showcase for an IT and digital services agency with a static frontend built into `dist/` and Cloudflare Pages Functions in `/functions`.

## Project Overview

- **Purpose:** Showcase IT services, selected projects, resources, and contact entry points for GUI CONNECT.
- **Architecture:** Static frontend (`dist/`) + Cloudflare Pages Functions (`/functions`) + optional companion Cron Worker (`workers/health-monitor/`).
- **Hosting:** Cloudflare Pages at `https://app.gui-connect.com` (with canonical redirects from `gui-connect.com` and `www.gui-connect.com`).
- **Design:** Claude-inspired editorial system from `DESIGN.md`: cream canvas, coral actions, serif headings, compact cards, responsive navigation, and strict light-mode contrast.
- **i18n:** All UI strings live in the `translations` object in `script.js`.

## Building, Testing, and Running

```bash
npm install
npm run build
npm test
npm run dev
git diff --check
```

### Endpoints

- `GET /api/health` (and `GET /health`)
- `POST /api/send-email`
- `POST /api/webhooks/brevo` (shared secret via `BREVO_WEBHOOK_SECRET`)

## Deployment (Cloudflare Pages)

- Build command: `npm run build`
- Build output directory: `dist`
- Required secrets: `BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET`
- Non-secret defaults in `wrangler.toml`: `ENVIRONMENT`, `ALLOWED_ORIGINS`, `BREVO_SENDER`, `BREVO_RECIPIENT`
- DNS & Edge: Remove retired Hetzner/Coolify DNS records, use SSL/TLS **Full (strict)**, keep Rocket Loader OFF, and add a Cloudflare WAF Rate Limiting rule on `/api/send-email`.
