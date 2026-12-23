import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ImportView } from '../import/ImportScreen';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord } from '../storage/db';
import { deck, elements, props, ready } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan step 3 "Secondary actions as ghost buttons" (with P1-2, P1-9). request.md:24
// "colour roles (teal = progress, coral = today/next action, gold = rewards only)"; request.md:117
// "Recolour today's Today elements to their roles": Practise and the starter decks are secondary
// actions, not progress, so they leave teal `btn--secondary` for the outlined `btn--ghost`.

const DAY = Date.UTC(2026, 2, 10);
const sched = (stability: number): Schedule => ({
  ...{ due: DAY, lastReview: DAY - 86_400_000, difficulty: 5, reps: 3 },
  ...{ stability, lapses: 0 },
});
/** A finished day over k0, k1, both reviewed (scheduled), no new word left: Keep going offers
 * Practise only (as practice-today's `today(0, REVIEWED)`). */
const COMPLETE_WITH_PRACTISE: TodayState = {
  status: 'ready',
  day: {
    ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [] },
    answered: { k0: 'right', k1: 'right' },
  },
  cards: deck(2).map((c, i) => ({ ...c, schedule: sched(i === 0 ? 5 : 2) })),
  streak: 3,
};
const NOTHING_DUE_DAY: DayRecord = {
  ...{ day: '2026-03-10', reviews: [], newCards: [], answered: {} },
  stepsAtStart: 0,
};
const EMPTY: TodayState = { status: 'ready', day: undefined, cards: [], streak: 0 };

const today = (state: TodayState) =>
  renderToString(<TodayView {...props(state)} onLearnMore={() => {}} onPractise={() => {}} />);
const importIdle = () =>
  renderToString(
    <ImportView
      {...{ installed: true, state: { status: 'idle' } as const }}
      {...{ onPick: () => {}, onPaste: () => {}, onAddDeck: () => {} }}
      {...{ onArchive: () => {}, onRetry: () => {}, onDone: () => {} }}
    />,
  );

/** The class attribute of every <button> whose visible text matches `label`. */
const buttonClasses = (markup: string, label: RegExp): string[] =>
  elements(markup, 'btn')
    .filter((el) => el.startsWith('<button') && label.test(el.replace(/<[^>]*>/g, ' ')))
    .map((el) => /class="([^"]*)"/.exec(el)?.[1] ?? '');
const deckButtons = (markup: string) => elements(markup, 'deck-button');

const expectGhost = (cls: string) => {
  expect(cls.split(/\s+/)).toContain('btn--ghost');
  expect(cls.split(/\s+/)).not.toContain('btn--secondary');
};

describe('Practise is a ghost button (plan step 3)', () => {
  it('Practise N weak words on Keep going carries btn--ghost, not btn--secondary', () => {
    const found = buttonClasses(today(COMPLETE_WITH_PRACTISE), /Practise \d+ weak words?/);
    expect(found).toHaveLength(1);
    expectGhost(found[0]);
  });
});

describe('starter deck buttons are ghost buttons (plan step 3, P1-2)', () => {
  it.each([
    ['on the empty Today', () => today(EMPTY)],
    ['on the Import screen', importIdle],
  ])('%s', (_, render) => {
    const found = deckButtons(render());
    expect(found.length).toBeGreaterThan(0);
    for (const button of found) expectGhost(/class="([^"]*)"/.exec(button)?.[1] ?? '');
  });
});

describe('no Today state renders btn--secondary (plan step 3, P1-9)', () => {
  // Each state names text that shows it rendered as meant. Guards (pass before the change):
  // every card archived, nothing due, an open day.
  it.each([
    ['empty deck', EMPTY, 'Add some words to start'],
    ['every card archived', ready(deck(3, { archived: true })), 'All your cards are archived.'],
    ['nothing due', { ...ready(deck(3)), day: NOTHING_DUE_DAY }, 'Nothing due today'],
    ['an open day', ready(deck(5)), 'today-start'],
    ['a complete day with Keep going', COMPLETE_WITH_PRACTISE, 'Keep going'],
  ] as [string, TodayState, string][])('%s', (_, state, marker) => {
    const page = today(state);
    expect(page).toContain(marker);
    expect(page.match(/\bbtn--secondary\b[^"]*"[^>]*>[^<]*/g) ?? []).toEqual([]);
  });
});
