// The task bank must let every skill climb every sub-band: per CEFR level, two sub-bands × one task of each
// function, all different tasks (CLAUDE.md, section 3.D).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANKS, tasksFor } from '../../data/tasks.ts';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const FUNCTIONS = ['transactional', 'interactional', 'evaluative'];

test('every skill has at least two tasks of each function at every level', () => {
  const gaps: string[] = [];
  for (const skill of Object.keys(BANKS))
    for (const level of LEVELS)
      for (const fn of FUNCTIONS) {
        const n = (BANKS[skill][level] ?? []).filter((t) => t.fn === fn).length;
        if (n < 2) gaps.push(`${skill} ${level} ${fn}: ${n}`);
      }
  assert.deepEqual(gaps, []);
});

test('task ids are unique across the whole bank', () => {
  const seen = new Map<string, string>();
  const dupes: string[] = [];
  for (const [skill, levels] of Object.entries(BANKS))
    for (const [level, list] of Object.entries(levels as Record<string, any[]>))
      for (const t of list) {
        const where = `${skill} ${level}`;
        if (seen.has(t.id)) dupes.push(`${t.id} (${seen.get(t.id)} and ${where})`);
        seen.set(t.id, where);
      }
  assert.deepEqual(dupes, []);
});

test('C1 and C2 learners get tasks of their own level', () => {
  for (const skill of Object.keys(BANKS))
    for (const level of ['C1', 'C2']) {
      const { level: got, tasks } = tasksFor(skill, level);
      assert.equal(got, level, `${skill} ${level} falls back to ${got}`);
      assert.ok(tasks.length >= 6, `${skill} ${level}`);
    }
});
