import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { api } from '@/api';
import ReadingModule from '@/components/ReadingModule';
import type { ReadingTask } from '@/lib/core/types';

vi.mock('@/api', () => ({ api: { completeTask: vi.fn() } }));

const task = {
  id: 'r-test',
  title: 'The Library',
  theme: 'Culture',
  fn: 'transactional',
  text: 'The library opens at nine.\n\nIt is closed on Sunday.',
  vocab: [{ word: 'closed', meaning: 'not open', example: 'The shop is closed.' }],
  questions: [
    { id: 1, type: 'short', q: 'When does it open?', accept: [['nine', '9']] },
    { id: 2, type: 'mc', q: 'Which day is it closed?', options: ['Monday', 'Sunday'], answer: 1 },
    { id: 3, type: 'yesno', q: 'Is it open every day?', answer: 'no' },
  ],
} as unknown as ReadingTask;

beforeEach(() => vi.mocked(api.completeTask).mockReset());

test('answers are checked only when all are given; the server gets the answers, not a score', async () => {
  vi.mocked(api.completeTask).mockRejectedValueOnce(new Error('no connection')).mockReturnValueOnce(new Promise(() => {}));
  const user = userEvent.setup();
  render(<ReadingModule level="A1" tasks={[task]} />);
  const check = screen.getByRole<HTMLButtonElement>('button', { name: 'Check answers' });
  expect(check.disabled).toBe(true);
  expect(document.getElementById(check.getAttribute('aria-describedby') ?? '')?.textContent).toContain('0 of 3 answered');

  await user.type(screen.getByRole('textbox', { name: 'Answer to question 1' }), 'nine');
  await user.click(screen.getByLabelText(/Monday/));
  expect(check.disabled).toBe(true);
  await user.click(screen.getByLabelText('No'));
  await user.click(check);

  const sent = { skill: 'reading', taskId: 'r-test', answers: { 1: 'nine', 2: 0, 3: 'no' } };
  expect(api.completeTask).toHaveBeenCalledWith(sent);
  expect(screen.getByRole('img', { name: 'Score 67 / 100' })).toBeTruthy();
  expect(screen.getByText('2 of 3 correct')).toBeTruthy();
  expect(screen.getAllByLabelText('Almost')).toHaveLength(1);

  // The save failed: the answers are kept and sent again, without redoing the task.
  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't save your progress: no connection");
  await user.click(screen.getByRole('button', { name: 'Try saving again' }));
  expect(vi.mocked(api.completeTask).mock.calls).toEqual([[sent], [sent]]);
});

test('the frustration shield opens the hints', () => {
  render(<ReadingModule level="A1" tasks={[task]} shield />);
  expect(screen.getByText('Starts with "ni…"')).toBeTruthy();
  expect(screen.getByText('One option is gone. Choose from the rest.')).toBeTruthy();
});
