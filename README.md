# Seyyahname

Seyyahname is a personal AI English coach for Turkish-speaking learners. It takes a learner from A1 to C2 across speaking, writing, reading and listening, assessing progress against CEFR Can-Do statements and scheduling vocabulary review with SM-2 spaced repetition.

The repository holds the web app (`app/`), the marketing page for seyyahname.com (`landing/`) and the coaching rules (`CLAUDE.md`) that the app sends to Gemini as the coach's system instruction.

## Features

- **Four skill modules:** speaking (live dictation and voice playback), writing, reading and listening (speech synthesis), each with Transactional, Interactional and Evaluative tasks.
- **CEFR curriculum:** 12 sub-bands (A1.1 to C2.2) with grammar targets, lexical domains, Can-Do statements and Turkish L1 interference alerts. The next sub-band opens once all four Can-Dos of the active one are mastered.
- **Feedback:** strength first, then a natural recast, polish diffs, vocabulary upgrades and pronunciation tips. Uses Gemini when `GEMINI_API_KEY` is set, otherwise a built-in offline rule engine.
- **Coach chat:** streaming conversation with the AI coach over Server-Sent Events; words and polish patterns from a
  reply can be saved to the vault with one button.
- **Vocabulary Vault:** SM-2 flashcards and a daily warm-up of words that are due for review.
- **Error ledger:** recurring patterns are tracked and resolve after correct use in three sessions in a row.
- **Motivation:** XP, streaks, a confidence index, milestones, a low-effort mode after repeated struggles, and a daily summary.
- **Private by default:** a PIN lock screen with a signed session cookie; learner data is stored as plain files on the server.
- **Several learners:** the owner adds learners in the app; each has a PIN and a data folder of their own.
- **Interface:** dark and light themes, in English.

## Tech Stack

- **App:** Next.js 16 (App Router, standalone Node server), React 19, TypeScript
- **Styling:** Tailwind CSS 4, Motion, Phosphor Icons, Geist fonts
- **AI:** Google Gemini via `@google/genai`
- **Auth:** PIN login with an HS256 JWT session (`jose`)
- **Storage:** `profile.json`, `vocabulary.md`, `error_ledger.md` and `sessions/` in a data folder (`DATA_DIR`)
- **Landing page:** one self-contained HTML file with precompiled Tailwind CSS
- **CI:** GitHub Actions (Node 22)

## Installation & Usage

Requires Node.js 22.18 or later (22 LTS recommended; `.nvmrc` says 22).

```bash
cd app
npm install
cp .env.example .env.local   # set APP_SECRET_PIN; add GEMINI_API_KEY for AI feedback
npm run dev                  # http://localhost:3000
```

Other commands, run in `app/`:

```bash
npm test             # coach logic and server tests (Node test runner)
npm run typecheck    # tsc --noEmit
npm run test:components  # React components in jsdom (Vitest, Testing Library)
npm run test:e2e     # after a build: sign-in, a graded task, backup and restore over HTTP, with both stores
npm run test:browser # after a build: the app in Chromium (Playwright), with a stand-in Gemini
npm run build        # production build into .next/standalone
npm start            # node .next/standalone/server.js (port from $PORT, default 3000)
```

Main environment variables:

| Variable | Purpose |
|---|---|
| `APP_SECRET_PIN` | Lock-screen PIN (required) |
| `APP_SESSION_SECRET` | Signs the session token (required in production) |
| `GEMINI_API_KEY` | Enables AI feedback and the Coach chat (optional) |
| `DATA_DIR` | Folder for the learner data files (default `data`) |

The full list is in [`app/.env.example`](app/.env.example). Deployment to a Node.js host is described in [`DEPLOYMENT.md`](DEPLOYMENT.md), and app internals in [`app/README.md`](app/README.md).

After changing Tailwind classes in the landing page, rebuild its CSS with `node landing/build-css.mjs`.
