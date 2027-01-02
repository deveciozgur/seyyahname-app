# Seyyahname AI Coach v2: Deploying to a Node.js Server

Seyyahname runs as a single Node.js server: the pages, the lock screen, the data files and the Gemini connection all live in one process. There is no separate PHP bridge or static bundle.

## How it works

| Part | Where | What it does |
|---|---|---|
| Interface | `app/src/app/(coach)/*`, `/unlock` | Next.js App Router pages. The browser shows a read-only copy of the files; the coaching logic (SM-2, sub-bands, curriculum, error ledger) runs on the server. |
| Gate | `app/src/proxy.ts` | Without a session, every page redirects to `/unlock`. |
| API | `/api/auth`, `/api/state`, `/api/coach`, `/api/learners`, `/api/feedback`, `/api/chat`, `/api/backup`, `/api/restore`, `/api/health` | PIN → JWT session cookie; atomic reads and writes of the data files; Gemini JSON feedback and streaming chat; backup download and restore; a public health check. |
| Rules | `CLAUDE.md` | Copied into `.next/standalone/` at build time and sent to Gemini as the system instruction. |
| Data | `DATA_DIR` (default `app/data/`) | `profile.json`, `vocabulary.md`, `error_ledger.md`, `sessions/`, plus `.version` (save counter), `.lock` (brief, during a save), `.commit.json` (only while a save is being written; finished on the next start if the server stopped mid-save), `.limits.json` (PIN lockouts and the day's AI call count; safe to delete, which resets both) and `backups/`. Created from templates on the server's first request; a file that disappears while the server runs is reported (503, server log) instead of being silently recreated empty. |

The marketing site for the root domain is a separate, self-contained page in `landing/index.html` (one file, nothing else to upload: put it in `public_html`. After editing classes in it, run `node landing/build-css.mjs` to recompile the inlined Tailwind CSS).

## Keep the data outside the deploy folder

Some hosts build every deploy into a folder of its own and start the server there. Hostinger's Node.js apps run from `hbuilds/versions/<deploy id>/nodejs/` and keep only the last few versions. A relative `DATA_DIR` (the default `data`, or `./data`) is then a folder inside that version: each deploy, and so each push to `main` with auto-deploy on, starts from the empty templates, and the previous data goes away with its version folder. Nothing reports this; the app is healthy and the learner is back at A1.1.

- Set `DATA_DIR` to an absolute path outside the deploy folders, next to `hbuilds` and `public_html` and not inside either: on Hostinger `/home/USER/domains/DOMAIN/seyyahname-data` (`USER` is the FTP user name under Plan details). The app creates the folder.
- After changing it, restart or redeploy and check that `/api/health` answers 200 and that the folder appears in the file manager. A 503 means the path is wrong or not writable: put the old value back.
- To carry existing data over, download a backup first (Archive → Download backup) and copy its files into the new folder as in "Restore by hand".
- Check once that it holds: finish a task, deploy again, and look for the task in Archive.
- The same applies to `DATA_STORE=sqlite`: the database is a file in `DATA_DIR`.

## Requirements

- **Node.js 22.18 or later** (22 LTS recommended; the Gemini SDK needs 22, and the tests run TypeScript directly, which needs 22.18). On shared hosting, the control panel must offer a "Node.js application" feature (cPanel "Setup Node.js App", Plesk "Node.js", DirectAdmin, Hostinger, etc.). Plans that only offer PHP/FTP will not work.
- Write access to the data folder.

## 1. Get the code onto the server

```bash
git clone https://github.com/deveciozgur/seyyahname-app.git seyyahname
cd seyyahname/app
npm ci
npm run build          # creates .next/standalone/ and copies public/, static/ and CLAUDE.md into it
```

When `npm run build` finishes, every `/api/*` route is listed as `ƒ (Dynamic)`.

The production build uses Webpack (`next build --webpack`). Turbopack's PostCSS step runs in a child Node process that some shared hosts (for example Hostinger) cannot reach, which crashes the CSS build with a `TurbopackInternalError`. `npm run dev` still uses Turbopack locally.

## 2. Environment variables

Open the panel's "Environment variables" section (template: `app/.env.example`). Keep secrets there, not in an `app/.env` file: the build removes `.env` files from `.next/standalone`, so they would not reach the running server anyway.

| Variable | Required | Description |
|---|---|---|
| `APP_SECRET_PIN` | **Yes** | The PIN the lock screen asks for. If empty, the API returns 503; in production it also returns 503 while the PIN is `change-me` or shorter than 8 characters. |
| `APP_SESSION_SECRET` | **Yes** (in production) | A long random string that signs the session JWT. Changing it signs everyone out. In production the API returns 503 while it is empty. Generate one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `TRUST_PROXY` | Behind a proxy | Set to `1` when a reverse proxy (the hosting panel, Nginx) sits in front of the app and appends the visitor address to `X-Forwarded-For`. Leave it empty without a proxy: the client could forge that header, so it is ignored and the PIN lock counts all visitors as one address. |
| `GEMINI_API_KEY` | Recommended | Enables the coach chat and AI feedback. Without it, the offline feedback engine runs. |
| `GEMINI_MODEL` | No | Defaults to `gemini-flash-latest` (Google's current Flash model). |
| `GEMINI_FALLBACK_MODEL` | No | Defaults to `gemini-3.5-flash-lite`. When `GEMINI_MODEL` answers 503 ("experiencing high demand") or 429 (its quota is used up; on the free tier each model has its own), or stays silent too long (chat: no first word in 15 seconds; feedback: no answer in 45), the same request goes once to this model; the server log says so. `off` turns the fallback off. A versioned name: replace it when Google retires that model. |
| `DATA_DIR` | No | Data folder. Relative paths start at the `app/` folder; safest is an absolute path outside the app (`/home/USER/seyyahname-data`). **On a host that builds every deploy into a new folder, a relative path loses the data on each deploy**; see "Keep the data outside the deploy folder" below. |
| `DATA_STORE` | No | Leave empty to keep the coach files as files in `DATA_DIR` (the default). `sqlite` keeps them as rows in `DATA_DIR/seyyahname.db` instead; see "SQLite store" below before setting it. Needs Node 22.13 or newer. |
| `SESSION_DAYS` | No | Session length in days (default 7, at most 90). |
| `AI_DAILY_LIMIT` | No | Gemini calls (chat messages plus AI feedback) allowed in any 24 hours, default 300; there is also a fixed limit of 15 per minute. Past it the chat says so and Studio shows offline feedback. Set a budget on the Gemini key as well. |
| `UNLOCK_DIGIT_BOXES` | No | `1` shows digit boxes on the lock screen for a numeric PIN of 4-8 digits. Off by default: the boxes reveal the PIN's length to anyone who opens the page. |
| `COACH_RULES_FILE` | No | Path to the coach rulebook (`CLAUDE.md`) when it is not next to the server; the build copies it into `.next/standalone` already. |
| `GEMINI_BASE_URL` | No | Tests only: a stand-in Gemini endpoint. Only `https://` or `http://` on localhost is accepted, because the API key is sent there. |
| `SITE_URL` | No | Public address for canonical links and share previews (OpenGraph/Twitter). Every page is rendered per request (the Content Security Policy nonce requires it), so a change takes effect on restart. Defaults to `https://app.seyyahname.com` in production. |
| `APP_TZ` | No | IANA time zone of the learner (default `Europe/Istanbul`). Names the daily backup folders and the backup zip by the learner's day when the server runs on UTC. |
| `HOSTNAME` | No | Address `server.js` listens on (default all interfaces). Behind Nginx on a VPS set `HOSTNAME=127.0.0.1`, so the app is reachable only through the proxy. |
| `PORT` | Set by the panel | Port for `npm start` (default 3000). |

## 3. Start the app

**Hosting panel (cPanel / Plesk / Hostinger):**
- Application root: `seyyahname/app`
- Startup file: `.next/standalone/server.js`
- Node version: 22
- Save and click "Restart". The panel provides `PORT` itself; `server.js` reads it.

**VPS (pm2 + Nginx):**

```bash
cd seyyahname/app
PORT=3000 pm2 start npm --name seyyahname -- start
pm2 save
```

Start it with `HOSTNAME=127.0.0.1` as well, so port 3000 is not open to the internet, and route traffic in Nginx with `proxy_pass http://127.0.0.1:3000;`. Add `proxy_buffering off;` so the chat streams; the API already sends `X-Accel-Buffering: no`. For the real visitor IP add `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` and set `TRUST_PROXY=1` for the app, and for HTTPS add `proxy_set_header X-Forwarded-Proto $scheme;`.

## 4. Migrating data from the PHP version

Your progress from the old installation lives in the server's `data/` folder (`profile.json`, `vocabulary.md`, `error_ledger.md`, `sessions/`).

1. Download the `data/` folder from the old server over FTP.
2. Copy it as-is into `DATA_DIR` on the new server (default `app/data/`). Files such as `.version` or `backups/` may come along; they are harmless.
3. Restart the app. The file formats have not changed; no key is deleted or renamed.

The saved theme preference moves to a new browser key (`seyyahname.theme`), so it resets to the default (System) once. Old session cookies are no longer valid; entering the PIN once is enough.

## 5. Security

- **The data folder is not reachable from the web:** Next.js only serves `public/` and the build output; `DATA_DIR`, `.env` and `CLAUDE.md` cannot be read from any URL.
- **Session:** a correct PIN produces an expiring JWT (default 7 days) signed with HS256 via `jose`. Cookie: `seyyahname_session; HttpOnly; Path=/; SameSite=Lax; Secure` (always `Secure` in production and behind HTTPS). **Archive → Sign out other devices** ends every other session and trusted device at once (it writes `DATA_DIR/.sessions-valid-after`; tokens issued before it stop working), for a lost phone or a shared computer. A session secret shorter than 32 characters is logged as weak at startup. **Lock** also removes the coach chat and unsent writing drafts from that browser.
- **PIN comparison:** constant-time (`timingSafeEqual`).
- **Rate limiting:** 5 wrong PINs from one IP lock that IP for 15 minutes; 30 wrong attempts across all IPs lock everyone out for 15 minutes, except trusted devices. A correct PIN also sets `seyyahname_device` (`HttpOnly; Path=/api/auth`, 365 days), which grants no access by itself: that browser skips the global lock and gets its own per-IP count, so strangers' wrong PINs cannot lock the owner out. Changing the PIN or `APP_SESSION_SECRET` revokes these cookies too. With `TRUST_PROXY=1` the IP is the last `X-Forwarded-For` entry, the one added by the reverse proxy (entries written by the client are ignored). Without it the proxy headers are not trusted and every request counts as one address, so a forged header cannot reset the lock.
- **Cross-site requests:** every request that changes data must carry the `x-requested-with: seyyahname` header; together with the `SameSite=Lax` cookie this blocks cross-site requests.
- **Saving:** only `profile.json`, `vocabulary.md`, `error_ledger.md` and `sessions/YYYY-MM-DD.md` can be written (at most 1 MB each; `profile.json` must be a valid JSON object). Writes go to a temporary file, are flushed to disk (`fsync`) and moved into place with an atomic `rename`; a lock file (holding an owner token) prevents two simultaneous writes, and full reads wait for a save in progress, so a read never mixes two saves; a version number stops two devices from overwriting each other (409 → the latest data is reloaded and the operation retried).
- **Headers:** `X-Powered-By` is off; `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` (microphone for this site only) are sent. API responses are `no-store` and `noindex`.
- **Content Security Policy:** `proxy.ts` sends a per-request CSP (`app/src/lib/server/csp.ts`). Scripts run only with that request's nonce (`'strict-dynamic'`, no `unsafe-inline` or `unsafe-eval` in production); the browser connects to and loads images only from the app itself (audio also from `blob:` URLs, for playing back the learner's own recording); plugins (`object-src 'none'`), framing (`frame-ancestors 'none'`), foreign `<base>` URLs (`base-uri 'self'`) and foreign form targets (`form-action 'self'`) are blocked. Styles allow `'unsafe-inline'` (React style attributes and motion). Because the root layout reads the nonce, every page is rendered per request.
- **HSTS:** in production `next.config.ts` sends `Strict-Transport-Security: max-age=15552000` (180 days, this host only, no `includeSubDomains`), so browsers keep using HTTPS.
- **AI cost brake:** `/api/chat` and `/api/feedback` together allow 15 Gemini calls per minute and `AI_DAILY_LIMIT` (default 300) in any 24 hours; past that the chat answers 429 with `Retry-After`, and writing and speaking get offline feedback from the server. Also set a budget on the Gemini key in Google AI Studio.
- **Coach files edited by hand:** if a table heading in `vocabulary.md` or `error_ledger.md` is renamed, the app finds the table by its columns; if it finds rows it cannot place, it refuses to save that file (an error asks to restore the headings) instead of writing it back without them. An inconsistent `profile.json` edit is repaired without moving a skill to a lower band.
- **Errors:** unexpected server errors reach the browser only as a generic message (also in the chat stream); the details go to the server log.
- **Anonymous lock screen:** `/unlock` shows only a single masked PIN field and a sign-in button, with a neutral tab title, so it does not reveal whether the PIN is numeric or how long it is (`UNLOCK_DIGIT_BOXES=1` brings back digit boxes for a numeric PIN). Note: for share previews, the page head (invisible meta tags) contains the Seyyahname name and description.

## 6. Updating

Keep the running build and commit before you build, so you can go back in a minute if the new one fails:

```bash
cd seyyahname
git rev-parse HEAD > ../seyyahname-previous-commit              # the commit that runs now
rm -rf ../seyyahname-previous-build && cp -r app/.next/standalone ../seyyahname-previous-build
git pull
cd app && npm ci && npm run build
# "Restart" in the panel, or: pm2 restart seyyahname
# The build replaces .next/standalone while the old server still runs from it. On a busy VPS, build in a second
# checkout and swap the folders instead, so the running server never serves half-written files.
curl -fsS https://app.seyyahname.com/api/health                 # {"ok":true}
```

**Rollback** (the build failed, the health check does not answer `{"ok":true}`, or the app misbehaves):

```bash
cd seyyahname/app
rm -rf .next/standalone && cp -r ../../seyyahname-previous-build .next/standalone
# "Restart" in the panel, or: pm2 restart seyyahname
cd .. && git checkout "$(cat ../seyyahname-previous-commit)"     # keep the code in step with the build
```

`git checkout` of a commit leaves the folder on a detached HEAD; `git checkout main` returns to the latest code for the next update. The data folder sits outside the build output, so updates and rollbacks never touch your progress.

**Health check:** `GET /api/health` answers `{"ok":true}` (200) when the server is configured and the data folder is readable, and `{"ok":false}` (503) otherwise; the server log says why. It is public and reveals nothing else, so an uptime monitor (for example a free UptimeRobot check every 5 minutes) can call it.

## 7. Backups

- **Several learners:** the owner's files are in `DATA_DIR` itself; each learner added under Archive → Learners has the same files in `DATA_DIR/learners/<id>/` (with their own `backups/`), and `DATA_DIR/learners.json` lists them with hashed PINs. Download backup and Restore work on the signed-in learner's files only, so an off-server copy of everyone means copying the whole `DATA_DIR`.

- **SQLite store (`DATA_STORE=sqlite`, optional):** every learner's `profile.json`, `vocabulary.md`, `error_ledger.md`, session logs, save counter and backups are rows in one file, `DATA_DIR/seyyahname.db` (SQLite keeps `seyyahname.db-wal` and `seyyahname.db-shm` next to it while the app runs). Everything in the app works the same, including Download backup and Restore.
  - **Switching on:** set the variable and restart. Check `/api/health`: 503 means the database could not be opened (the server log says why, for example a Node older than 22.13); remove the variable to go back. The first request of each learner copies their files, counter, session logs and `backups/` into the database and logs it.
  - **The files on disk are not deleted and not updated afterwards.** Removing the variable makes the server work on them again, as they were at the switch: practice done in between is only in the database. To carry it over, use Download backup first and restore that zip by hand. Setting the variable again continues from the database, not from the files; to copy the files in afresh, stop the app and delete the three `seyyahname.db*` files.
  - **Off-server copy:** Download backup as before, or stop the app and copy `seyyahname.db` (with `-wal` and `-shm` if they exist). Restore by hand: with the app stopped, put those files back.
  - **Tables:** `words` (one row per vocabulary entry), `patterns` and `watchlist` (the error ledger), `events` (the profile's history, with `date`, `event`, `skill`, `score`), `files` (the rest of the profile and the session logs), `backups` (the files as text) and `learners` (the save counter). The app writes the three main files from these rows, so they can be read with any SQLite tool; a change made to a row by hand shows in the app, and each save by the app rewrites the rows of the file it changed.
  - `learners.json`, `.limits.json` and `.sessions-valid-after` remain files. A removed learner's rows stay in the database under their id.
- **Automatic:** before the first save of each day, the three main files and `sessions/` are copied to `DATA_DIR/backups/YYYY-MM-DD/`; the last 14 copies are kept. They sit on the same disk as the data, so they do not survive a lost disk or a deleted folder.
- **Off the server:** in the app, **Archive → Download backup** (`GET /api/backup`, signed in) downloads every coach file (`profile.json`, `vocabulary.md`, `error_ledger.md`, `sessions/*.md`) as one `.zip`. Download it regularly, for example weekly, and keep it somewhere other than the server.
- **Restore in the app:** Archive → Restore a backup lists the daily copies on the server (the start of each of the last 14 days). Pick one and confirm: `profile.json`, `vocabulary.md` and `error_ledger.md` are replaced (session logs stay), other open devices reload, and the replaced files are kept as "Before the restore at <time>" (`DATA_DIR/backups/before-restore-YYYYMMDDTHHMMSS/`, the last 5 restores). Restoring the newest of those undoes the restore. Each restore also takes the day's automatic copy first, if there is none yet.
- **Restore by hand** (a downloaded zip, or when the app does not start): stop the app, unzip the backup (or take a `backups/YYYY-MM-DD/` folder) and copy its files into `DATA_DIR`, keeping `sessions/` as a subfolder. Delete `DATA_DIR/.version` (and `.commit.json`, if present) so open browsers reload instead of saving over the restored files, then start the app. The server sets a fresh save counter from the clock, so it never goes backwards.

## 8. Continuous integration

`.github/workflows/ci.yml` runs `npm ci`, `npm audit`, `npm run typecheck`, `npm test`, `npm run test:components`, `npm run build`, `npm run test:e2e` and `npm run test:browser` on every push to `main` and on every pull request.

It then smoke-tests the standalone build: it starts `npm start` on port 3100 with CI-only `APP_SECRET_PIN`, `APP_SESSION_SECRET` and a temporary `DATA_DIR`, and checks that `GET /api/auth` answers `"authenticated":false`, `GET /api/state` answers 401 and `/` redirects (307) to the lock screen. The server runs in production mode, so the CI PIN must meet the production rules (8+ characters, not `change-me`).

The end-to-end check, `npm run test:e2e` (`app/scripts/e2e.mjs`), runs after the build, in CI and by hand: it starts the standalone server on port 3199 with a throwaway data folder and a generated PIN, and walks the lock screen, a wrong PIN, sign-in, a reading task graded by the server, a new word, the backup zip, a restore and sign-out, once with the file store and once with `DATA_STORE=sqlite`. It needs no Gemini key and no browser, so it does not cover the AI replies or what the pages show.

Two more suites cover what the learner sees. `npm run test:components` (`app/tests/components`) renders the coach chat, the reading task, the warm-up and the feedback card in jsdom with the API client mocked. `npm run test:browser` (`app/tests/browser`), after the build, opens the standalone server in Chromium on port 3197 with a throwaway data folder, a generated PIN and a local stand-in for Gemini (port 3198): lock screen, a reading task, a word saved from the chat, and every page on a desktop and a phone screen. Neither needs a Gemini key. A new machine needs `npx playwright install chromium` once.

The smoke test runs without a proxy and leaves `TRUST_PROXY` unset. In production behind the hosting panel or Nginx, set `TRUST_PROXY=1` (see the environment table) so the PIN lock tells visitors apart.

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| "APP_SECRET_PIN is not set" | Add the environment variable in the panel and restart the app. |
| The data folder cannot be prepared | Give write access to the `DATA_DIR` folder, or set a writable absolute path. |
| The PIN is correct but the lock screen keeps coming back | The site may be served over HTTP (a `Secure` cookie is only stored over HTTPS). Use HTTPS; behind a proxy, make sure `X-Forwarded-Proto` is sent. |
| Chat replies arrive all at once instead of streaming | The reverse proxy is buffering the response: set `proxy_buffering off;` in Nginx. |
| `TurbopackInternalError` / PostCSS panic during the build | Make sure the build runs `next build --webpack` (the `build` script in `app/package.json`). |
| "Gemini model … was not found" | Fix the variable the message names: `GEMINI_MODEL` (e.g. `gemini-flash-latest`) or `GEMINI_FALLBACK_MODEL`. |
| "Gemini error (503)" or "Gemini rate limit reached" | Google's model is short of capacity, or the key's quota for it is used up, and the fallback model answered the same (or is `off`). Try later (the free tier's daily quota resets once a day), or set `GEMINI_MODEL` to another model. |
| "Gemini rejected the API key" | Check `GEMINI_API_KEY`. |
| Page styles do not load | The `postbuild` step may not have run after `npm run build`: `node scripts/standalone-assets.mjs`. |
