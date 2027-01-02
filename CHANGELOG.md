# Changelog

Notable changes to Seyyahname. Newest first; dates are YYYY-MM-DD.

## 2027-01-02

### App
- Coach chat: words saved with "Save to vault" now get a Turkish meaning in the `Meaning (TR)` column. The chat
  instruction asked Gemini for a short English one. Curriculum words keep their English explanations, and words
  saved earlier are not changed.
- Gemini fallback: a slow model now hands over too. A chat that has no first word after 15 seconds, or feedback
  that has no answer after 45, goes to `GEMINI_FALLBACK_MODEL`; the log says "gave no answer in 15 s". On the live
  site `gemini-flash-latest` held a chat for about 84 seconds before its 503, close to the 90-second limit for the
  whole call. A reply that has started is never cut off by this.
- Coach chat: the instruction now spells out the reply format as a template (Strength Recognition, Natural Recast,
  Polish, Vocabulary Upgrade, Phonetic Tip, Your turn) whenever the learner writes English of their own; the lighter
  Gemini model often left the labels out. Chat replies no longer carry the Session Progress Footprint, because a
  chat earns no XP and the numbers in it were made up.

### Tests
- `npm run test:components` (Vitest, Testing Library, jsdom; `app/tests/components`): the coach chat (a reply without
  its save block, Save to vault, a failed save, a failed chat, HTML shown as text, no Gemini key), a reading task
  (checked only when complete, answers sent instead of a score, retry), the warm-up and the feedback card's order.
- `npm run test:browser` (Playwright, Chromium; `app/tests/browser`): the built server with a stand-in Gemini. Lock
  screen and Lock, a reading task whose words reach the vault, a chat word saved with its Turkish meaning, and every
  page on a desktop and a phone screen: one main heading, no sideways scrolling, nothing in the console.
- New development dependencies only: `vitest`, `jsdom`, `@testing-library/react`, `dom` and `user-event`,
  `@playwright/test`. The running app does not use them. CI runs both suites.

## 2027-01-01

### App
- Gemini fallback: when `GEMINI_MODEL` answers 503 ("This model is currently experiencing high demand", seen on
  the live site for hours on 2027-01-01), the same chat or feedback request goes once to `GEMINI_FALLBACK_MODEL`
  (default `gemini-3.5-flash-lite`; `off` turns it off). A chat reply moves over only before its first word. Other
  errors (key, missing model, time limit) do not use it, and the second call is not counted against the AI quota.
  A missing fallback model names `GEMINI_FALLBACK_MODEL` in its message. Seen working on the live site the same day.
