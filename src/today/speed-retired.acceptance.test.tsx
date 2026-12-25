import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { props, ready } from './fixtures';
import { buttons, byClass, text } from './testVnodes';
import { TodayView } from './TodayScreen';

// Acceptance, M13 13.7d plan.md step 1 "Keep going no longer offers **Speed round: true or false,
// 60 seconds** … the README and checklist stop describing it"; request.md item 4 "Speed round should
// not be standalone", item 10 "maybe speed round should be another recognise game"; milestone plan
// 13.7d "Its button, mode, timer code and tests go; README section replaced by Swipe".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

// The case that offered the Speed round before (fc46788 speed-today.test.tsx): four known words,
// best 2 and scheduled, each with its own meaning, on a done day.
const T = Date.UTC(2026, 2, 10, 12);
const known = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, best: 2 },
  schedule: {
    ...{ due: T + 86_400_000, lastReview: T, stability: 2 },
    ...{ difficulty: 5, reps: 2, lapses: 0 },
  },
});
const FOUR = ['a', 'b', 'c', 'd'].map(known);
const doneDay = ready(
  FOUR,
  FOUR.map((c) => c.key),
);

const readme = read('../../README.md');
const checklist = read('../../docs/iphone-checklist.md');

describe('Keep going without the Speed round (plan.md step 1)', () => {
  it('offers only Practise on a done day with four known words of two meanings or more', () => {
    const [keepGoing] = byClass(TodayView(props(doneDay)), 'keep-going');
    expect(keepGoing, 'the Keep going card').toBeDefined();
    // M16 16.2 plan "Size": each tile read by its name (`.keep-going__tile-name`), not its text
    const name = (b: Parameters<typeof text>[0]) =>
      text(byClass(b, 'keep-going__tile-name')).trim();
    expect(buttons(keepGoing).map(name)).toEqual(['Practise 4 weak words']);
  });
});

describe('docs without the Speed round (plan.md step 1)', () => {
  it('the README and the iPhone checklist never mention a Speed round', () => {
    const mentions = (doc: string) => flat(doc).match(/speed round/gi) ?? [];
    expect(mentions(readme), 'README.md').toEqual([]);
    expect(mentions(checklist), 'docs/iphone-checklist.md').toEqual([]);
  });

  // plan step 1 "README: … The Swipe true or false bullet … gains the card details only the Speed
  // text held: follows your finger …; a short drag springs back …; Reduce Motion drops the tilt".
  it('the Swipe true or false bullet keeps the card following the finger and Reduce Motion', () => {
    const swipe = readme
      .split(/\n(?=- \*\*)/)
      .map(flat)
      .find((b) => b.startsWith('- **Swipe true or false**'));
    expect(swipe, 'a Swipe true or false bullet').toBeDefined();
    expect(swipe).toMatch(/follows your finger/i);
    expect(swipe).toMatch(/springs? back/i);
    expect(swipe).toMatch(/Reduce Motion/i);
  });
});
