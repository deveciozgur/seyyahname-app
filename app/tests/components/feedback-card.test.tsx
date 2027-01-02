import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import FeedbackCard from '@/components/FeedbackCard';
import type { Feedback } from '@/lib/core/types';

const feedback: Feedback = {
  source: 'gemini',
  score: 82,
  estimatedLevel: 'A1',
  summary: 'A clear message.',
  strengths: ['Using "because" made this flow.'],
  strength: 'Using "because" made this flow.',
  recast: 'I went home because I was tired.',
  grammar: [
    { before: 'I go', after: 'I went', rule: 'Use the past simple.', category: 'Verb tense', ipa: '', severity: 'local' },
    { before: 'tired was', after: 'I was tired', rule: 'Subject first.', category: 'Word order', ipa: '', severity: 'global' },
  ],
  vocabulary: [],
  tone: { register: 'neutral', summary: 'Fine.', notes: [] },
  pronunciation: [],
};
const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

test('strength comes first, then the recast, then polish; at A1 clear slips are optional', () => {
  render(<FeedbackCard feedback={feedback} loading={false} text="I go home because tired was." level="A1" />);
  const strength = screen.getByRole('region', { name: 'Strength recognition' });
  const recast = screen.getByRole('region', { name: 'Natural recast' });
  const key = screen.getByText('Key to the next level');
  const optional = screen.getByText('Optional Polish: your meaning was already clear');
  expect([follows(strength, recast), follows(recast, key), follows(key, optional)]).toEqual([true, true, true]);
  expect(document.body.textContent).not.toMatch(/\b(wrong|mistake|error)\b/i);
});

test('from B1 on the polish points are one list', () => {
  render(<FeedbackCard feedback={feedback} loading={false} text="I go home because tired was." level="B1" />);
  expect(screen.queryByText(/Optional Polish/)).toBeNull();
});