- The fallback also takes over on a 429 (the key's quota for the model is used up): on the free tier each model has
  its own quota, and the first model's ran out that day.
- Dependency updates (lockfile only): `next` 16.5.3, `@google/genai` 3.12.0, `typescript` 7.1.2, `motion` 15.1.0,
  `marked` 18.4.5, `@types/node` 26.6.12, `@types/react` 19.3.4.
- Fonts: `@fontsource-variable/geist` and `geist-mono` 6.0.2 (from 5.3.1). Same family names, weights and
  `wght.css` import; the Turkish letters still come from the latin-ext file.

### Tests
- `npm run test:e2e` (`app/scripts/e2e.mjs`, TEST-1): the built standalone server end to end over HTTP, with a
  throwaway data folder and a generated PIN. Lock screen and its nonce CSP, a wrong PIN, sign-in, page titles and
  `no-store`, a reading task graded by the server (XP, function slot, key words, session log), a new word, the
  backup zip, a restore with its undo copy and sign-out; once with the file store and once with `DATA_STORE=sqlite`.
  No Gemini key and no browser, so AI replies and what the pages show are not covered. CI runs it after the build
  (`.github/workflows/ci.yml`).

### Docs
- `.claude/CLAUDE.md`: the preview configuration runs the dev server on port 3020; `npm run dev` by hand stays on
  3000.
- `ARCHITECTURE_REVIEW.md`: status of 2027-01-01 (what is closed since 2026-12-13 and the four items still open).

## 2026-12-31

### App
- Security update: `ws` 8.23.4 (through `@google/genai`), which fixes four denial-of-service advisories that failed the
  `npm audit` step in CI. Lockfile only.
- `.claude/launch.json`: preview configuration for the dev server on port 3020.

## 2026-12-13

### Docs
- `DEPLOYMENT.md`: on Hostinger every deploy runs from a new `hbuilds/versions/<deploy id>/nodejs/` folder, so a
  relative `DATA_DIR` starts each deploy from empty templates. New section "Keep the data outside the deploy
  folder": use an absolute path next to `hbuilds`, and how to check it.

### App
- Speaking: a recording that hears nothing for 6 seconds now says so. The notice names the microphone the browser
  is using and suggests unmuting it, choosing another one or typing the answer; it goes away as soon as sound
  arrives. Before, a muted or wrong microphone gave a running timer, an empty transcript and no message
  (`app/src/components/SpeakingModule.tsx`).
- Optional SQLite store (ARCH-1, stage 3). With `DATA_STORE=sqlite` the coach files of every learner are rows in
  one database, `DATA_DIR/seyyahname.db` (`app/src/lib/server/storage-sqlite.ts`), and a save is one transaction
  instead of temporary files, a journal and a lock file. The files keep their names and text, so the formats, the
  coach logic, Download backup and Restore work as before. It uses Node's built-in `node:sqlite` (Node 22.13+);
  nothing is installed.
- Off by default: without the variable the server works on the files in `DATA_DIR` as it always has. The first
  time a learner is used with it, their files, version, session logs and backups are copied in; the files on disk
  are left untouched and are no longer updated, so removing the variable goes back to the files as they were then.
- `learners.json`, `.limits.json` and `.sessions-valid-after` stay files in `DATA_DIR`.
- Records in the SQLite store (ARCH-1 d). There, each word (`words`), pattern (`patterns`, `watchlist`) and history
  event (`events`) is a row of its own, and `vocabulary.md`, `error_ledger.md` and `profile.json` are written from
  those rows when they are read (`app/src/lib/core/records.ts`). The coach logic, the backup zip, Restore and the
  rulebook's file formats are unchanged. A file that cannot be rebuilt from rows character for character (edited by
  hand) is kept as text until the app next saves it, so nothing is lost; session logs and backups stay text.

## 2026-12-12

### Learners
- Several learners on one server (ARCH-1, stage 1). The owner (the `APP_SECRET_PIN` account) adds learners under
  Archive → Learners; each signs in on the lock screen with a PIN of their own and gets their own profile, vault,
  ledger, sessions and backups in `DATA_DIR/learners/<id>/`. The owner's files stay in `DATA_DIR` itself, and no
  environment variable changes.
- The list is `DATA_DIR/learners.json` with scrypt-hashed PINs. A new PIN or a removal ends that learner's sessions;
  a removed learner's files are kept in `learners/.removed-<id>-<time>/`.
- The session JWT carries the learner as `sub` (a token without one is the owner's, so nobody is signed out by the
  update). "Sign out other devices" ends an added learner's own sessions; on the owner's account it ends everyone's.
- AI limit: once learners are added, one learner may use at most half of `AI_DAILY_LIMIT` in 24 hours.
- A browser that another learner used last drops that learner's chat and drafts before showing anything.
- Server-side actions (ARCH-1, stage 2a): card reviews, new words, chat saves, the practice mode and interests now
  run on the server (`POST /api/coach`, `app/src/lib/server/coach.ts`). The browser sends what happened; the server
  runs the same core logic on the signed-in learner's files, sets the dates in `APP_TZ` and writes the files. Tasks
  and quick play still save from the browser (`PUT /api/state`) until stages 2b and 2c.
