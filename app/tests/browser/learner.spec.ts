import { expect, test } from '@playwright/test';
import { BANKS } from '../../src/data/tasks.ts';
import type { ReadingTask } from '../../src/lib/core/types.ts';
import { signIn } from './sign-in.ts';

test('the lock screen refuses a wrong PIN, opens with the right one and closes again', async ({ page }) => {
  await page.goto('/vault');
  await expect(page).toHaveURL(/\/unlock/);
  await page.getByLabel('Security PIN', { exact: true }).fill('not-the-pin');
  await page.getByRole('button', { name: 'Unlock Workspace' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
  await expect(page.getByLabel('Security PIN', { exact: true })).toHaveValue('');

  await signIn(page, '/vault');
  await expect(page.getByRole('heading', { level: 1, name: 'Vault' })).toBeVisible();
  await page.getByRole('button', { name: 'Lock', exact: true }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/unlock/);
  await page.goto('/vault');
  await expect(page).toHaveURL(/\/unlock/);
});

test('a reading task answered in the Studio is saved, and its words are in the vault', async ({ page }) => {
  const task = BANKS.reading.A1[0] as unknown as ReadingTask;
  await signIn(page);
  await page.getByRole('tab', { name: 'Reading' }).click();
  await expect(page.getByRole('heading', { name: task.title })).toBeVisible();
  for (const q of task.questions) {
    const box = page.getByRole('group').filter({ hasText: q.q });
    if (q.type === 'short') await box.getByRole('textbox').fill(q.accept[0][0]);
    else if (q.type === 'mc') await box.locator('label').nth(q.answer).click();
    else await box.getByText(q.answer === 'yes' ? 'Yes' : 'No', { exact: true }).click();
  }
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByRole('img', { name: 'Score 100 / 100' })).toBeVisible();
  await expect(page.getByText('Key words are now in your vault')).toBeVisible();

  await page.goto('/vault');
  await expect(page.locator('dt').filter({ hasText: task.vocab![0].word }).first()).toBeVisible();
});

test('a word offered in the coach chat is saved with its Turkish meaning', async ({ page }) => {
  await signIn(page);
  const chat = page.getByRole('complementary', { name: 'Coach chat' });
  await chat.getByRole('textbox', { name: 'Message the coach' }).fill('Yesterday I go to the cinema with my friend.');
  await chat.getByRole('textbox', { name: 'Message the coach' }).press('Enter');
  await expect(chat.getByText('What did you see?')).toBeVisible();
  await expect(chat.getByText('"words"')).toHaveCount(0);
  await chat.getByRole('button', { name: 'Save to vault' }).click();
  await expect(chat.getByText('Saved: 1 word and 1 polish pattern')).toBeVisible();

  await page.goto('/vault');
  await expect(page.locator('dl > div').filter({ hasText: 'blockbuster' })).toContainText('gişe rekoru kıran film');
  // The conversation survives the page load, with the offer marked as saved.
  await expect(chat.getByText('Saved: 1 word and 1 polish pattern')).toBeVisible();
});
