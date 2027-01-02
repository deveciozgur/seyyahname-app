import { expect, type Page } from '@playwright/test';

/** Unlocks the app through the lock screen and waits for the page it was asked for. */
export async function signIn(page: Page, path = '/') {
  await page.goto(`/unlock?next=${encodeURIComponent(path)}`);
  await page.getByLabel('Security PIN', { exact: true }).fill(process.env.BROWSER_TEST_PIN ?? '');
  await page.getByRole('button', { name: 'Unlock Workspace' }).click();
  await expect(page).toHaveURL(path);
}