- Server-side grading (ARCH-1, stage 2b): reading, listening and quick play send the answers as given; the server
  grades them against its own task bank and item list (`app/src/lib/core/grading.ts`, shared with the browser, which
  still shows the result at once) and saves the activity. A score, level or title sent by a client is ignored.
  Writing and speaking still save from the browser until stage 2c.
- Server-side feedback (ARCH-1, stage 2c): for writing and speaking the browser sends the task id and the learner's
  words to `POST /api/feedback`; the server finds the task (task bank or curriculum), builds the prompt, gets the
  feedback from Gemini (or the offline rules without a key, over the limit or on a failure) and saves the activity
  with that feedback's score. A client can no longer send a prompt, a score or the files: `PUT /api/state` is retired
  and answers 410, and a tab opened before this version is told to reload.

### Coach chat
- "Save to vault" (ARCH-2): when a chat reply teaches a word or polishes a slip, the coach ends it with a hidden
  `save` block and the chat shows the words and patterns under the reply with a Save button. Pressing it writes new
  words to `vocabulary.md` (standard SM-2 values), patterns to `error_ledger.md` and one line to the session log;
  nothing is written without the press, and a chat save earns no XP. The block is checked and trimmed in
  `app/src/lib/core/chat-save.ts` (at most 6 words and 3 patterns a reply).

### Error ledger
- Patterns resolve on their key form (ARCH-3): the changed words of a row plus one word of context ("she work" →
  "she works"), worked out from the row's own cells by `app/src/lib/core/pattern-key.ts`. Correct use in a sentence
  the feedback never quoted now earns the streak credit, the old slip in a new sentence blocks it, and the same slip
  in another sentence adds to the existing row's Count instead of opening a new row. `error_ledger.md` keeps its
  columns.

### Types
- The core logic (`app/src/lib/core`) is typed: `types.ts` exports `Profile`, `ActivityInput`, `Feedback`, `Task` and
  the vocabulary and ledger row shapes. The API client and the activity hook take `ActivityInput`, so a module that
  sends an unknown field is a type error.
- The components, the task bank and the tests are typed too, and `noImplicitAny` is now on for the whole app
  (`app/tsconfig.json`); `npm run typecheck` is a single `tsc --noEmit` again. Questions are a discriminated union
  (`mc` / `yesno` / `short`), and `ModuleProps` is the one prop shape of the four practice modules.

### Assessment and limits
- Writing and speaking: an answer under the task's word target cannot pass. Its score stays at 79 or lower, with
  offline and with AI feedback alike, and the summary says how many words are missing. Such an answer is practice:
  it fills no function slot and counts for no Can-Do.
- The PIN lockouts and the daily AI allowance are mirrored to `DATA_DIR/.limits.json`, so a restart or a deploy no
  longer resets them. The server logs one `server.start` line with its process id.
- The visitor address comes from `X-Forwarded-For` only; the unused `X-Real-IP` fallback is gone. Sign-in log lines
  show how many hops the header carried (`via`, `hops`).

### CI
- The CI workflow runs with read-only repository permissions, pins its actions to commit SHAs and fails on
  high-severity `npm audit` findings in runtime dependencies. Dependabot waits a few days before proposing new
  releases (3 days for npm, 7 for actions).
- Dependency updates: `@google/genai` 3.8.0, `next` 16.5.1, `jose` 6.3.1, `marked` 18.4.1, `motion` 15.0.2.

### Data safety
- Saves and restores go through one journaled commit: every file is written and synced to a temporary file first, a
  small journal (`.commit.json`) lists the renames, and a server that stops mid-save finishes the save on its next
  start. The save counter (`.version`) never goes backwards, even after it is deleted.
- A data file that disappears while the server runs now answers 503 with a log line instead of being recreated empty
  (a restart recreates it). Session logs need a real, recent date.
- Daily backups are copied into a temporary folder and renamed when complete, so a failed copy never counts as the
  day's backup; they are named by the learner's day (`APP_TZ`, default Europe/Istanbul).
