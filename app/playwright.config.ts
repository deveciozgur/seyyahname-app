// Browser tests (`npm run test:browser`, after `npm run build`): Chromium against the built standalone server, with a
// throwaway data folder, a generated PIN and a stand-in Gemini (no key, no quota). One worker: the tests share the
// learner's files. First run on a new machine: `npx playwright install chromium`.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3197;
const GEMINI_PORT = 3198;
// Workers load this file again; they inherit what the first load put in the environment.
process.env.BROWSER_TEST_PIN ??= `browser-${crypto.randomBytes(6).toString('hex')}`;
process.env.BROWSER_TEST_DATA ??= fs.mkdtempSync(path.join(os.tmpdir(), 'seyyahname-browser-'));

export default defineConfig({
  testDir: 'tests/browser',
  globalTeardown: './tests/browser/teardown.ts',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: 'pages.spec.ts' },
  ],
  webServer: [
    { command: 'node tests/browser/gemini-stand-in.mjs', env: { PORT: String(GEMINI_PORT) }, url: `http://127.0.0.1:${GEMINI_PORT}/` },
    {
      command: 'node .next/standalone/server.js',
      url: `http://127.0.0.1:${PORT}/api/health`,
      env: {
        NODE_ENV: 'production',
        PORT: String(PORT),
        HOSTNAME: '127.0.0.1',
        APP_SECRET_PIN: process.env.BROWSER_TEST_PIN,
        APP_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
        DATA_DIR: process.env.BROWSER_TEST_DATA,
        DATA_STORE: '',
        SITE_URL: `http://localhost:${PORT}`,
        TRUST_PROXY: '',
        GEMINI_API_KEY: 'stand-in',
        GEMINI_MODEL: '',
        GEMINI_FALLBACK_MODEL: 'off',
        GEMINI_BASE_URL: `http://127.0.0.1:${GEMINI_PORT}`,
      },
    },
  ],
});
