# Project Health Audit: Seyyahname

- **Audited revision:** `main` at `14a49a2` (in sync with `origin/main`), 2026-12-11
- **Scope:** the whole repository (`app/`, `landing/`, docs, CI, learner-data formats). Third-party skill docs under `.claude/skills/` were not audited.
- **Method:** read-only source review (with three parallel reviewers for security, core logic and data integrity, and frontend/tests/DevOps/docs), plus safe local checks. Every High finding was re-checked against the source by hand. No application code was changed.

| Check (run locally, Node 24, Windows) | Result |
|---|---|
| `npm test` | 49 / 49 pass |
| `npm run typecheck` | clean (but `strict: false`, see CQ-05) |
| `npm audit` | 0 vulnerabilities |
| `npm outdated` | patch releases only: `next` 16.5.1, `@google/genai` 3.9.0, `jose` 6.3.1, `marked` 18.4.1, `motion` 15.0.2 |
| `npm run build` (webpack) | succeeds; all app pages are dynamic (`ƒ`); 41 client JS chunks, 1,676 KB uncompressed; largest app chunk is 261 KB and contains the curriculum |

**Could not be verified:** production behaviour on Hostinger (proxy chain and `X-Forwarded-For`, CDN, disk, process manager), real-device browser behaviour (Safari speech recognition, `blob:` audio playback under the CSP), runtime performance (no profiling was done), and production data size.

---

## 1. Executive summary

Seyyahname is a **single-learner, PIN-protected English coach**. It is small (about 9,000 lines of TypeScript), deliberately simple and unusually well hardened for its size. Since the last few commits it has a nonce-based CSP, HSTS, `TRUST_PROXY` gating, streamed body limits, a constant-time PIN check and sanitised Markdown. There are no Critical or High security findings, and the dependency tree has no known vulnerabilities.

The real risks are in **data integrity**, not security. The browser runs the coach logic on an in-memory copy of the learner files and saves the whole changed file back. That design is sound for one user, but the client data layer has gaps that can **double-apply or silently overwrite learner progress**. `profile.history` also grows without limit toward the server's 1 MB-per-file cap, and when it reaches the cap **every save will start failing**. Operationally, backups live on the same disk as the data, session logs are not backed up, and there is no rollback, monitoring or health endpoint.

**Verdict:** ready for its intended use (one learner, one Node process, one host) **after the two P0 data-integrity fixes**. It is not designed for multiple users or horizontal scaling, and that would need a different storage and auth model (section 11).

**Overall health score: 63 / 100.**

---

## 2. Project architecture overview

```
Browser (React 19 client components)                         Node server (Next.js 16 standalone)
──────────────────────────────────────                       ─────────────────────────────────────
(coach) pages → CoachShell ─┐                                proxy.ts: page gate (JWT cookie) + per-request CSP nonce
                            │                                /api/auth      PIN → HS256 JWT cookie (rate-limited)
api.ts  ── mutate queue ────┼─ GET/PUT /api/state ─────────▶ /api/state     storage.ts: whitelist, 1 MB/file,
  core/store.ts (SM-2,      │   (whole changed files,                        version check (409), O_EXCL lock,
  curriculum, motivation,   │    version number)                             tmp+rename, daily backup (14)
  ledger, sessions)         │                                /api/feedback  Gemini JSON (structured feedback)
  RemoteFS (in memory)      └─ POST /api/chat (SSE) ───────▶ /api/chat      Gemini stream → text/event-stream
  core/feedback.ts → offline heuristics or /api/feedback                     coach-prompt.ts: root CLAUDE.md as
                                                                             system instruction + curriculum block
DATA_DIR: profile.json, vocabulary.md, error_ledger.md, sessions/YYYY-MM-DD.md, backups/, .version, .lock
```

- **Stack:** Next.js 16 App Router (`output: 'standalone'`, webpack build), React 19, TypeScript 7, Tailwind 4, Motion, `jose`, `marked`, `@google/genai` 3.
- **Business logic runs in the browser** (`src/lib/core/*`); the server is a thin, guarded file store plus a Gemini proxy. The coaching rules live in the root `CLAUDE.md`, which is the system instruction sent to Gemini.
- **No database.** Persistence is plain files whose formats are fixed by `CLAUDE.md` §6 (Markdown tables and JSON).
- **No background jobs or schedulers.** Logging is `console.*`; there is no monitoring.
- **CI** (`.github/workflows/ci.yml`): `npm ci` → typecheck → test → build → smoke test of the standalone server.
- **Landing page:** one static HTML file with precompiled Tailwind, deployed by hand.

