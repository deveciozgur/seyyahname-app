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
