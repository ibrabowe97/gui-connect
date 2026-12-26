# AI Agent Instructions

This repository contains the **GUI CONNECT** showcase website and its Cloudflare Pages Functions backend. Keep changes small, verified, and consistent with the current design system in `DESIGN.md`.

## Project Architecture

- **Cloudflare Pages + Functions**:
  - **Frontend**: Static multi-page site built into `dist/` via `npm run build` (`scripts/build.js`).
  - **Backend**: Cloudflare Pages Functions in `/functions` (`GET /api/health`, `POST /api/send-email`, `POST /api/webhooks/brevo`).
  - **Optional Cron Monitor**: Standalone Worker in `workers/health-monitor/` (`crons = ["*/15 * * * *"]`).
- **Hosting**: Cloudflare Pages (`https://app.gui-connect.com`).

## Core Components

- `index.html`, `services.html`, `resources.html`, `projects.html`, `about.html`, `contact.html`, `404.html` - Static frontend pages.
- `projects.html` - Selected work showcase; do not refer to a separate `partners.html` page.
- `functions/` - Cloudflare Pages Functions (`_lib/security.js`, `api/_middleware.js`, `api/health.js`, `api/send-email.js`, `api/webhooks/brevo.js`, `health.js`).
- `scripts/build.js` - Copies only public static assets into `dist/` so `functions/`, `tests/`, `workers/`, docs, and untracked files are never served.
- `_headers` & `_redirects` - Edge security headers (including `frame-ancestors 'none'` and HSTS), cache rules, and canonical host redirects.
- `style.css` - Shared responsive styles, theme variables, and Claude-inspired editorial overrides.
- `script.js` - Frontend logic, translations, theme/language state, mobile nav, same-origin `/api` integration, and SweetAlert2 form feedback.
- `DESIGN.md` - Current visual design reference and token source.
- `tests/` - `verify-site.js`, `verify-functions.mjs`, `verify-seo.mjs`.

## Conventions

- **Internationalization**: Use `data-i18n-key` for visible text and `data-i18n-placeholder-key` for placeholders. Store all user-facing strings in `script.js` for both `fr` and `en`.
- **Navigation**: Preserve the primary nav order: `index.html`, `services.html`, `resources.html`, `projects.html`, `about.html`. Contact is a translated header CTA and mobile menu CTA, not a primary nav item.
- **Styling**: Follow `DESIGN.md` and the existing CSS variables. The current design is warm editorial: cream canvas, coral CTAs, serif display headings, compact cards, and careful light-mode contrast.
- **Responsive behavior**: The main breakpoint is `960px`. Keep the hamburger nav, compact language toggle, and compact theme control aligned with the existing CSS and verification script.
- **Footer**: The standard page footer is compact with CTA buttons. In light mode it must stay on light design surfaces; do not force black/dark footer panels unless the surrounding section is intentionally dark.
- **Security**: Never put API keys or webhook secrets in frontend files or `wrangler.toml`. Use `.dev.vars` locally and Cloudflare Pages secrets in production (`BREVO_API_KEY`, `BREVO_WEBHOOK_SECRET`).
- **API hardening**: Keep `/api/send-email` rate-limited, CORS-restricted, body-size-limited (`10kb`), and server-validated. Escape user input before composing HTML email.
- **CSP compatibility**: Do not add inline `onclick`, `onsubmit`, or other `on*` handlers. Bind browser interactions in `script.js`. Keep Cloudflare Rocket Loader disabled.
- **Third-party assets**: Keep SweetAlert2 pinned to an exact version with SRI. Do not revert to floating CDN versions like `@11`.
- **UI/UX**: Use SweetAlert2 (`Swal.fire`) for user feedback, loading states, success, and error messages.

## Development & Testing

- **Build & Preview**: `npm run dev` (builds `dist/` and runs `wrangler pages dev dist`).
- **Verification**: Run `npm run build && npm test && git diff --check` after changes.