---

## 3. Health score

| Category | Score | Reasoning |
|---|---|---|
| Architecture | 7 | Clear split (thin server, client logic, file store) that fits a single learner. The whole-file sync over an in-memory copy is the source of the integrity issues, and it does not scale past one user. |
| Code Quality | 6 | Readable, well commented, consistent naming. But `completeActivity` is about 150 lines, `strict: false`, two stacked write queues, duplicated helpers and several unhandled promise rejections. |
| Security | 8 | Strong headers, CSP nonce + `strict-dynamic`, CSRF header, constant-time PIN compare, pinned JWT algorithm, body caps, path whitelist, sanitised Markdown. Gaps: a global lockout anyone can trigger, no token revocation, no Gemini cost limit, PIN length disclosed. |
| Performance | 7 | Fine for one user. Chat streaming re-renders the whole shell and re-parses every message on each chunk; all curriculum and task data is in the client bundle with no code splitting. Nothing was measured as slow. |
| Database / data | 5 | Atomic per-file writes and version checks are good. But history grows unbounded toward a hard cap, multi-file saves are not atomic as a set, there is no fsync, backups are same-disk and skip `sessions/`, and a renamed table heading wipes the table on the next write. |
| API Design | 7 | Small, consistent JSON contract (`api-contract.ts`), generic 500s, 409 conflicts. No rate limit on the Gemini routes, no health endpoint, the SSE `done` event is ignored by the client, and there is no versioning (acceptable for a private app). |
| Testing | 5 | 49 good unit tests on SM-2, curriculum, motivation, storage, auth and CSP. Missing: feedback generation, route handlers, `proxy.ts`, the client data layer (`mutate`, `RemoteFS`, SSE parser), components and E2E. No coverage tooling. |
| DevOps | 5 | CI with a real standalone smoke test and a lockfile. No health check, monitoring, error tracking, off-host backups, rollback, Dependabot or `npm audit` in CI; Node version is not pinned precisely. |
| Maintainability | 6 | Small codebase, good comments and developer notes. Very large functions in `store.ts` and `heuristics.ts`, a module-level FS singleton, unused exports, and a loose type system hide mistakes. |
| Documentation | 7 | README, DEPLOYMENT, `app/README`, `.env.example` and CHANGELOG are mostly accurate. Gaps: `TRUST_PROXY` is missing from `app/README.md`, `COACH_RULES_FILE` is undocumented, the CI trigger is described wrongly, and CHANGELOG dates differ from the commit dates. |
| **Total** | **63 / 100** | |

---

## 4. Category-by-category assessment

The detailed findings are in sections 5–10. In short:

- **Strengths:** defensive security posture, careful server-side storage (lock + version + atomic rename + whitelist), SM-2 and Can-Do engines that follow the spec, good accessibility in many places (focus traps, skip link, live region for chat outcomes, reduced motion), and CI that boots the real production server.
- **Weaknesses:** client-side failure handling around saves, unbounded growth of the profile, operational safety nets (backups, rollback, monitoring), and test coverage of the flows users actually touch.

---

## 5. Critical findings (P0)

> **Status (2026-12-11):** DI-01 and DI-02 are fixed (`app/src/lib/core/mutator.ts`, `HISTORY_LIMIT` in
> `app/src/lib/core/store.ts`, with tests), and so are CQ-01, CQ-02 and CQ-03 (queued focus refresh,
> `api.toggleInterest`, `app/src/lib/core/chat-events.ts`). Also addressed since: DB-01 (`sessions/` in the daily
> backup, Archive → Download backup, a restore procedure in DEPLOYMENT.md; an automatic off-host copy is still up to
> the owner), SEC-01 (a trusted-device cookie skips the global lock), OPS-01 (keep-the-previous-build rollback steps),
> the `/api/health` part of OPS-02, and TEST-01 (route, page-gate and feedback tests). The scores above describe the
> audited revision `14a49a2`.
>
> **Second pass (2026-12-11):** DB-02, SEC-05, CQ-04, CQ-06, CQ-09, CQ-10, DB-03, DB-04, PERF-01 to PERF-04,
> SEC-03, SEC-06, SEC-07, SEC-08, SEC-09, SEC-10, DOC-01 and the Node pin of OPS-02 are done (details in
> CHANGELOG.md). SEC-04 is a startup warning only: enforcing a minimum secret length or deriving the key with HKDF
> would sign everyone out, so that stays the owner's call. Still open: CQ-05 (`strictNullChecks` reports 262
> errors, most in `FeedbackCard`, `store`, `heuristics`, `WarmUp` and `DailyLoot`; best done file by file),
> CQ-07/08 (splitting `completeActivity`, five copies of `today()`/`cap()`), DB-05 (a restore button; the
> manual restore is documented), Dependabot and an uptime monitor (owner settings outside the code), and the
> off-host backup copy.

