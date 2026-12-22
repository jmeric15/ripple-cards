import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Level } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 3 "Today line + docs" + Decisions "Today (C4)" + R1 C5/N3 + "Today line
// tests on a complete day and a nothing-due day". request.md:77–78 (C4) "Today's hero shows 'You
// reached Brook today' while day.stepsAtStart < stop ≤ steps … A crossing left by Stop still shows
// on Today"; request.md:96 "read the same day.stepsAtStart". Plan: `<p class="today-stop">You reached
// Brook today</p>`, the highest such stop, in every ready state with active cards.
//
// Steps by hand: a card with best b gives b − 1; archived cards count too (6.3b).
const card = (key: string, best?: Level, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(best === undefined ? {} : { best }),
});
const many = (n: number, prefix: string, best?: Level, archived = false) =>
  Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, best, archived));

const ready = (
  cards: StoredCard[],
  {
    stepsAtStart,
    answered = [],
    queue = cards.filter((c) => !c.archived).map((c) => c.key),
    record = true,
  }: { stepsAtStart?: number; answered?: string[]; queue?: string[]; record?: boolean } = {},
): TodayState => ({
  status: 'ready',
  day: record
    ? {
        ...{ day: '2026-03-10', reviews: queue, newCards: [] },
        answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
        ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
      }
    : undefined,
  cards,
  streak: 3,
});
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const line = (state: TodayState) => {
  const found = elements(html(state), 'today-stop');
  expect(found).toHaveLength(1);
  expect(found[0]).toMatch(/^<p\b/);
  return shown(found[0]);
};
const absent = (state: TodayState) => {
  const page = html(state);
  expect(page).not.toContain('today-stop');
  expect(shown(page)).not.toMatch(/You reached/);
};

// 179 steps: 50 active best 4 (150) + 9 archived best 4 (27) + 1 archived best 3 (2).
const AT_179 = [...many(50, 'a', 4), ...many(9, 'x', 4, true), card('y', 3, true)];
// 20 steps: 20 cards best 2.
const AT_20 = many(20, 'r', 2);

describe('Today: "You reached X today" (plan Step 3, C4)', () => {
  it('started at 115, now 179: "You reached Stream today"', () => {
    expect(line(ready(AT_179, { stepsAtStart: 115 }))).toBe('You reached Stream today');
  });

  it('two stops crossed today (50 → 179) shows the higher', () => {
    expect(line(ready(AT_179, { stepsAtStart: 50 }))).toBe('You reached Stream today');
  });

  it('19 → 20 reaches Drop: the stop itself counts', () => {
    expect(line(ready(AT_20, { stepsAtStart: 19 }))).toBe('You reached Drop today');
  });

  // 60 active best 4 (180) + 10 archived best 3 (20) = 200: from 190 that reaches Brook; counting
  // active cards only (180) would reach nothing.
  it("counts archived cards' steps", () => {
    const cards = [...many(60, 'b', 4), ...many(10, 'x', 3, true)];
    expect(line(ready(cards, { stepsAtStart: 190 }))).toBe('You reached Brook today');
  });

  it('a complete day shows it too', () => {
    const state = ready(AT_20, { stepsAtStart: 19, answered: AT_20.map((c) => c.key) });
    expect(shown(html(state))).toContain('Day complete!');
    expect(line(state)).toBe('You reached Drop today');
  });

  // A day record whose queue is empty: Today says "Nothing due today", and the crossing still shows.
  it('a nothing-due day shows it too', () => {
    const state = ready(AT_20, { stepsAtStart: 19, queue: [] });
    expect(shown(html(state))).toContain('Nothing due today');
    expect(line(state)).toBe('You reached Drop today');
  });

  it('is not hidden from VoiceOver', () => {
    const found = elements(html(ready(AT_20, { stepsAtStart: 19 })), 'today-stop')[0];
    expect(found).not.toMatch(/aria-hidden="true"/);
  });

  it.each([
    ['no stop crossed today (20 → 20)', ready(AT_20, { stepsAtStart: 20 })],
    ['steps gained but no stop crossed (165 → 179)', ready(AT_179, { stepsAtStart: 165 })],
    ['the day has no stepsAtStart', ready(AT_20)],
    ['no day record', ready(AT_20, { record: false })],
    ['an empty deck', ready([], { record: false })],
    ['an all-archived deck', ready(many(30, 'z', 4, true), { stepsAtStart: 0 })],
  ])('is absent when %s', (_, state) => {
    absent(state);
  });
});

// Docs: plan Step 3 "README (Round done, Today); iPhone checklist (moment light/dark, Reduce Motion
// still, VoiceOver lands on it; Today line after crossing; practice shows none)".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('docs describe the moments (plan Step 3)', () => {
  // Split (size): Round done's "levelled up" and moment wording moved to part 2's docs test.
  it('README describes "You reached … today" on Today', () => {
    const readme = doc('../../README.md');
    expect(readme).toMatch(/You reached \S+(?: \d+)? today/);
  });

  it('the iPhone checklist covers the Today line', () => {
    const lines = doc('../../docs/iphone-checklist.md').split('\n');
    const checks = (re: RegExp) => lines.filter((l) => /^\s*- \[ \]/.test(l) && re.test(l));
    expect(checks(/You reached \S+(?: \d+)? today/)).not.toEqual([]);
  });
});
