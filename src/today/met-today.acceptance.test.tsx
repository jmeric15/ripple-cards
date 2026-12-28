import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2. request.md:141-142 "Day complete: "N new words met today" (was
// "learnt"); README line 170 and readme-words-learnt / new-words-today tests change with it";
// request.md:148 Gate 1 "met" on Today only (Stats' "learnt" means a 21-day gap).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(
  /\s+/g,
  ' ',
);

// new-words-today.acceptance's complete day: k0–k2 reviews, k3–k4 new, k5–k6 an extra round.
const day = (answered: string[]): DayRecord => ({
  ...{ day: '2026-03-10', reviews: keys(3), newCards: ['k3', 'k4'], typing: [] },
  extraRounds: [['k5', 'k6']],
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const page = (d: DayRecord) => {
  const state: TodayState = { status: 'ready', day: d, cards: deck(7), streak: 0 };
  return renderToString(<TodayView {...props(state)} />);
};

describe('Day complete says "met" (Step 2)', () => {
  // request.md:141 "N new words met today"; 3 = k3, k4, k5 answered
  it('shows "3 new words met today"', () => {
    const markup = page(day(keys(6)));
    // LT1: tomorrow's count follows on the same line.
    const [line] = elements(markup, 'today-complete__note').map(shown);
    expect(line).toMatch(/^3 new words met today · /);
    expect(shown(markup)).not.toMatch(/learnt today/);
  });

  // request.md:142 "README line 170 ... change with it"
  it('README describes the "met today" line, not "learnt today"', () => {
    expect(/new words? met today/.test(readme), 'README says "met today"').toBe(true);
    expect(/new words? learnt today/.test(readme), 'README still says "learnt today"').toBe(false);
  });
});