### DI-01: A failed save, then a retry, applies the activity twice. Confirmed.
- **Evidence:** `app/src/api.ts:22-39`, `app/src/lib/remote-fs.ts:70-88`.
  - `mutate` runs `op()` on the in-memory files, then `flush()`. Only a **409** reloads the files and replays the operation.
  - On any other failure the mutated files stay in memory and stay marked dirty. That covers a network drop, a 503 lock timeout (`storage.ts:84`), a 400 for a file over 1 MB, and a 401 for an expired session.
- **Impact:** the learner sees an error and retries, and the operation runs again on already-changed data. The result is double XP and double history entries, and an SM-2 review is applied twice (the word jumps two ladder steps). The next successful flush then saves the corrupted state permanently. There is no `beforeunload` guard, so closing the tab drops unsaved work.
- **Fix:** snapshot the dirty file map before `op()` and restore it when `flush()` fails for any reason other than 409. Alternatively, reload from the server after any failed flush. Add a test for "flush fails with 503, then retry".
- **Complexity:** low–medium. **Risk:** touches the one code path that every write goes through; cover it with tests first.

### DI-02: `profile.history` grows without limit until saves stop. Confirmed.
- **Evidence:** `app/src/lib/core/store.ts:270`, `:606` and `:663` push to `profile.history`, and nothing trims it. The server rejects any file over 1 MB (`app/src/lib/server/storage.ts:15`, `:128`).
- **Impact:** each review, activity or quick-play adds about 200–300 bytes, so daily use reaches the cap in roughly 6–12 months (an estimate; production data size was not checked). From then on **every save returns 400**. Because of DI-01 the failed changes then pile up in memory. This is a guaranteed future outage for an active learner.
- **Fix:** keep the last N entries (for example 1,000) in `profile.json` and roll older ones into `sessions/` or a `history/YYYY.json` archive. Make sure nothing reads more than the kept window. Add a test, and log a warning when a file passes about 70% of the cap.
- **Complexity:** low. **Dependencies:** check which features read history (the motivation streak, the Daily Loot).

---

## 6. Security findings

No Critical or High findings. Every item below was checked against the source.

