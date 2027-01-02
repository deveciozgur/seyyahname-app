# Seyyahname: developer notes

The root `CLAUDE.md` is **not** a developer guide: it is the coaching rulebook that the app sends to Gemini as the
coach's system instruction (`app/src/lib/server/coach-prompt.ts`, copied next to the standalone server by
`app/scripts/standalone-assets.mjs`). Anything written there changes how the AI coach behaves. Keep development notes
here instead; this file is read by Claude Code only.

## Layout

- `app/`: the web app (Next.js 16 App Router, `output: 'standalone'`, Node server). Read `app/AGENTS.md` before
  writing Next.js code: this Next version differs from older docs.
- `landing/index.html`: the marketing page for seyyahname.com, one self-contained file.
- `README.md` (root) is the public project overview (features, stack, quick start); keep it in step with the app.
- `CHANGELOG.md`: dated release notes, newest first (`## YYYY-MM-DD`, then `### Docs` / `### App` style groups).
  Add a short entry with each notable change. `README.md` and `CHANGELOG.md` are written in English only.
- `DEPLOYMENT.md` (Hostinger setup, environment table) and `app/README.md` are the deployment references.
- Learner data at the repo root: `profile.json`, `vocabulary.md`, `error_ledger.md`, `sessions/`. Their formats are
  fixed by section 6 of the root `CLAUDE.md`; the app reads and writes the same files (`DATA_DIR` in production).
- UI copy is US English. Keep the proper nouns Özgür Deveci, Kadıköy, Ayşe and Yılmaz as they are.

## App commands (run in `app/`)

- `npm run build`: uses `next build --webpack` (Turbopack's PostCSS worker panics on the Hostinger host). `postbuild`
  copies `public/`, `.next/static/` and `CLAUDE.md` into `.next/standalone`.
- `npm start`: `node .next/standalone/server.js`.
- The signed-in pages (`app/src/app/(coach)/layout.tsx`) are `force-dynamic` on purpose. Prerendered pages go out
  with `s-maxage=31536000`, and Hostinger's CDN caches them in front of the `proxy.ts` gate: it served the Studio frame to
  signed-out visitors and would keep serving stale HTML after a deploy.
- Security headers: `proxy.ts` sets a per-request CSP with a script nonce (`app/src/lib/server/csp.ts`); the root
  layout reads `x-nonce` for the theme script, which makes every page dynamic. A new inline `<script>` needs that
  nonce. HSTS (180 days, no `includeSubDomains`) comes from `next.config.ts` in production only.
- `npm test`: Node's test runner over `src/lib/core/*.test.ts` and `src/lib/server/*.test.ts`, with
  `scripts/test-hooks.mjs` mapping `next/server` for Node. Node cannot resolve the `@/` alias, so route files,
  `proxy.ts` and everything under `src/lib` import with relative `.ts` paths (`routes.test.ts` calls the handlers).
- `npm run test:components`: Vitest and Testing Library in jsdom over `tests/components`, with `@/api` mocked.
- `npm run test:browser` (after a build): Playwright over `tests/browser`, against the standalone server on port 3197
  with a stand-in Gemini on 3198. Once per machine: `npx playwright install chromium`.
- `npm run typecheck`: `tsc --noEmit`. `strictNullChecks`, `noImplicitAny`, `noUnusedLocals` and
  `noUnusedParameters` are on and act as the lint gate (there is no ESLint config); `strict` itself stays off.
  Shared shapes (`Profile`, `ActivityInput`, `Feedback`, `Task`) live in `src/lib/core/types.ts`; the practice
  modules take `ModuleProps<T>` from `src/lib/useActivity.ts`. A `useState` setter passed to `Segmented` needs its
  `NoInfer` on `onChange` (already there): do not remove it.
- Environment: `APP_SECRET_PIN`, `APP_SESSION_SECRET`, `SESSION_DAYS`, `DATA_DIR`, `DATA_STORE`, `GEMINI_API_KEY`, `GEMINI_MODEL`,
  `GEMINI_FALLBACK_MODEL`, `GEMINI_BASE_URL`, `COACH_RULES_FILE`, `TRUST_PROXY`, `AI_DAILY_LIMIT`, `UNLOCK_DIGIT_BOXES`, `APP_TZ`, `PORT`, and `SITE_URL` (read at runtime; defaults to
  `https://app.seyyahname.com` in production). See `app/.env.example`; never commit a real `.env`.

## Learners

- The owner is the `APP_SECRET_PIN` account; its files are in `DATA_DIR` itself. Added learners live in
  `DATA_DIR/learners/<id>/` and are listed in `DATA_DIR/learners.json` (`app/src/lib/server/learners.ts`).
- `DATA_STORE=sqlite` swaps `createStorage(dir)` for `createSqliteStorage` (`lib/server/storage-sqlite.ts`): the same
  `Storage` interface, the same file names and text, as rows in `DATA_DIR/seyyahname.db` (`node:sqlite`, loaded with
  `process.getBuiltinModule` so the bundler and file mode never need it). A change to one store's behavior goes into
  both. There the three main files are record rows (`lib/core/records.ts`: `splitFile` / `joinFile`, lossless or the
  file stays text); a new column in `vocabulary.md` or `error_ledger.md` comes from the schemas in `store.ts`, and an
  existing database then needs an `ALTER TABLE` in `open()`. Off by default; production has run on it since 2026-12-13.
- Every route takes the learner from `assertAuthenticated(req)` and passes it to `storage(who.learner)` and
  `assertAiQuota(who.learner)`: a new route must do the same, never call `storage()` bare for learner data.
- `POST /api/coach` runs `lib/core/store.ts` on the server (`lib/server/coach.ts`): the store finds the request's
  files through `AsyncLocalStorage`, and "now" follows `APP_TZ` there. A new server-side action is added to
  `COACH_OPS` (`api-contract.ts`) and `OPS` (`coach.ts`), with its input checked there, and called from `api.ts`
  with `remote()`. An action must be safe to repeat (a lost response is retried).
- The browser's copy of the files is read-only (`RemoteFS.write` throws; `PUT /api/state` answers 410). Reading,
  listening and quick play are graded by the `task` and `quickPlay` actions (`lib/core/grading.ts`); writing and
  speaking go to `POST /api/feedback` (`runWrittenTask` in `coach.ts`), which writes the feedback and saves the task.
  A route never takes a score, a level, a prompt or file contents from the client.

## Local development

- Copy `app/.env.example` to `app/.env.local` (git-ignored by `.env*`). Use a local `APP_SECRET_PIN`, never the
  production one; generate `APP_SESSION_SECRET` with `crypto.randomBytes(32).toString('hex')` written straight to the
  file. `GEMINI_API_KEY` is optional (without it the Coach chat is off and offline feedback runs).
- Production (Hostinger) runs each deploy from `hbuilds/versions/<deploy id>/nodejs/`: a relative `DATA_DIR` there is
  emptied by every deploy, so it must be an absolute path outside `hbuilds` (`DEPLOYMENT.md`).
- `DATA_DIR=data`: `app/data/` is created from the templates on first run and is git-ignored. Never download or edit
  the production learner data.
- CI uses Node 22; local development on Node 24 also works (`engines` is `>=22.18`: `@google/genai` 3 needs 22,
  and `npm test` runs `.ts` files directly, which needs 22.18 without a flag). `.nvmrc` at the root says `22`.
- `npm start` (standalone) does not read `.env.local`; pass variables on the command line. Production cookies are
  `Secure`: Chrome accepts that on localhost, Safari may not.
- To test signed-in routes, `POST /api/auth` with `{"pin": …}` and the `x-requested-with: seyyahname` header, then
  send the returned cookie. Read the PIN from `.env.local` inside the script; never print it.
- The preview configuration (`.claude/launch.json`, `app-dev`) runs the dev server on port 3020, because another
  project on this machine uses 3000. `npm run dev` typed by hand in `app/` still uses 3000.
- Windows: stopping the dev server from a tool can leave Next's `start-server.js` child listening on its port (3020
  from the preview, 3000 by hand); check the port and stop that process. `core.autocrlf` is `true`, so files copied
  in with LF endings differ only by line endings.
