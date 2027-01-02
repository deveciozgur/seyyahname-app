import { expect, test } from '@playwright/test';
import { signIn } from './sign-in.ts';

// On a desktop and on a phone. A script the CSP blocks, a hydration mismatch or a failed request ends up in the console.
test('every page renders with one main heading, no sideways scrolling and a clean console', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`${page.url()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
  await signIn(page);
  for (const path of ['/', '/curriculum', '/vault', '/archive', '/coach']) {
    await page.goto(path);
    await expect(page.locator('h1').filter({ visible: true }), path).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
  }
  expect(problems).toEqual([]);
});