| ID | Sev. | Finding | Evidence | Remediation |
|---|---|---|---|---|
| SEC-01 | Medium | **Anyone can keep the owner from signing in.** 30 wrong PINs from any mix of addresses in 15 minutes lock **everyone** out, and this can be repeated forever. Without `TRUST_PROXY` all clients share the address `local`, so 5 wrong PINs are enough. Existing sessions keep working. | `src/lib/server/rate-limit.ts:27`, `:42`, `:61` | Keep the per-IP lock. Turn the global brake into a delay instead of a hard lock. Confirm `TRUST_PROXY=1` in production. |
| SEC-02 | Low | Behind more than one proxy (CDN plus panel), the last `X-Forwarded-For` entry is the CDN's address, so all visitors share one bucket. Not verified against the production proxy chain. | `rate-limit.ts:64-65` | Add a hop-count setting, or use the header the platform guarantees. |
| SEC-03 | Low | No way to revoke tokens. Sign-out only clears the cookie, so a stolen token stays valid for up to `SESSION_DAYS` (default 7, max 90). | `src/app/api/auth/route.ts`, `env.ts:21-24` | Store a "tokens valid after" timestamp in `DATA_DIR`, check it in `verifySessionToken`, and add "sign out all devices". |
| SEC-04 | Low | Session secret strength is not enforced: production only checks it is non-empty. The signing key is `sha256(secret:seyyahname:pin)`; with no secret (allowed outside production) a token plus a numeric PIN can be brute-forced offline. | `src/lib/server/session.ts:11`, `env.ts:66` | Require at least 32 characters in production and derive the key with HKDF. |
| SEC-05 | Low | No rate limit or cost cap on the Gemini routes. Each chat call can carry about 150 KB of input; feedback up to 20,000 characters, with a retry. A stolen cookie or a client bug can run up cost. | `src/app/api/chat/route.ts`, `src/app/api/feedback/route.ts` | A per-session limit per minute or day, plus a budget cap on the Gemini key. |
| SEC-06 | Low | The unlock page tells unauthenticated visitors whether the PIN is numeric and how many digits it has. | `src/app/unlock/page.tsx:14-22` | Always render the single masked field (or make the digit layout a setting). |
| SEC-07 | Low | Chat history (the learner's own writing) stays in `localStorage` after sign-out. | `src/components/CoachChat.tsx:65`, `src/components/CoachShell.tsx:326-329` | Clear `coach.chat` and other learner keys in `logout`. |
| SEC-08 | Low | The stale-lock rule can delete a lock that is still held: after 15 seconds another process removes it, and the first process's `finally` then removes the second one's lock. Unlikely with a single process. | `src/lib/server/storage.ts:83`, `:91` | Put an owner token in the lock file and refresh it during long saves. |
| SEC-09 | Info | Some proxy-matcher exclusions are prefixes (`apple-icon…`, `opengraph-image…`), so paths such as `/apple-iconX` get a 404 page with no CSP. There is no user content there. | `src/proxy.ts:38` | End the patterns with `$`, or set a static fallback CSP in `next.config.ts`. |
| SEC-10 | Info | `style-src 'unsafe-inline'` (accepted trade-off). Client-supplied chat `context` can break out of its JSON fence in the prompt; this affects only the user, and Gemini has no tools. Raw Gemini errors go to the server log. `GEMINI_BASE_URL` would send the API key to any host it is set to (operator-controlled). | `csp.ts`, `coach-prompt.ts:72`, `gemini.ts:39`, `env.ts:40` | Optional: allow only https or localhost for `GEMINI_BASE_URL`; consider the `__Host-` cookie prefix. |

**Checked and correct:**
- Every API route checks the session itself; the proxy only gates pages.
- CSRF custom header on every mutating route, with no CORS headers sent.
- Constant-time PIN compare, a JWT pinned to `HS256` with issuer, scope and expiry checks, and HttpOnly / SameSite=Lax / Secure cookies.
- Body caps (4 KB auth, 256 KB feedback, 512 KB chat, 4 MB state) and a 1 MB cap per file.
- Writable-file whitelist plus date regexes, so no path traversal.
- Markdown: raw HTML escaped, link schemes allowlisted, images rendered as alt text.
- Allowlisted `next` redirect.
- Headers: nosniff, `frame-ancestors 'none'`, Permissions-Policy, HSTS.
- Generic 500 bodies.
- No secrets in git.

---

## 7. Performance findings

**Measured:** the build output (table above). There is no runtime profiling, so nothing here is a measured slowdown.

| ID | Sev. | Finding | Evidence | Fix |
|---|---|---|---|---|
| PERF-01 | Medium | Each streamed chat chunk re-renders the whole app frame. `Frame` calls `useChat()` only for `setDraft`, but the context value changes on every chunk. | `CoachShell.tsx:284`, `:338`; `CoachChat.tsx:86`, `:103-106` | Split chat state from actions into two contexts. |
| PERF-02 | Medium | Every chunk runs `marked.parse` again on **all** messages (up to 40 restored). | `CoachChat.tsx:175-182` | A memoised message component that caches its HTML; only the streaming message re-renders. |
| PERF-03 | Medium | All curriculum (66 KB) and task data (about 76 KB), plus `store`, `heuristics` and `feedback`, ship to every page; there is no `next/dynamic` anywhere. The largest app chunk is 261 KB. | `core/curriculum.ts:12`, `Studio.tsx:8-10`, `api.ts:5-6` | Lazy-load the skill modules (Speaking, Listening, Vault) and the task banks per skill. Fine for now; matters on mobile. |
| PERF-04 | Low | The Waveform `requestAnimationFrame` loop runs whenever the Speaking page is open, even when idle, and keeps animating under reduced motion (against the UI rules). | `Waveform.tsx:47-80` | Run it only while recording; stop it under reduced motion. |
| PERF-05 | Low | Each save re-sends the whole profile (and the whole vocabulary file when it changed). This grows with DI-02. | `remote-fs.ts:84` | Solved for practical purposes by DI-02. |

Done well: only changed files are sent; session logs load lazily, one at a time; the chat aborts the upstream request on disconnect.

---

## 8. Code quality findings

| ID | Sev. | Finding | Evidence |
|---|---|---|---|
| CQ-01 | Medium | **The focus refresh can overwrite a save that just happened.** `refreshOnFocus` calls `files.load()` outside the `mutate` queue. If a save starts while the load is pending, the load can finish afterwards, put back the pre-save files and clear the dirty set. The next operation then builds on stale data, and the version check still passes. | `api.ts:47-51` |
| CQ-02 | Medium | **`toggleInterest` overwrites the whole profile from React state** (`saveProfile({...profile, interests})`). Queued behind an activity, it erases that activity's XP, history and progress. `store.updateProfile` merges correctly but is never used. | `Studio.tsx:81-85`; `store.ts:104-119` |
| CQ-03 | Medium | **The client ignores the SSE `done` event.** A reply cut off by a proxy timeout or `maxDuration=180` is saved and shown as complete. A malformed event makes `JSON.parse` throw without cancelling the reader. | `src/api.ts:110-123`; `chat/route.ts:34` |
| CQ-04 | Medium | Unhandled promise rejections. | `Studio.tsx:77-85`; `QuickPlay.tsx:74-82` (the timer is also never cleared on unmount); `CoachShell.tsx:310` |
| CQ-05 | Medium | `"strict": false` and `"noImplicitAny": false` weaken what the typecheck can catch; for example `ms.at(-1).content` at `CoachChat.tsx:86` could be undefined. | `app/tsconfig.json:11-12` |
| CQ-06 | Medium | Microphone lifecycle. `getUserMedia` resolves after unmount or stop without checking `active`, so the mic indicator stays on. Speech recognition restarts after fatal errors in a loop. Blob URLs are never revoked. | `SpeakingModule.tsx:30-93` |
| CQ-07 | Low | Very large functions: `completeActivity` (~150 lines) and `heuristics.ts` (~380 lines). Two stacked write queues (`api.ts` `mutate` and `store.ts` `exclusive`). A module-level FS singleton (`useFileSystem`). | `store.ts:503-654`, `:53-58` |
| CQ-08 | Low | Duplication and dead code: "today" is implemented 5 times, `cap` 3 times; the overall-sub-band rule exists twice (`schema.ts:28`, `store.ts:135`); `updateProfile`, `migrateFiles` and `replaceTableRows` are unused; the client `writeAtomic` is a misleading no-op wrapper. | various |
| CQ-09 | Low | SM-2: an interval not on the ladder (for example `2d` from a hand edit) takes the "after 30 days" branch, so a Good review jumps it to about 75 days. Otherwise SM-2 matches the spec exactly. | `core/srs.ts:63` |
| CQ-10 | Low | Accessibility against the project's UI rules: several disabled controls do not say why (`CoachChat.tsx:168`, `:221`, `:229`; `SpeakingModule.tsx:302`; `WritingModule.tsx:133`), and the live transcript (`SpeakingModule.tsx:267`, `aria-live`) announces interim chunks. | as listed |

The sub-band threshold (three distinct T/I/E tasks, not reused within a level) and Can-Do mastery (three distinct tasks at 80%+, at the band's level or above) are implemented as specified.

---

## 9. Database (file storage) findings

There is no database. The "schema" is the file formats in `CLAUDE.md` §6, and it is enforced by parsing.

| ID | Sev. | Finding | Evidence |
|---|---|---|---|
| DI-01, DI-02 | P0 | See section 5. | |
| DB-01 | High | **Backups live on the same disk** as the data (`DATA_DIR/backups`, 14 snapshots), cover only the three main files (**`sessions/` is not backed up**), are taken only when a save happens, and ignore copy errors. A disk loss or a deleted folder loses everything; DEPLOYMENT.md only says "download the folder from time to time". | `storage.ts:112-120`, `:117` |
| DB-02 | Medium | **A renamed table heading wipes the table on the next write.** `findTable` matches headings exactly. If "Vocabulary Log" or "Active Errors" is renamed (CLAUDE.md invites the coach to edit these files), the parser finds no rows and the next write regenerates the file with only the new ones. Hand-written text outside the tables is also dropped. | `core/markdown.ts:72`; `store.ts:160`, `:186`, `:228-238`, `:303`, `:326` |
| DB-03 | Medium | A saved set of files is not atomic as a whole: each file is renamed in turn. `read()` takes no lock and reads `.version` last, so a GET during a save can mix versions. No fsync before rename. | `storage.ts:33-42`, `:146-151`, `:177` |
| DB-04 | Medium | Profile validation is shallow. `history`, `can_do_mastered` and `progress[].passed` are not checked as arrays, so a hand edit can crash `.push` or `.includes`. `normalizeProfile` trusts the derived `skills` over `skill_bands`, so an inconsistent edit resets bands to `.1` and saves that downgrade. A corrupt `profile.json` shows "Can't reach your data" with no restore from backup. | `core/schema.ts:20-22`, `:75-86`; `store.ts:99`; `CoachShell.tsx:307`, `:352` |
| DB-05 | Low | An unescaped `|` from a hand edit shifts columns; `withSrsDefaults` then "repairs" the shifted row and the next save makes it permanent. Pipe escaping done by the app itself round-trips correctly, and Turkish text is handled (`\p{L}`). | `store.ts:174-182`; `markdown.ts:14`, `:31` |

---

## 10. Testing gaps

The existing tests cover SM-2 transitions, curriculum mastery and level-up, motivation and Low-Effort Mode, Markdown sanitising, storage atomicity and concurrency, JWT, the rate limiter, `TRUST_PROXY`, body limits, config checks, Gemini request shape and abort, and the CSP.

**Missing, highest value first:**
1. **Client data layer** (`api.ts` `mutate`, `RemoteFS`): non-409 failures, a retry after failure (DI-01), and the refresh-during-save race (CQ-01). This is where the confirmed bugs are.
2. **`core/feedback.ts`** (`generateFeedback`, merging AI results with the heuristics, the offline fallback): the main user-facing flow, untested. The heuristics have only 3 tests.
3. **Route handlers** (`app/api/*`): PIN success and failure plus cookie flags, `/api/state` 409, and SSE framing (`done` and `error`).
4. **`proxy.ts`:** the redirect, the `next` allowlist and nonce injection (only the CI smoke test checks `/` → 307).
5. **History growth and file-size limits** (DI-02).
6. No component tests, no E2E (Playwright) for unlock → activity → save → reload, and no coverage report (`node --test --experimental-test-coverage` would give one for free).

---

## 11. Production readiness assessment

| Area | Status |
|---|---|
| Build and CI | ✅ typecheck, tests, build, standalone smoke test |
| Security baseline | ✅ good (see section 6) |
| Data integrity | ❌ until DI-01 and DI-02 are fixed |
| Backups and restore | ❌ same-disk only, sessions excluded, no restore procedure (DB-01) |
| Rollback | ❌ `git pull && npm ci && npm run build` in place overwrites `.next/standalone` under the running server; no previous build is kept |
| Health check | ⚠️ none; CI and uptime checks use `/api/auth` |
| Logging, monitoring, errors | ⚠️ `console.*` only; no error tracking or uptime alerts |
| Dependency hygiene | ⚠️ lockfile and `npm ci` are good; no Dependabot or Renovate, no `npm audit` in CI; caret ranges on major-sensitive packages |
| Runtime version | ⚠️ `engines: >=22`, but `npm test` runs `.ts` files directly, which needs Node ≥ 22.18 without a flag; CI uses a floating `22` and there is no `.nvmrc` |
| Scalability | By design, one process and one learner. The in-memory rate limiter, the per-process write queue and the whole-file sync all assume this. |

**What breaks when it scales:**
- **More data:** history hits the 1 MB cap (DI-02), and the vocabulary file and save payloads grow.
- **More devices at once:** more 409s; only one retry is made, so a second 409 surfaces as an error.
- **More than one process or instance:** the rate limiter becomes per instance; storage relies on a lock file on a shared disk.
- **More users:** not supported at all. There is one PIN, one data folder and no user identity; it would need a real datastore (SQLite or Postgres), per-user auth and server-side business logic.
- **More AI usage:** there is no cost control (SEC-05).

---

## 12. Technical debt inventory

| Item | Type | Size |
|---|---|---|
| Client save and failure model (snapshot and restore, queue the focus refresh, merge-only profile updates) | correctness | M |
| Unbounded history and no file-size monitoring | data | S |
| Same-disk backups that skip sessions; no restore UI or procedure | operations | S–M |
| `strict: false` TypeScript | type safety | M (gradual) |
| `completeActivity` and `heuristics.ts` size; duplicated helpers; unused exports | maintainability | M |
| Whole client bundle loaded eagerly | performance | S–M |
| Missing tests for feedback, the data layer, routes, proxy and E2E | testing | M–L |
| No monitoring, health endpoint, rollback or Dependabot | operations | S each |
| Docs drift (`TRUST_PROXY` in `app/README.md`, `COACH_RULES_FILE`, CI trigger, CHANGELOG dates) | docs | XS |

**Estimated technical-debt level: moderate.** It is concentrated in a few clear areas (the client save path, operations and tests), not spread across the codebase.

---

## 13. Prioritised remediation roadmap

Complexity scale: XS < 1 h, S < half a day, M 1–2 days, L more than 2 days.

### P0: Critical

| ID | Category | Description | Evidence | Business impact | Solution | Cx | Risks |
|---|---|---|---|---|---|---|---|
| DI-01 | Data integrity | A failed save, then a retry, double-applies the activity | `api.ts:22-39`, `remote-fs.ts:70-88` | Corrupted XP, history and SRS schedule | Snapshot and restore dirty files on a failed flush, or reload; add tests | S–M | Central write path; test first |
| DI-02 | Data integrity | `profile.history` grows until saves fail at 1 MB | `store.ts:270`, `:606`, `:663`; `storage.ts:15` | The learner eventually cannot save anything | Cap and archive the history; warn near the limit | S | Check what reads history |

### P1: High

| ID | Category | Description | Evidence | Business impact | Solution | Cx | Risks |
|---|---|---|---|---|---|---|---|
| DB-01 | Ops / data | Same-disk backups only; `sessions/` excluded | `storage.ts:112-120` | Total data loss on a disk or folder loss | Include `sessions/`; add an off-host copy (scheduled download or object storage); document the restore | S–M | Keep learner data private off-host |
| CQ-01 | Data integrity | The focus refresh races a save | `api.ts:47-51` | A just-saved change is silently overwritten | Route the refresh through the `mutate` queue | XS | none |
| CQ-02 | Data integrity | `toggleInterest` overwrites the whole profile | `Studio.tsx:81-85` | Lost XP and progress | Use `store.updateProfile` (merge) | XS | none |
| CQ-03 | Reliability | SSE `done` ignored; truncated replies look complete | `api.ts:110-123` | Silent half-answers from the coach | Require `done`; cancel the reader on error | XS | none |
| SEC-01 | Security / availability | The global PIN lockout can be triggered by anyone | `rate-limit.ts:27`, `:42`, `:61` | The owner cannot sign in on a new device | Global delay instead of a hard lock; confirm `TRUST_PROXY=1` | S | Keep the brute-force protection |
| DB-02 | Data integrity | A renamed table heading wipes the table | `markdown.ts:72`, `store.ts:228-238` | Vocabulary or ledger loss after a hand edit | Refuse to write when a non-empty file has no recognised table | S | none |
| OPS-01 | DevOps | No rollback; an in-place build replaces the running server | DEPLOYMENT.md update steps | A bad deploy means downtime with no quick way back | Build into a new folder and switch a symlink, or keep the previous `.next/standalone` | S | Hostinger panel limits (not verified) |
| TEST-01 | Testing | No tests for the data layer, feedback or routes | section 10 | Regressions in the flows users touch go unnoticed | Add tests for DI-01, CQ-01, `generateFeedback`, `/api/state` 409 and SSE | M | none |
| SEC-05 | Security / cost | No Gemini rate or cost limit | `chat/route.ts`, `feedback/route.ts` | Unbounded API spend | Per-session limit plus a key budget cap | S | none |

### P2: Improvements

| ID | Category | Description | Evidence | Solution | Cx |
|---|---|---|---|---|---|
| CQ-04 | Code quality | Unhandled rejections; QuickPlay timer leak | `Studio.tsx:77-85`, `QuickPlay.tsx:74-82`, `CoachShell.tsx:310` | try/catch with a visible message; clear timers | XS |
| CQ-06 | Code quality | Mic can stay on after unmount; recognition restart loop; blob URL leak | `SpeakingModule.tsx:30-93` | Check `active` after `getUserMedia`; stop on fatal errors; revoke URLs | S |
| PERF-01/02 | Performance | Chat re-renders and re-parses on every chunk | `CoachShell.tsx:284`, `CoachChat.tsx:175-182` | Split the context; memoised message HTML | S |
| PERF-03 | Performance | Everything ships eagerly | `Studio.tsx:8-10` | `next/dynamic` for the skill modules and task banks | S–M |
| PERF-04 / CQ-10 | UX / a11y | Waveform loop; disabled controls without a reason; chatty live region | as listed | Follow the project UI rules | S |
| CQ-05 | Type safety | `strict: false` | `tsconfig.json:11-12` | Turn on `strictNullChecks` first, then the rest, file by file | M |
| CQ-07/08 | Maintainability | Large functions, duplication, dead code | `store.ts`, `heuristics.ts` | Split `completeActivity`; share one `today()`; remove unused exports | M |
| CQ-09 | Logic | SRS interval not on the ladder jumps to about 75 days | `srs.ts:63` | Snap unknown intervals to the nearest ladder step | XS |
| DB-03/04/05 | Data | Set-atomicity, fsync, shallow validation, no restore UI | as listed | fsync plus a commit marker; validate arrays; offer "restore yesterday's backup" | M |
| SEC-03/04/06/07/08/09 | Security | Revocation, secret strength, PIN length shown, localStorage, lock owner, matcher | as listed | As in section 6 | S each |
| OPS-02 | DevOps | Health, monitoring, Dependabot, `npm audit`, Node pin | — | `/api/health`; an uptime check; `dependabot.yml`; `engines >=22.18` plus `.nvmrc` | S |
| DOC-01 | Docs | Doc drift | `app/README.md` env table; `DEPLOYMENT.md:110`; CHANGELOG dates; `COACH_RULES_FILE` | Fix the four items | XS |

---

## 14. Recommended next steps and answers

1. **Is this project production-ready?** Yes for its intended scope (one learner, one process), **once DI-01 and DI-02 are fixed and off-host backups exist**. It is not ready for multiple users or horizontal scaling, and was not designed for them.
2. **Five biggest technical risks:**
   1. Double-applied progress after a failed save (DI-01).
   2. All saves failing once `profile.json` reaches 1 MB (DI-02).
   3. Data loss from same-disk-only backups that skip session logs (DB-01).
   4. Silent overwrites from the focus-refresh race and the full-profile write (CQ-01, CQ-02).
   5. The owner being locked out by the global PIN brake (SEC-01).
3. **Fix immediately:** DI-01, DI-02, CQ-01, CQ-02 and CQ-03. Each is small and covered by a clear test.
4. **What breaks at scale:** see section 11. Profile size, repeated 409s across devices, the per-process rate limiter and lock, Gemini cost, and any second user.
5. **Most important architectural improvement:** make the client save path **transactional**. Each operation should run on a snapshot that is committed only when the server accepts it, through a single write queue (merging `mutate` and `exclusive`), with merge-style profile updates. Longer term, if more than one learner is ever planned, move the business logic server-side over SQLite.
6. **Technical debt:** moderate (section 12).
7. **Next 30 days:**
   - **Week 1:** fix DI-01, DI-02, CQ-01, CQ-02 and CQ-03, each with tests; include `sessions/` in backups.
   - **Week 2:** set up off-host backups with a documented restore; add a rollback-friendly deploy; add `/api/health` and an uptime check; turn the global PIN lock into a delay.
   - **Week 3:** tests for `generateFeedback`, the route handlers and `proxy.ts`; one Playwright smoke flow; coverage report in CI; Dependabot.
   - **Week 4:** P2 items (mic lifecycle, chat render performance, lazy modules, enabling `strictNullChecks`, fixing doc drift).