- `npm ci` warns that `@google/genai` and `protobufjs` install scripts are not in npm's allow-scripts list; the app
  does not need them approved.
- graphify (`/graphify`) keeps a local knowledge graph in `graphify-out/` (git-ignored); use it for architecture
  questions. `.graphifyignore` leaves `.claude/` and `.agents/` (third-party skill docs) out of the graph.

## Landing page

- Tailwind is compiled into the inline `tailwind` style block in `<head>`. After changing classes run
  `node landing/build-css.mjs` (config: `landing/tailwind.config.js`). The script stops without writing if its
  markers do not appear exactly once.
- Icons are Phosphor SVGs in the sprite right after `<body>`; add a `<symbol>` to use a new one.
- Deploy by uploading `landing/index.html` and `landing/favicon.ico` (zip them as `landing-page.zip` if the panel
  wants an archive; the zip is not kept in the repo). The page head carries the icon inline; `favicon.ico` is the same
  mark for clients that request `/favicon.ico` directly.

## UI rules (from the UI UX Pro Max reviews of both surfaces)

- Text is at least 12px. Text contrast is at least 4.5:1 in both themes, including on the `-soft` accent tints
  (tokens in `app/src/app/globals.css`).
- Disabled controls stay readable (no opacity fades) and say why they are disabled (`aria-describedby`).
- Motion that loops for more than 5 seconds has a visible Pause control or stops within 5 seconds; reduced motion
  stops it. `[hidden]` must win over display utilities.
- Streaming or animated content reserves its space: no layout shift.
- Sticky UI must not cover the focused element (`scroll-padding-top` on the landing page, `keepFocusVisible` in
  `CoachChat`).
- Live regions announce outcomes, not streamed chunks. Modals move focus in, trap Tab, close on Escape and return
  focus. Each app page starts with a "Skip to content" link. Markdown headings render one level lower
  (`app/src/lib/markdown.ts`), so a page keeps a single `h1`.

## UI UX Pro Max skill

- Installed in `.claude/skills/ui-ux-pro-max` with `npx ui-ux-pro-max-cli@2.15.0 init --ai claude`, together with its
  six companion skills (banner-design, brand, design, design-system, slides, ui-styling). To reinstall or update
  without touching the existing folders, run `init` in an empty folder and copy only the skills you need.
- Search it with `python3 -B .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux` (`-B` keeps
  `__pycache__` out of the tree). On Windows `python3` is the Microsoft Store alias; use `python -B` or `py -3 -B`.
- The companion skills' Python scripts follow the same `-B` rule; `design`'s logo and icon generators need a Gemini
  key.
- Its generated design-system suggestion (claymorphism, purple primary) does not fit this product; keep the existing
  dark, champagne-accent direction.

## Git

- The repository is `https://github.com/deveciozgur/seyyahname-app.git` (renamed from `seyyahname` on 2026-11-30;
  the old URL still redirects, but use the new one in docs and remotes).
- Work on `main` and push to `origin main`. Commit as `gamedev.ist`, the author of the existing history.
- Conventional commit messages (`fix(app): …`, `docs(claude): …`). Commit, push and deploy only after the owner
  approves. Never change Hostinger settings, `.github/workflows/ci.yml` or production environment variables.
- Fetch before committing: `origin/main` also receives commits from the cloud sessions and GitHub web uploads.
