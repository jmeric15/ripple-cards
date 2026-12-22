import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { journeyLine } from '../progress/journey';
import type { Level } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (the line on Today). request.md:71 'One line on today's Today: "Stream
// reached · 21 steps to Brook · +14 today"'; request.md:64–65 steps = Σ (best − 1), "Archived cards
// still count"; "+N today" = steps now − steps before today; request.md:82–83 stepsOf and
// DayRecord.stepsAtStart exist. plan.md Design: "20 steps to Drop" when none reached; singular
// "1 step"; "+N today" only when N > 0; absent stepsAtStart or no day → no "+N"; the line sits in the
// Your words card (.deck-progress) as `.deck-progress__journey`, so it shows wherever that card does.
//
// Steps by hand: a card with `best` b gives b − 1 steps; a card never answered (no best, no
// schedule) gives 0.
const card = (key: string, best?: Level, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(best === undefined ? {} : { best }),
});
const many = (n: number, prefix: string, best?: Level, archived = false) =>
  Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, best, archived));

const ready = (
  cards: StoredCard[],
  {
    record = true,
    stepsAtStart,
    answered = [],
  }: { record?: boolean; stepsAtStart?: number; answered?: string[] } = {},
): TodayState => ({
  status: 'ready',
  day: record
    ? {
        ...{ day: '2026-03-10', reviews: cards.filter((c) => !c.archived).map((c) => c.key) },
        ...{
          newCards: [],
          answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
        },
        ...(stepsAtStart === undefined ? {} : { stepsAtStart }),
      }
    : undefined,
  cards,
  streak: 0,
});
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
/** The journey line's text, checking there is exactly one and it sits inside the Your words card. */
const line = (state: TodayState) => {
  const card = elements(html(state), 'deck-progress');
  expect(card).toHaveLength(1);
  const found = elements(card[0], 'deck-progress__journey');
  expect(found).toHaveLength(1);
  return shown(found[0]);
};

// 179 steps, worked by hand, 29 of them from archived cards: 50 active best 4 (150) + 9 archived
// best 4 (27) + 1 archived best 3 (2) = 179 → Stream (120) reached, Brook (200) 21 away. Counting
// active cards only would give 150 → "50 steps to Brook".
const PAST_STREAM = [...many(50, 'a', 4), ...many(9, 'x', 4, true), card('y', 3, true)];

describe('The journey line on Today (plan.md Step 2)', () => {
  it('a deck at 0 steps shows "20 steps to Drop"', () => {
    expect(line(ready(many(3, 'n')))).toBe('20 steps to Drop');
  });

  // request.md:71 the literal line
  it("a deck past Stream that gained 14 today shows the request's line", () => {
    expect(line(ready(PAST_STREAM, { stepsAtStart: 165 }))).toBe(
      'Stream reached · 21 steps to Brook · +14 today',
    );
  });

  it("counts archived cards' steps", () => {
    expect(line(ready(PAST_STREAM))).toBe('Stream reached · 21 steps to Brook');
  });

  it('hides "+N today" when nothing was gained today', () => {
    expect(line(ready(PAST_STREAM, { stepsAtStart: 179 }))).toBe(
      'Stream reached · 21 steps to Brook',
    );
  });

  it('hides "+N today" when the day has no stepsAtStart', () => {
    expect(line(ready(PAST_STREAM))).not.toContain('today');
  });

  // plan.md Step 2 (R1 F4): day 1 starts at 0 steps; 5 cards best 2 = 5 steps.
  it('shows "+N today" when the day started at 0 steps', () => {
    expect(line(ready(many(5, 'r', 2), { stepsAtStart: 0 }))).toBe('15 steps to Drop · +5 today');
  });

  // 19 cards best 2 = 19 steps → 1 to Drop.
  it('says "1 step" for one step to go', () => {
    expect(line(ready(many(19, 'r', 2)))).toBe('1 step to Drop');
  });

  // 99 cards best 3 (198) + 1 best 2 (1) = 199 → Stream reached, 1 step to Brook; started at 196.
  it('says "1 step" after a stop is reached too', () => {
    const cards = [...many(99, 'b', 3), card('c', 2)];
    expect(line(ready(cards, { stepsAtStart: 196 }))).toBe(
      'Stream reached · 1 step to Brook · +3 today',
    );
  });

  it('is not hidden from VoiceOver', () => {
    const found = elements(html(ready(many(3, 'n'))), 'deck-progress__journey')[0];
    expect(found).not.toMatch(/aria-hidden="true"/);
  });

  it('shows on a nothing-due day (no day record)', () => {
    expect(line(ready(PAST_STREAM, { record: false }))).toBe('Stream reached · 21 steps to Brook');
  });

  it('shows on a complete day', () => {
    const cards = many(5, 'r', 2);
    const state = ready(cards, { stepsAtStart: 0, answered: cards.map((c) => c.key) });
    expect(shown(html(state))).toContain('Day complete!');
    expect(line(state)).toBe('15 steps to Drop · +5 today');
  });

  it.each([
    ['an empty deck', ready([], { record: false })],
    ['an all-archived deck with steps', ready(many(30, 'x', 4, true), { stepsAtStart: 0 })],
  ])('is absent on %s', (_, state) => {
    const page = html(state);
    expect(page).not.toContain('deck-progress__journey');
    expect(shown(page)).not.toMatch(/steps? to |reached ·|\+\d+ today/);
  });
});

describe('journeyLine (plan.md Step 2, pure)', () => {
  // plan.md Design: `journeyLine(steps, today)`; read here as today = steps gained today, undefined
  // when the day has no stepsAtStart (see index.md Unsettled).
  it.each([
    [0, undefined, '20 steps to Drop'],
    [0, 0, '20 steps to Drop'],
    [19, undefined, '1 step to Drop'],
    [5, 5, '15 steps to Drop · +5 today'],
    [20, 1, 'Drop reached · 40 steps to Puddle · +1 today'],
    [179, 14, 'Stream reached · 21 steps to Brook · +14 today'],
    [179, 0, 'Stream reached · 21 steps to Brook'],
    [1300, undefined, 'Ocean 2 reached · 50 steps to Ocean 3'],
  ])('journeyLine(%i, %s) is "%s"', (steps, today, text) => {
    expect(journeyLine(steps, today)).toBe(text);
  });
});
