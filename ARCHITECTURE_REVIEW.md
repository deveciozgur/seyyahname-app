# Seyyahname: architecture review and open work (2026-12-11)

Scope: the whole repository at commit `39c1985` (app, docs, CI, deployment) plus the live site
`app.seyyahname.com`, checked from outside without signing in. Two independent read-only reviews (server side,
client and core logic) were run alongside the main review; the key claims below were checked again in the code.
**Verified** = traced in code or measured; **likely** = strong evidence, not reproduced; **speculative** = depends on
the host. The previous audit (`PROJECT_HEALTH_AUDIT.md`) is fully closed; this list is what remains.

**Status (2026-12-12):** fixed in 232a999: RULE-1, RULE-4, RULE-5, BUG-1, BUG-2, UX-2, SEC-1, SEC-2, SEC-4. Fixed
since (see `CHANGELOG.md`, 2026-12-12): PROD-1 (B1-C2 tasks plus a coverage test), DATA-1..4, OPS-4, OPS-5, OBS-1,
REL-1, LIM-1 (date check and size warning), MEM-1 (no extra copy), HEUR-1, RULE-3, RULE-6, RULE-7, DAY-1, UX-1, A11Y-1,
PERF-1, DOC-1, RULE-2 (a length gate for writing and speaking, offline and AI), SCALE-1 (limits mirrored to
`DATA_DIR/.limits.json`, `server.start` log line), TYPE-1 (`noImplicitAny` is on for the whole app: core, components, task bank and tests), OPS-1/2/3 (deployed from `seyyahname-app` on Node 22). Partly done:
DEP-1, SEC-3 (the X-Real-IP fallback is removed and sign-in log lines show the X-Forwarded-For hop count; whether
Hostinger's last hop is shared still has to be read from the live log), TEST-1 (coverage, repeat and article tests).
ARCH-2 is done: the browser sends the last 24 turns, and a reply can offer words and patterns that the learner saves
with a button (`chat-save.ts`); whether Gemini writes the block reliably still has to be seen in live use.
ARCH-3 is done without a format change: the key form is derived from each row's Error and Correct cells
(`pattern-key.ts`), not stored. ARCH-1 stage 1 is done (a learner dimension: `learners.ts`, `sub` in the JWT,
`DATA_DIR/learners/<id>/`, a per-learner share of the AI limit). Stage 2a moved reviews, new words, chat saves, the mode and
interests to the server (`POST /api/coach`). Stage 2b grades reading, listening and quick play on the server (`grading.ts`).
Stage 2c writes the writing and speaking feedback on the server and saves the task there (`POST /api/feedback`); the browser no longer
writes the files (`PUT /api/state` answers 410), so scores, XP, levels and Can-Dos are all decided by the server.
Stage 3 adds an optional SQLite store (`DATA_STORE=sqlite`, `storage-sqlite.ts`): each coach file is a row in `DATA_DIR/seyyahname.db` and a save is one transaction; the file formats stay as they are.
ARCH-1 (d): in that store each word, pattern and history event is a row (`core/records.ts`), and the three files are written from the rows on read, so the rulebook's formats stay. ARCH-1 is done.
Not done, and only worth it at a larger scale: the core logic still reads and writes whole files (a save rewrites a file's rows), and the file store has no records.

**Status (2027-01-01):** CI-1 is done (4279cd4: `permissions`, SHA-pinned actions, an `npm audit` step, Dependabot
cooldown). DEP-1 does not apply on Hostinger, which builds every deploy into a folder of its own
(`DEPLOYMENT.md`, "Keep the data outside the deploy folder"); the note in section 6 covers a VPS. Production runs
the SQLite store since 2026-12-13. Owner tasks: the uptime monitor is set up, the Gemini project is on the free tier
(the owner tracks it; no budget cap), and Hostinger's backups include the data folder. SEC-3 is closed (checked on the live site the same day): a sign-in attempt logs the caller's own public address
as the last X-Forwarded-For entry, over IPv4 (3 entries) and over IPv6 (5 entries), and a forged
`X-Forwarded-For` header sent by the client did not become the last entry. So the last hop is not a shared proxy
address and `TRUST_PROXY_HOPS` is not needed. A dual-stack client has two addresses, so it gets the five tries per
address twice; the lock across all addresses still applies. The same log showed two `server.start` lines two
minutes apart with different process ids, so Hostinger restarts or adds processes on its own: the PIN and AI limits
kept in `DATA_DIR/.limits.json` (SCALE-1) are what carries across.

TEST-1: `npm run test:e2e` (`app/scripts/e2e.mjs`) now walks the built server end to end over HTTP with both
stores (sign-in, a graded task, backup, restore, sign-out). CI runs it after the build. Since 2027-01-02 two suites
test what the pages show: `npm run test:components` (Vitest and Testing Library) and `npm run test:browser`
(Playwright, with a stand-in Gemini). Without a test in the browser: listening, speaking (microphone), writing,
quick play, the Vault flashcards and adding learners.

ARCH-2 is still open. On 2027-01-01 the live Coach chat could not be observed: of the seven attempts recorded one got a
reply and the others ended in `Gemini error (503)` or the 90-second time limit with no text (free-tier
`gemini-flash-latest`; the keep-alive pings arrived every 15 seconds, so the hosting proxy does not buffer the
stream). Whether the reply ends with a usable save block has to be watched on a day when Gemini answers.
Later that day (9c30bdf, a fallback model on a 503) one live reply came through `gemini-3.5-flash-lite` in 10
seconds: it streamed in 13 chunks and ended with a closed save block holding two valid words, with no mention of
the block in the text. That is one reply from the fallback model, so ARCH-2 stays open. The other tries then got
429 from `gemini-flash-latest` within 0.2 seconds, two minutes apart as well: the day's free-tier quota of that
model was most likely used up by the checks themselves. Since then a 429 uses the fallback as well.
With that change live, one more message was sent: `gemini-flash-latest` answered 429, `gemini-3.5-flash-lite` took
over and the full reply came in 1.7 seconds, in the coach format, ending in a closed save block (one word, one
pattern) that the text did not mention. Both good replies came from the fallback model, and the Save button has not
been pressed in the chat itself, so ARCH-2 still stays open.
ARCH-2 was then closed the same evening in the live chat itself: one message ("Yesterday I go to the cinema…") got a
full coach reply in 4.6 seconds, the "Keep from this reply" box offered one word and one pattern, and Save to vault
answered "Saved: 1 word and 1 polish pattern". The Vault then listed the word (`went`, A2, due the next day, ease
2.50, reps 0) and `error_ledger.md` had the pattern as Active row 1 (Verb Tense, count 1). That is three live
replies, each with a valid block. All three came from `gemini-3.5-flash-lite` after a 429 from
`gemini-flash-latest`, whose quota was still used up; a reply from that model itself has not been observed.

## Snapshot

| | |
|---|---|
| Code | ~11,000 lines TS/TSX: UI 5.8k, core logic 1.9k, server 1.2k, data 0.9k, tests 1.2k (77 tests) |
| Stack | Next.js 16 (standalone Node), React 19, Tailwind 4, `@google/genai` 3, jose |
| Shape | Single learner, single process. Coaching logic runs in the browser; the server is a guarded file store |
| Dependencies | `npm audit`: 0 vulnerabilities. Six patch updates pending (Dependabot will raise them) |
| Client JS | 1.7 MB of chunks in total (uncompressed); the task bank and core store load on every page, including the lock screen |
| Type safety | `strictNullChecks` and `noImplicitAny` on (`strict` itself off); 19 explicit `any` in non-test code |
| Tests | Core logic and server routes are covered; no component tests, no end-to-end tests |

## P0: do now

| ID | Area | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|---|
| OPS-1 | Production | **The live site runs an old build from before 2026-12-06.** `/api/health`, `/api/backup` and `/api/restore` answer 404, the CSP header is missing, and signed-out `/api/auth` still returns the model and version. The last deploy did not take effect. | Live checks, verified | Find why (app root, startup file, build folder, restart) and deploy `39c1985` | S |
| OPS-2 | Production | **The live PIN is probably 4 digits** (the lock screen shows 4 boxes). The new build answers 503 to every API call while the PIN is under 8 characters, so deploying as is would lock the owner out. | Live lock screen; `env.ts` `configProblem`, verified | Set an 8+ character PIN in the panel before deploying | XS (owner) |
| OPS-3 | Production | **`GEMINI_MODEL` is `gemini-1.5-flash`** on the live server. Google retired the 1.5 models, so chat and AI feedback probably fail there (offline feedback still runs). | Live `/api/auth`, model name verified; failure likely | Remove the variable (default `gemini-flash-latest`) or set a current model | XS (owner) |
| PROD-1 | Curriculum | **The task bank cannot satisfy the sub-band rule (CLAUDE.md 3.D) from B1 up.** Each sub-band needs a distinct T, I and E task at the skill's level, so a level needs 2 of each. B1/B2 have gaps everywhere (reading B2: 3 E only; listening B1: 3 T only; writing B2: no I; speaking B1: one set) and C1/C2 have no tasks at all. Skills stall at B1.1/B1.2 and nobody can pass B2. | `data/tasks.ts` counted per skill/level/function, verified; `store.ts` `applySubBandProgress` requires `level === current` | Write 2 T + 2 I + 2 E tasks per skill for B1, B2, C1, C2 (about 72 tasks); add a coverage test; until then show when a skill is capped | L |
| DEP-1 | Deployment | **The documented update builds over the running server.** `next build` empties `.next` (including `.next/standalone`) first, so the live process loses assets during the build, and a failed build leaves the site down. | `DEPLOYMENT.md` §6; Next `cleanDistDir`, verified | Build into a release folder (or in CI) and switch only after a health check | M |

## P1: correctness and data safety

| ID | Area | Finding | Evidence | Fix | Effort |
|---|---|---|---|---|---|
| RULE-1 | Frustration Shield | The "answer under 40% of the word target" fatigue rule never fires: no module sends `minWords` with the activity. | `motivation.ts:127`; Writing/Speaking send it to feedback only, verified | Pass `minWords` (and a speaking target) in `activity.save` | XS |
| RULE-2 | Assessment | Offline speaking feedback has no length or duration target, so a one-line answer can score 100 and fill a function slot; writing at 60% of the word target still passes. | `SpeakingModule.tsx:197`, `heuristics.ts:374` | Derive a word target from `targetSec`; cap the score under it; send it to Gemini too | S |
| RULE-3 | Assessment | Reading/listening show the answers, then "Try again" lets the same task pass and fill the sub-band slot; each resubmit also earns XP and confidence again. | `ReadingModule.tsx:107-111, 221`; `ListeningModule.tsx:198, 269`; `motivation.ts:82` | Record attempts; a revealed task counts for slots only on a later day; task XP once per task per day | M |
| BUG-1 | Placement | `completeActivity` throws on every activity when `profile.json` has `"diagnostic": {}` (the rulebook's own example), and the placement never sets the starting band although Studio says it does. | `store.ts:631` (`diag.stages` unchecked), verified; `Studio.tsx:42` | `diag.stages ??= {}` plus normalisation in `schema.ts`; apply placement or change the copy | XS/S |
| DATA-1 | Storage | A save of several files is not crash-atomic: files are renamed one by one, then `.version`; no directory fsync. A crash in between leaves a mixed set under the old version. | `storage.ts` `save`/`restoreBackup` | Generation folders with an atomic pointer, or a journal rolled forward at start | M |
| DATA-2 | Restore | A restore takes no daily backup, and its single undo slot is overwritten by the next restore, so two restores in a row lose the pre-restore state. Restore also reads its source outside the lock. | `storage.ts` `restoreBackup` | Run `dailyBackup()` first; keep timestamped undo slots; read inside `exclusive` | S |
| DATA-3 | Storage | Self-healing recreates missing files from blank templates on any request (health included). A dropped `DATA_DIR` or unmounted volume gives an empty profile with health 200, and the next save builds on it. | `storage.ts` `bootstrap`, `health/route.ts` | Create templates only on first run (marker file); otherwise 503 and a loud log; health read-only | S |
| DATA-4 | Concurrency | The version counter can go backwards (missing `.version` reads as 0, and the manual restore says to delete it), so a stale tab can pass the 409 check. | `storage.ts` `version()`, `DEPLOYMENT.md` §7 | Version = random epoch + counter; fix the doc | S |
| SEC-1 | Sessions | Sign-out-everywhere fails open: the cut-off file is written non-atomically and any read error counts as "no cut-off", so a damaged file revives revoked tokens. It is not in backups. | `session.ts:20, 33`, verified | Atomic write; deny on read errors other than "missing" | XS |
| SEC-2 | Secrets | If `app/.env` is used (the doc allows it), `next build` copies it into `.next/standalone`, and the rollback copy keeps old secrets; a rollback after rotating them brings them back. | Next docs `output.md`, verified; `DEPLOYMENT.md:37, 106` | Secrets only in the panel; delete `.next/standalone/.env*` in `standalone-assets.mjs` | XS |
| OBS-1 | Operations | No audit or usage logging: wrong PINs, lockouts, revocations, restores, 409 rate and Gemini calls/latency are not logged; no request IDs; config 503s on health log nothing; raw Gemini errors may include learner text. | `http.ts`, `gemini.ts`, `health/route.ts` | Small JSON-line `log(event, fields)` helper and the events above; log rotation note | S-M |
| REL-1 | Gemini | No timeout on Gemini calls (`maxDuration` does nothing outside Vercel) and no SSE heartbeat; a schema retry is a second call that the quota counts once. | `gemini.ts:18` (no `httpOptions.timeout`), verified | `AbortSignal.timeout(90s)`, a 15 s `: ping` in the chat stream, quota check before the retry | S |

## P2: improvements

| ID | Area | Finding | Fix | Effort |
|---|---|---|---|---|
| PERF-1 | Bundle | `views.tsx` imports every page view; `Roadmap` imports Writing/Speaking directly (undoing the lazy load); `Gatekeeper` imports `@/api`, which pulls the store and `curriculum.json` into the lock screen. Task answer keys ship to every page. | Per-page view modules, `dynamic()` in Roadmap, a small `auth-client.ts` | S |
| BUG-2 | Reading | Short answers match by substring: `'8'` accepts "18", `'3'` accepts "13 euros". (`ReadingModule.tsx:16`, verified) | Whole-token match | XS |
| UX-1 | Saving | A failed activity save cannot be retried; reading/listening lose the answers, writing/speaking must call Gemini again; Reading says words were saved even when the save failed. | Keep the payload; "Try saving again"; optional offline queue | S |
| RULE-4 | Shield | The shield is defined three ways (`struggle_streak >= 2` hard-coded in Studio, `mode === 'low'` in Roadmap); fatigue-triggered Low-Effort Mode does not open hints in Studio. | One `shieldOn(profile)` helper | XS |
| RULE-5 | Ledger | Resubmitting the same text the same day adds to `Count` again; a word can be graded twice in a day from two tabs (no due check). | Count once per pattern per day; skip reviews of words not due | XS |
| HEUR-1 | Offline feedback | Article rules give wrong advice ("a usual" → "an", "an MBA" → "a") and the patterns land in the ledger. | Fix the exceptions, drop the `i` flag, regression tests | S |
| UX-2 | Studio | Toggling an interest remounts the skill module and loses a transcript or draft in progress (the interests are in the module key). | Leave interests out of the key | XS |
| DAY-1 | Dates | `today()` is called many times in one activity (midnight splits it), and server dates (backups, zip) use server time while session files use the learner's time. | One `day` per operation; `APP_TZ` (default Europe/Istanbul) on the server | S |
| OPS-4 | Backups | Daily backups can be partial (copy errors swallowed, folder created first) and copy the whole growing `sessions/` 14 times. | Copy to a temp folder then rename; log errors; copy only changed sessions | S |
| OPS-5 | Locking | The stale-lock threshold (15 s) is above the wait timeout (10 s), so a lock left by a killed process gives 503 for up to 15 s after a restart; the stale takeover has a race. | Wait longer than the stale threshold; clear own-PID locks at start | S |
| SEC-3 | Client IP | `X-Real-IP` is trusted when `X-Forwarded-For` is absent; on a VPS the app port listens on all interfaces; behind Hostinger's CDN the last hop may be shared (speculative). | Drop the X-Real-IP fallback, document `HOSTNAME=127.0.0.1`, `TRUST_PROXY_HOPS` | S |
| SEC-4 | Disclosure | Signed-out `GET /api/auth` returns detailed config errors ("APP_SECRET_PIN is too weak…") to anyone. (`auth/route.ts`, verified) | Generic 503 for signed-out requests; details in the log | XS |
| LIM-1 | Limits | `sessions/` accepts any date (`9999-99-99`) and PUT has no rate limit; the 1 MB per-file limit is a hard cliff (about 5,000 vocabulary rows) with no warning. | Real-date check, file count and size quotas, a warning near 70 % | S |
| A11Y-1 | Accessibility | The writing word counter is a live region (speaks on every keystroke); grade buttons are disabled without a reason; warm-up errors have no alert role or retry; task-picker buttons are 28 px with "Task 1" labels. | Per the UI rules in `.claude/CLAUDE.md` | XS each |
| RULE-6 | Listening | Without speech synthesis the transcript is shown and the task still counts as listening evidence. | Practice only without TTS | XS |
| RULE-7 | Quick play | Fixed A1 items for every level; unlimited rounds can raise the confidence index without real tasks. | Items by level; cap the bonus per day | S |
| MEM-1 | Backup zip | The download builds the zip in memory (about 3× the data) inside the lock. Fine today. | Stream; pass the Buffer directly | S |

## P3: strategic and quality

| ID | Area | Finding | Direction | Effort |
|---|---|---|---|---|
| ARCH-1 | Architecture | **Single learner everywhere** (one PIN, one data folder, one version, global quota, JWT without subject) and **the server trusts the client**: scores, XP, levels and Can-Dos are computed in the browser and written as whole files, so any signed-in client can write any state. | (a) a `learnerId` dimension (`DATA_DIR/<learner>/`, `sub` in the JWT); (b) run the core invariants on the server on PUT; (c) narrow endpoints (`completeActivity`, `review`) that recompute rewards; (d) later, records in SQLite instead of whole Markdown files | L |
| ARCH-2 | Coach chat | Chat corrections and new words never reach the vault, ledger or session log, although the rulebook asks the coach to keep memory; the whole history is sent every turn. | "Save to vault/ledger" action from structured output, or tell the model it cannot persist; cap the history per turn | M |
| ARCH-3 | Ledger | Patterns rarely resolve: credit needs the exact corrected fragment, and Gemini's fragments are sentence-specific (likely). | Store a short key form per row and match on it | M |
| TYPE-1 | Types | `profile`, activity input, feedback and module props are `any`/untyped; a typed `ActivityInput` would have caught RULE-1. | Export `Profile`, `ActivityInput`, `Feedback`, `Task`; `noImplicitAny` for `src/lib/core` first | M |
| TEST-1 | Tests | Untested: task-bank coverage, reading/listening scoring, `RemoteFS`, `minWords` path, diagnostic, quick play, SRS edge cases, `/api/restore` route, health 503, crash/lock/backup edge cases; no component or end-to-end tests; CI smoke test skips `/api/health` and a sign-in → save round trip. | Core unit tests first; extract scoring into `lib/`; one Playwright smoke flow | M |
| CI-1 | Supply chain | `ci.yml` has no `permissions:` block, actions are pinned to tags not SHAs, no `npm audit` step; Dependabot has no cooldown. (Changing `ci.yml` needs the owner's approval.) | `permissions: contents: read`, SHA pins, audit step, `cooldown` | XS |
| DOC-1 | Docs | `DEPLOYMENT.md` "How it works" lacks `/api/health`, `/backup`, `/restore` and the data folder's extra files; "the server log says why" is not true for config problems; manual restore says to delete `.version`. | Update with DATA-4, OBS-1 and DEP-1 | XS |
| SCALE-1 | Limits | PIN and AI limits live in memory: a restart resets them, and several workers would multiply them (speculative for Hostinger). | Keep counters in `DATA_DIR`; log the PID at start | S-M |

## Owner tasks (outside the code)

- Fix the live deploy (OPS-1), in this order: new 8+ character PIN (OPS-2), `GEMINI_MODEL` (OPS-3), then deploy and check `/api/health`.
- Uptime monitor on `/api/health`; a Gemini budget in Google AI Studio; a weekly off-server copy of Archive → Download backup.
- Review and merge Dependabot pull requests (from Monday).

## Suggested order

1. OPS-1/2/3 (production is behind and probably without AI).
2. PROD-1 content plan, with the coverage test first so the gap is visible in CI.
3. One small "correctness" batch: RULE-1, BUG-1, BUG-2, SEC-1, SEC-2, SEC-4, RULE-4, RULE-5, UX-2 (all XS).
4. DEP-1 and the data-safety group DATA-1..4 with OBS-1 and REL-1.
5. RULE-2/3 (assessment integrity), then PERF-1 and UX-1.
6. ARCH-1 only if more learners or other clients are planned.
