# Changelog

Notable changes to Seyyahname. Newest first; dates are YYYY-MM-DD.

## 2026-12-07

### CI
- `.github/workflows/ci.yml`: `actions/checkout` and `actions/setup-node` v7 (Node 24 runtime), which clears the
  Node 20 deprecation warning. Approved by the owner as an exception to the hands-off rule for this file.

## 2026-12-06

### Docs
- `DEPLOYMENT.md`: corrected the `SITE_URL` note. Only prerendered pages (such as the unlock screen) keep the
  build-time value; the signed-in pages are rendered per request and read it at runtime.
- Added this changelog.
- `README.md`: corrected the curriculum rule. The next sub-band opens once all four Can-Dos of the active one are
  mastered.

### App
- `app/src/app/layout.tsx`: updated the `SITE_URL` comment to match how pages are rendered (comment only, no
  behavior change).

### Security
- Markdown (coach replies, session logs): links keep only `http(s)`, `mailto` and relative targets, so a
  `javascript:` link renders as plain text; web links open in a new tab with `rel="noopener noreferrer"`. Images
  are no longer loaded; their alt text stands in. Covered by `src/lib/core/render.test.ts`.
- Dependencies: `next` 16.5.0 and `@google/genai` 2.32.0 (pulls `ws` 8.23.1), which clear the open `npm audit`
  advisories, plus the other in-range updates (jose, marked, motion 14, Tailwind, fonts, types).
- `GET /api/auth` returns the Gemini model and app version only to a signed-in request.
- Content Security Policy on every page (`app/src/lib/server/csp.ts`, set by `proxy.ts`): scripts run only with a
  per-request nonce, the browser connects and loads images only from the app itself, and plugins, framing and
  foreign form targets are blocked. The root layout reads the nonce, so every page now renders per request
  (`SITE_URL` is read at runtime). HSTS (`max-age=15552000`, this host only) is sent in production.

### Dependencies
- `@google/genai` 3.7.0. SDK 3 defaults to the `v1` API, which lacks the `gemini-flash-latest` alias the app uses
  by default, so the client is pinned to `v1beta` (covered by a stand-in server test). It needs Node 22: `engines`,
  `README.md`, `DEPLOYMENT.md` and the developer notes now say Node 22 or later.
- `motion` 15.0.1 (no code changes; exiting elements in `AnimatePresence` are now `inert`).
