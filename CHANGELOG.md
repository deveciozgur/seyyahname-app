# Changelog

Notable changes to Seyyahname. Newest first; dates are YYYY-MM-DD.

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
