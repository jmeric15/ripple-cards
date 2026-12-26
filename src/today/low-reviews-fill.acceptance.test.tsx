import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, stripVisuallyHidden } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 17.0 plan Step 2 "No "runs out in N days" while reviews fill the goal". request.md
// "Also fold in the review notes deferred …"; the milestone plan's deferred note 16.8 r1 "running-low
// notice beside "Reviews fill your goal"" (verdict 17.0) and its 17.0 entry: "The "runs out of new
// words in N days" notice stays hidden while reviews fill the goal, as it already does while
// catching up: no new words come that day." plan.md Step 2: the out-of-new-words notice is unchanged;
// tests: a deck under the low threshold with reviews filling the goal shows no "runs out" notice and
// still "Reviews fill your 15-min goal"; the same deck on a day with room still shows the notice.
// Numbers by hand (README Today; goal.ts): a choice review 8 s; a 15-min goal is 900 s and its
// typical day 6 new words, so 5 words to come are low, lasting ceil(5 / 6) = 1 day.

const DAY = '2026-10-05';
const SPANISH = 'Spanish basics';
const OVERDUE = Date.UTC(2025, 0, 1); // before the day began in any zone
const word = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const ks = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
/** `n` unseen Spanish basics words outside the day: the words still to come. */
const toCome = (n: number) =>
  ks('w', n).map((key, i) => word(key, { deck: SPANISH, createdAt: 2 + i }));
const overdue = { due: OVERDUE, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
/** `n` overdue cards outside the day: a catch-up share waits for them. */
const held = (n: number) => ks('o', n).map((key) => word(key, { schedule: overdue }));

/** A ready day of `reviews` choice reviews and `fresh` new words, plus `extra` cards outside it. */
function today(reviews: number, fresh: number, extra: StoredCard[]): TodayState {
  const reviewKeys = ks('r', reviews);
  const newCards = ks('n', fresh);
  const day: DayRecord = {
    ...{ day: DAY, reviews: reviewKeys, newCards, answered: {} },
    games: Object.fromEntries(reviewKeys.map((key) => [key, 'choice' as const])),
  };
  const cards = [...reviewKeys, ...newCards].map((key) => word(key));
  return { status: 'ready', day, cards: [...cards, ...extra], streak: 0 };
}

const view = (state: TodayState) =>
  renderToString(<TodayView {...props(state)} goal={{ minutes: 15 }} />);
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const seen = (markup: string) => decode(shown(stripVisuallyHidden(markup)));
const notices = (markup: string) => elements(markup, 'more-words-note').map(seen);
const RUNS_OUT = `${SPANISH} runs out of new words in 1 day.`;

describe('reviews fill the goal: no running-low notice (plan Step 2)', () => {
  // 120 choice reviews are 960 s, over the 15-min goal's 900 s: no new words today, while 5 Spanish
  // basics words wait (low: 5 ≤ 3 × 6).
  const markup = view(today(120, 0, toCome(5)));

  // milestone plan 17.0 "stays hidden while reviews fill the goal"; plan Step 2 "shows no "runs
  // out" notice"; the out notice doesn't show either, as words are still to come
  it('shows no notice that Spanish basics runs out of new words', () => {
    expect(seen(markup)).not.toContain('runs out of new words');
    expect(notices(markup)).toEqual([]);
  });

  // plan Step 2 "and still shows "Reviews fill your 15-min goal""; pins unchanged behaviour
  it('still says "No new words today" and "Reviews fill your 15-min goal"', () => {
    const [off] = elements(markup, 'round-row--off');
    expect(seen(off ?? '')).toContain('No new words today');
    expect(seen(off ?? '')).toContain('Reviews fill your 15-min goal');
  });
});

describe('room for new words: the notice stays (plan Step 2)', () => {
  // plan Step 2 "the same deck on a day with room for new words still shows the notice (unchanged
  // behaviour pinned)". 10 reviews (80 s) leave room; today's 5 new words fit, and the same 5
  // Spanish basics words are still to come. Pins unchanged behaviour.
  it('says Spanish basics runs out of new words in 1 day', () => {
    const markup = view(today(10, 5, toCome(5)));
    expect(notices(markup)).toHaveLength(1);
    expect(notices(markup)[0]).toContain(RUNS_OUT);
  });

  // milestone plan 17.0 "as it already does while catching up": 120 reviews and an overdue card
  // waiting for a later day's share. Pins unchanged behaviour.
  it('while catching up there is no running-low notice either', () => {
    const markup = view(today(120, 0, [...toCome(5), ...held(1)]));
    expect(seen(markup)).not.toContain('runs out of new words');
  });
});