- Restore keeps the last 5 "Before the restore" copies (timestamped) and takes the day's backup first. A stale save
  lock is taken over safely; the lock wait is longer than the stale limit.

### AI and logging
- Gemini calls time out after 90 seconds (504 for feedback); the plain-JSON retry checks the daily AI limit first.
  The chat stream sends a heartbeat every 15 seconds so proxies do not cut long replies, and the browser sends only
  the last 24 chat turns.
- The server writes one-line JSON logs for sign-ins, lockouts, AI calls (duration and outcome), backup downloads,
  restores and save conflicts. The coach chat is told that it cannot save words or patterns.

### Progress rules
- The same task done again on the same day earns no task or score XP and does not move the confidence index; a
  reading or listening retry after the answers were shown cannot clear a sub-band slot that day.
- Listening without speech synthesis in the browser counts as practice only. Quick play moves the confidence index
  for the first 3 rounds a day. One date is used for the whole activity, so a task finished at midnight is not split
  across two days.
- Article advice follows capitals and sound: "a usual day" and "an hour" are left alone, "A apple" becomes "An apple".

### App
- A failed save shows "Try saving again" with the same answer (no new AI call). Reading says "Key words are now in
  your vault" only after the save.
- Accessibility: the writing word counter announces only reaching the target; disabled grade buttons say why;
  warm-up errors are alerts; task picker buttons have larger tap targets and name the task.
- Smaller pages: each page loads only its own view, the roadmap loads the writing and speaking modules on demand, and
  the lock screen no longer loads the coaching store.
- The signed-in redirect away from `/unlock` is not cached.

### Docs
- `DEPLOYMENT.md`: all API routes and data files, `APP_TZ` and `HOSTNAME`, the new undo copies and a safer manual
  restore.

## 2026-12-11

### Review fixes (from `ARCHITECTURE_REVIEW.md`)
- Frustration Shield: writing and speaking now send their word target with the activity, so an answer under 40% of
  it switches on Low-Effort Mode as the rulebook says (speaking: 30 words a minute over the target time). The
  shield is one rule everywhere (`shieldOn`: two struggles in a row, or Low-Effort Mode for any reason).
- A profile with `"diagnostic": {}` no longer breaks every save; the placement strip says it records a baseline.
- Reading short answers match whole words: "8" no longer accepts "18", nor "3" "13 euros".
- Polish ledger: resubmitting the same text on the same day no longer adds to a pattern's `Count`. A word that is
  not due (already graded in another tab or device) is not graded again.
- Toggling an interest no longer clears a draft, recording or feedback in progress; the new task order applies
  when the skill or level changes.
- Sign out other devices: the cut-off file is written atomically, and a damaged one signs everyone out instead of
  reviving old sessions.
- A server that is not set up answers with a generic message; the setting to fix goes to the server log (health
  check included). The build removes `.env` files from `.next/standalone`, so secrets stay in the host settings.

### Follow-up
- **Archive → Restore a backup**: pick one of the server's daily copies and confirm; the profile, vocabulary and
  polish ledger are put back (session logs stay), other devices reload, and the replaced files are kept as "Undo the
  last restore" (`GET`/`POST /api/restore`, `storage.restoreBackup`, with a test).
- TypeScript `strictNullChecks` is on; about 260 places got explicit types (types only, no behavior change).
- `completeActivity` is split into named steps (validation, sub-band progress, stats, metrics, placement); the
  duplicated `today()` and `cap()` helpers are now one module (`app/src/lib/core/util.ts`).
- `.github/dependabot.yml`: weekly grouped npm updates for `app/` and monthly GitHub Actions updates, as pull
  requests that CI checks; nothing merges on its own.

### Security
- AI cost brake: `/api/chat` and `/api/feedback` share a limit of 15 Gemini calls per minute and `AI_DAILY_LIMIT`
  (default 300) in any 24 hours, answered with 429 and `Retry-After`; Studio then uses offline feedback.
