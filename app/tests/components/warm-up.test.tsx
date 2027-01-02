import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { api } from '@/api';
import WarmUp from '@/components/WarmUp';

vi.mock('@/api', () => ({ api: { dueVocabulary: vi.fn(), reviewVocabulary: vi.fn() } }));

const card = { original: 'journey', upgraded: '', meaning: 'yolculuk', cefr: 'A1', ease: '2.50', stage: '1d', example: 'My journey is long.', preview: { again: '1d', hard: '1d', good: '3d', easy: '7d' } };

beforeEach(() => {
  vi.mocked(api.dueVocabulary).mockReset().mockResolvedValue([card] as never);
  vi.mocked(api.reviewVocabulary).mockReset();
});

test('the meaning stays hidden until asked for, and a grade goes to the server once', async () => {
  const reviewed = { entry: { ...card, stage: '3d' }, profile: {} };
  vi.mocked(api.reviewVocabulary).mockResolvedValue(reviewed as never);
  const onReviewed = vi.fn();
  const user = userEvent.setup();
  render(<WarmUp refreshKey={0} onReviewed={onReviewed} />);

  expect(await screen.findByText('journey')).toBeTruthy();
  expect(screen.queryByText('yolculuk')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Show answer' }));
  expect(screen.getByText('yolculuk')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: /^Good/ }));
  expect(await screen.findByText(/Warm-up done/)).toBeTruthy();
  expect(vi.mocked(api.reviewVocabulary).mock.calls).toEqual([['journey', 'good']]);
  expect(onReviewed).toHaveBeenCalledWith(reviewed);
});

test('Skip today hides the warm-up, also after a reload', async () => {
  const user = userEvent.setup();
  const first = render(<WarmUp refreshKey={0} />);
  await user.click(await screen.findByRole('button', { name: 'Skip today' }));
  expect(screen.queryByText('journey')).toBeNull();
  first.unmount();
  render(<WarmUp refreshKey={0} />);
  await vi.waitFor(() => expect(api.dueVocabulary).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('journey')).toBeNull();
});
