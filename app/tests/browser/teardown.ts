import fs from 'node:fs';

export default function teardown() {
  const dir = process.env.BROWSER_TEST_DATA;
  if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