- **Archive → Sign out other devices** (`DELETE /api/auth?all=1`, signed in): every session and trusted-device token
  issued before it stops working (`DATA_DIR/.sessions-valid-after`); this browser gets fresh cookies.
- **Lock** also clears the coach chat and unsent writing drafts from the browser's storage.
- Lock screen: a single masked PIN field by default, so the page no longer shows whether the PIN is numeric or how
  long it is (`UNLOCK_DIGIT_BOXES=1` brings back the digit boxes).
- The write lock holds an owner token, and a process removes it only while it still owns it; full reads wait for a
  save in progress.
- `GEMINI_BASE_URL` (tests) is accepted only as `https://` or `http://` on localhost, since the API key is sent there;
  a session secret under 32 characters is logged as weak at startup.
- The page gate's matcher skips only the exact public files (icons, `robots.txt`, share images), so a page path
  that merely starts with `icon` or `favicon` is no longer let through without the PIN.
- Gemini errors: for an unexpected failure the browser gets a generic `Gemini error (<status>). Please try again`
  message instead of Gemini's raw error text; the details are logged on the server (`geminiMessage` in
  `app/src/lib/server/gemini.ts`).
- Feedback: the Gemini request stops when the client disconnects (`req.signal` is passed to
  `generateFeedbackJson` as `abortSignal`), with tests for both.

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
- Hand-edited coach files: a renamed table heading in `vocabulary.md` or `error_ledger.md` no longer empties the
  table; the app finds it by its columns. If a file has table rows the app cannot place, saving it stops with a 409
  and a message instead of dropping them (`assertRowsRecognised` in `app/src/lib/core/store.ts`,
  `table-guard.test.ts`).
- `profile.json` repair: a hand edit that makes a skill band disagree with its level no longer moves the learner
  down, and broken `history`, `progress`, `interests`, `stats` or `metrics` values are reset to empty instead of
  breaking later saves.
- Saves are flushed to disk (`fsync`) before the atomic rename.
- SM-2: a review interval that is not on the ladder (a hand-edited `2d` or `10d`) moves to the next ladder step
  instead of jumping to about 75 days.
- Reliability: QuickPlay clears its timer when it closes and offers "Save this round" again when the save fails; the
  Speaking module turns the microphone off if it closes while permission is pending, stops restarting recognition
  after a fatal error, and releases recordings it no longer shows; the refresh on focus no longer leaves an
  unhandled rejection.
- Speed: the app frame subscribes only to the chat's actions, so it no longer re-renders on every streamed chunk,
  and each chat message parses its Markdown once (memoised). Writing, Listening and Speaking load when first opened
  (`next/dynamic`), with a placeholder of the same height.
- Accessibility: disabled chat, Writing and Speaking buttons say why they are disabled (`aria-describedby`); the
  live transcript no longer announces every interim word; the recording waveform animates only while recording and
  stands still under reduced motion.
- `engines` is `>=22.18` (the test runner loads `.ts` files directly); `.nvmrc` says 22.

### Docs
- `app/README.md`, `DEPLOYMENT.md`, `app/.env.example`: `TRUST_PROXY`, `AI_DAILY_LIMIT`, `UNLOCK_DIGIT_BOXES`,
  `COACH_RULES_FILE` and `GEMINI_BASE_URL`; the Security section covers the new protections. Changelog dates now
  match the commits: the former 2026-12-10 entry is part of this one (Security, above), and the former 2026-12-08
  entry is now 2026-12-10.
- `DEPLOYMENT.md`: rollback-friendly update steps, health check, backup download and restore, trusted-device cookie,
  CI trigger wording (pushes to `main` and pull requests).
- `PROJECT_HEALTH_AUDIT.md`: full project health audit (score 63/100) with a prioritised remediation plan.

## 2026-12-10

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
