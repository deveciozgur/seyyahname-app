# Changelog

Notable changes to Seyyahname. Newest first; dates are YYYY-MM-DD.

## 2026-12-11

### App
- Saving: when an operation or its save fails for a reason other than a version conflict (offline, server busy,
  session expired, file too large), the in-memory coach files are rolled back to how they were before it. A retry
  now applies the activity or review once instead of twice. The write path moved to `app/src/lib/core/mutator.ts`
  (`RemoteFS` gained `snapshot()` / `restore()`).
- `profile.json` keeps the latest 1,000 history events (`HISTORY_LIMIT` in `app/src/lib/core/store.ts`). An untrimmed
  history would have reached the server's 1 MB file limit and blocked every save; older days remain in
  `sessions/*.md`.
- Tests for the rollback, conflict replay and history limit.
- Refresh on focus: reloading the files when the tab comes back into view now waits in the save queue, so it can no
  longer land after a save and bring back the files from before it.
- Interests: toggling a Studio interest merges one change into the latest saved profile (`api.toggleInterest`,
  using `store.updateProfile`) instead of writing back the whole profile from screen state, which could erase an
  activity saved just before. `api.saveProfile` was removed.
- Coach chat: a reply counts as complete only with the server's `done` event. A stream that just ends (proxy
  timeout, time limit, dropped connection) now shows "The reply was cut off" instead of passing as a full answer, and
  the stream reader is cancelled on any error (`app/src/lib/core/chat-events.ts`, with tests).
- Backups: the daily copy in `DATA_DIR/backups/` now includes `sessions/`. **Archive → Download backup**
  (`GET /api/backup`, signed in) downloads every coach file as one `.zip` to keep off the server
  (`app/src/lib/server/zip.ts`, `storage.exportFiles()`).
- PIN lock: a correct PIN also sets a trusted-device cookie (`seyyahname_device`, `Path=/api/auth`, 365 days). It
  grants no access by itself, but that browser skips the global 30-attempt lock and gets its own per-IP count, so
  strangers guessing PINs can no longer lock the owner out.
- Health check: `GET /api/health` answers `{"ok":true}` or 503 `{"ok":false}`, for uptime monitors and deploys.
- CSP: `media-src 'self' blob:`, so the Speaking module can play back the learner's own recording.
- Studio: a failed interest or Low-Effort Mode change shows a message instead of failing silently.
- Tests: route handlers and the page gate (`routes.test.ts`: auth, device cookie, PIN lock, state 409, backup zip,
  chat without a key, `proxy.ts` redirects and CSP) and AI feedback (`feedback.test.ts`). The route files and
  `proxy.ts` import with relative `.ts` paths so Node's test runner can load them; `npm test` loads
  `scripts/test-hooks.mjs`, which maps `next/server` for Node.

### Docs
- `DEPLOYMENT.md`: rollback-friendly update steps, health check, backup download and restore, trusted-device cookie,
  CI trigger wording (pushes to `main` and pull requests).
- `PROJECT_HEALTH_AUDIT.md`: full project health audit (score 63/100) with a prioritised remediation plan.

## 2026-12-10

### Security
- Gemini errors: for an unexpected failure the browser gets a generic `Gemini error (<status>). Please try again`
  message instead of Gemini's raw error text; the details are logged on the server (`geminiMessage` in
  `app/src/lib/server/gemini.ts`).

### App
- Feedback: the Gemini request stops when the client disconnects (`req.signal` is passed to
  `generateFeedbackJson` as `abortSignal`).
- Tests for the generic Gemini error message and for stopping the feedback request on abort.

## 2026-12-08

### Security
- PIN lock: `X-Forwarded-For` / `X-Real-IP` are used only with the new `TRUST_PROXY=1` setting. Without a proxy a
  client could change the header to reset its lockout; now every request counts as one address instead.
- In production the API answers 503 while `APP_SESSION_SECRET` is empty or `APP_SECRET_PIN` is `change-me` or
  shorter than 8 characters (`configProblem` in `app/src/lib/server/env.ts`).
- Request bodies are read as a stream and reading stops at the route's size limit (`app/src/lib/server/body.ts`),
  also when there is no `Content-Length`. A body the client stops sending mid-upload is answered with 400 instead
  of a 500 server error (`readJsonObject`).
- Chat stream: only Gemini errors reach the browser verbatim; other errors send a generic message and are logged on
  the server.

### App
- `APP_VERSION` is read from `app/package.json` instead of a second hard-coded copy.
- Tests for `clientIp` with and without `TRUST_PROXY`, the body size limit, the JSON body errors (400/413, aborted
  upload), the production config check and the version.

### Docs
- `app/.env.example`: `SITE_URL` is read at runtime (pages are rendered per request); added `TRUST_PROXY`.
- `DEPLOYMENT.md`: CSP (nonce) and HSTS in the Security section, the standalone smoke test and `TRUST_PROXY` in the
  CI section, `TRUST_PROXY` and the production PIN rules in the environment table.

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
