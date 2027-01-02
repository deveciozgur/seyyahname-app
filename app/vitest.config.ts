// Component tests (`npm run test:components`): React components in jsdom, with the API client mocked. The logic in
// src/lib keeps its own tests on Node's test runner (`npm test`).
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    include: ['tests/components/**/*.test.tsx'],
    setupFiles: ['tests/components/setup.ts'],
    restoreMocks: true,
  },
});
