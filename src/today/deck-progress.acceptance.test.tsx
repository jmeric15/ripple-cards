import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { parse, splitReducedMotion, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { elements, props, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1 (DeckProgress on Today). request.md:7 and :24 'Words-learnt counts on
// Today ("learnt · in progress · to learn") with a deck progress bar'; request.md:39–41 the
// deliverable: the counts and bar "in place of the 'N cards' line". Standing rules (request.md:10–12):
// animate only transform and opacity, Reduce Motion respected, accessibility (VoiceOver labels).
const DAY = 86_400_000;
const OLD = Date.UTC(2026, 0, 1);
/** A card; `gapDays` sets its schedule (due − lastReview), absent = never answered (new). */
const card = (key: string, gapDays?: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(gapDays === undefined
    ? {}
    : {
        schedule: {
          ...{ due: OLD + gapDays * DAY, lastReview: OLD },
          ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
});
type Answered = Record<string, 'right'>;
/** A ready day reviewing `queue` (all of `cards` when omitted), or no record at all. */
const ready = (
  cards: StoredCard[],
  {
    record = true,
    queue,
    answered = {},
  }: { record?: boolean; queue?: string[]; answered?: Answered } = {},
): TodayState => ({
  status: 'ready',
  day: record
    ? {
        ...{ day: '2026-03-10', reviews: queue ?? cards.map((c) => c.key), newCards: [] },
        answered,
      }
    : undefined,
  cards,
  streak: 0,
});
const html = (state: TodayState, overrides: Partial<Parameters<typeof TodayView>[0]> = {}) =>
  renderToString(<TodayView {...props(state)} {...overrides} />);
const progress = (markup: string) => elements(markup, 'deck-progress');
const counts = (markup: string) => elements(markup, 'deck-progress__counts').map(shown);
/** The scaleX of the one fill with this modifier class. */
const fill = (markup: string, modifier: 'learning' | 'learnt') => {
  const found = elements(markup, `deck-progress__fill--${modifier}`);
  expect(found).toHaveLength(1);
  return /transform:\s*(scaleX\([^)]*\))/.exec(found[0])?.[1];
};

// Active: 2 new, 1 learning (3-day gap), 1 learnt (exactly 21 days, the MATURE_DAYS edge); plus one
// archived card of each stage, which must not count. By hand: learnt 1/4, learnt+learning 2/4.
const MIXED = [
  ...[card('n1'), card('n2'), card('l3', 3), card('m21', 21)],
  ...[card('xn', undefined, true), card('xl', 3, true), card('xm', 30, true)],
];

describe('Deck progress counts on Today (plan.md Step 1)', () => {
  // request.md:7 "learnt · in progress · to learn"; archived left out (plan.md Definitions)
  it('shows "1 learnt · 1 in progress · 2 to learn" for the mixed deck', () => {
    expect(counts(html(ready(MIXED)))).toEqual(['1 learnt · 1 in progress · 2 to learn']);
  });

  // plan.md Definitions: learnt = gap ≥ 21 days; 20.99 days is still in progress
  it('counts a 20.99-day gap as in progress and a 21-day gap as learnt', () => {
    const page = html(ready([card('a', 20.99), card('b', 21)]));
    expect(counts(page)).toEqual(['1 learnt · 1 in progress · 0 to learn']);
  });

  // request.md:39–41 "in place of the 'N cards' line"
  // M4: rows now say "Round 1 · 4 cards", so the check skips the round list
  it('replaces the "N cards" line', () => {
    const page = html(ready(MIXED));
    expect(shown(page.replace(/<ul class="round-list">.*?<\/ul>/s, ''))).not.toMatch(
      /\b\d+ cards?\b/,
    );
    expect(page).not.toContain('today-count');
  });

  // plan.md Step 1: rendered after the backup reminder, before the nav tiles
  it('sits after the backup reminder and before the nav tiles', () => {
    const page = html(ready(MIXED), { backupDue: true });
    const at = page.indexOf('class="deck-progress"');
    expect(at).toBeGreaterThan(page.indexOf('Back up now'));
    expect(at).toBeLessThan(page.indexOf('today-nav'));
  });

  // plan.md Step 1: shown whenever there are active cards, not only on a day with rounds left
  it('shows on a nothing-due day and on a complete day', () => {
    const nothingDue = html(ready([card('a'), card('b', 30)], { record: false }));
    expect(counts(nothingDue)).toEqual(['1 learnt · 0 in progress · 1 to learn']);
    const complete = html(
      ready([card('a', 3), card('b', 3)], { answered: { a: 'right', b: 'right' } }),
    );
    expect(shown(complete)).toContain('Day complete!');
    expect(counts(complete)).toEqual(['0 learnt · 2 in progress · 0 to learn']);
  });

  // plan.md Step 1: no counts and no bar on an empty deck or an all-archived one
  it.each([
    ['an empty deck', ready([], { record: false })],
    ['an all-archived deck', ready([card('a', undefined, true), card('b', 30, true)])],
  ])('shows no deck progress for %s', (_, state) => {
    const page = html(state);
    expect(progress(page)).toEqual([]);
    expect(page).not.toContain('deck-progress');
    expect(shown(page)).not.toMatch(/to learn|in progress|\d+ learnt/);
  });
});

describe('Deck progress bar (plan.md Step 1)', () => {
  // request.md:7 "a deck progress bar"; plan.md Step 1 fills: learning = (learnt+learning)/active,
  // learnt = learnt/active, each one scaleX (transform-only motion, request.md:10)
  it('scales the fills to 0.5 (learnt + in progress) and 0.25 (learnt) for the mixed deck', () => {
    const page = html(ready(MIXED));
    expect(fill(page, 'learning')).toBe('scaleX(0.5)');
    expect(fill(page, 'learnt')).toBe('scaleX(0.25)');
  });

  it('gives both fills scaleX(0) for an all-new deck', () => {
    const page = html(ready([card('a'), card('b'), card('c')]));
    expect(fill(page, 'learning')).toBe('scaleX(0)');
    expect(fill(page, 'learnt')).toBe('scaleX(0)');
    expect(counts(page)).toEqual(['0 learnt · 0 in progress · 3 to learn']);
  });

  it('gives both fills scaleX(1) for an all-learnt deck', () => {
    const page = html(ready([card('a', 21), card('b', 60)]));
    expect(fill(page, 'learning')).toBe('scaleX(1)');
    expect(fill(page, 'learnt')).toBe('scaleX(1)');
  });

  // request.md:11 accessibility: the bar is decoration, VoiceOver reads the line
  it('hides the bar from VoiceOver and keeps the numbers in visible text', () => {
    const bar = elements(html(ready(MIXED)), 'deck-progress__bar');
    expect(bar).toHaveLength(1);
    expect(bar[0]).toMatch(/^<div\b[^>]*aria-hidden="true"/);
    expect(bar[0]).not.toContain('role="progressbar"');
  });
});

describe('Deck progress styles (plan.md Step 1)', () => {
  const css = stylesheets();
  const rules = parse(splitReducedMotion(css).outside);
  const reduced = parse(splitReducedMotion(css).reduced);
  const FILL = '.deck-progress__fill';
  const paint = (selector: string) =>
    [...values(rules, selector, 'background'), ...values(rules, selector, 'background-color')].join(
      ' ',
    );

  // request.md:10 animate only transform; plan.md: transform-origin left, transition on transform
  it('eases the fills by transform from the left edge', () => {
    expect(values(rules, FILL, 'transform-origin')).toContain('left');
    expect(values(rules, FILL, 'transition').join(' ')).toMatch(/^transform\b/);
  });

  // request.md:10 Reduce Motion respected: a still alternative
  it('turns the fill transition off under Reduce Motion', () => {
    expect(values(reduced, FILL, 'transition')).toContain('none');
  });

  // plan.md Step 1 colours; request.md:11 designed dark mode through the tokens
  it('colours learnt with --color-success and in progress with --color-game-choice', () => {
    expect(paint(`${FILL}--learnt`)).toContain('var(--color-success)');
    expect(paint(`${FILL}--learning`)).toContain('var(--color-game-choice)');
  });

  // plan.md Step 1 "Remove .today-count from app.css"
  it('drops the old .today-count rule', () => {
    expect(css).not.toContain('.today-count');
  });
});

describe('Deck progress while Today reloads (plan.md Step 1)', () => {
  // plan.md Step 1: ReadyDay's wrapper is kept while reloading so the fills ease to new values;
  // the deck progress is inside that inert wrapper like the rest of the day
  it('renders inside the inert div.today-body', () => {
    const previous = ready(MIXED) as Extract<TodayState, { status: 'ready' }>;
    const page = html(previous, { state: undefined, previous });
    const body = elements(page, 'today-body');
    expect(body).toHaveLength(1);
    expect(body[0]).toMatch(/^<div\b[^>]*\sinert(?:=""|="true")?(?=[\s>])/);
    expect(progress(body[0])).toHaveLength(1);
    expect(counts(body[0])).toEqual(['1 learnt · 1 in progress · 2 to learn']);
  });
});
