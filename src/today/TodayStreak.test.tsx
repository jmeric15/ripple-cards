import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Sources: request.md:22 "A streak"; request.md:66 "The streak (days with the checklist
// complete)"; plan.md step 3 (lines 82–88): when streak ≥ 1 Today shows
// `<p class="today-streak"><span aria-hidden="true">🔥</span> {streak}-day streak</p>` under the
// ring and in the "Nothing due today" state too; 0 shows nothing. plan.md:59–60: no streak line in
// the no-active-card state, which shows the import message.
const cards = (keys: string[]): StoredCard[] =>
  keys.map((key) => ({ key, front: key, back: key, tags: [], archived: false, createdAt: 1 }));
const day = (queue: string[], answered: string[] = []): DayRecord => ({
  ...{ day: '2026-03-10', reviews: queue, newCards: [] },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const ready = (keys: string[], record: DayRecord | undefined, streak: number): TodayState => ({
  status: 'ready',
  day: record,
  cards: cards(keys),
  streak,
});
const html = (state: TodayState) =>
  renderToString(
    <TodayView
      state={state}
      onStart={() => {}}
      onImport={() => {}}
      onStats={() => {}}
      backupDue={false}
      onBackup={() => {}}
      onSettings={() => {}}
      onRetry={() => {}}
    />,
  );
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
// The plan's markup, allowing whitespace between the tags.
const streakLine = (n: number) =>
  new RegExp(
    `<p class="today-streak">\\s*<span aria-hidden="true">🔥</span>\\s*${n}-day streak\\s*</p>`,
  );

describe('TodayView streak line', () => {
  // plan.md:87 "streak 3 → '3-day streak'", 1 → "1-day streak"; plan.md:83 the 🔥 is aria-hidden
  // so VoiceOver reads only "N-day streak" (plan.md "Checks": "without 'fire'")
  it.each([3, 1])('shows "%i-day streak" with the fire hidden from screen readers', (n) => {
    const page = html(ready(['a', 'b'], day(['a', 'b'], ['a']), n));
    expect(page).toMatch(streakLine(n));
    expect(shown(page)).toContain(`${n}-day streak`);
  });

  // 6.6a: the streak is a pill in Today's band, above the day's card (was "under the ring").
  // M7 T1.5b-1: the day's count moved from the band's card to the Today's job card after it.
  // M14 14.4b: the band went; the pill sits on the Today line's streak row, before the rows.
  it('puts the streak pill on the Today line, under its head and before the rows', () => {
    const page = html(ready(['a', 'b'], day(['a', 'b'], ['a']), 3));
    expect(page).not.toContain('today-band');
    expect(page.indexOf('today-streak')).toBeGreaterThan(page.indexOf('today-job__head'));
    expect(page.indexOf('today-streak')).toBeLessThan(page.indexOf('today-job__card'));
  });

  // plan.md:84 "0 shows nothing"
  it('shows no streak line for 0', () => {
    const page = html(ready(['a', 'b'], day(['a', 'b'], ['a']), 0));
    expect(page).not.toContain('today-streak');
    expect(page).not.toContain('🔥');
    expect(shown(page)).not.toMatch(/day streak/);
  });

  // plan.md:84 "(and in the 'Nothing due today' state too)"; request.md:69 a day with nothing due
  // or new counts as complete for the streak
  it('shows the streak in the "Nothing due today" state', () => {
    const page = html(ready(['a'], day([]), 2));
    expect(shown(page)).toContain('Nothing due today');
    expect(page).toMatch(streakLine(2));
  });

  // request.md:66 the streak counts days with the checklist complete: shown on a finished day
  it('shows the streak on a finished day', () => {
    const page = html(ready(['a'], day(['a'], ['a']), 4));
    expect(shown(page)).toContain('Day complete!');
    expect(page).toMatch(streakLine(4));
  });

  // plan.md:59–60 "Today shows no streak line in that state because it shows the import message"
  it('shows no streak line when there are no active cards', () => {
    const page = html(ready([], undefined, 2));
    expect(shown(page)).toContain('Add some words to start');
    expect(page).not.toContain('today-streak');
  });
});
