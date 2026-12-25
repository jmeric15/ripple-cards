import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import { extraRoundAt, openCards, practiceAt, roundAt } from './rounds';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan.md step 3 (8.2b-1): open-day consumers read the open cards (F2). A deck paused
// mid-day leaves its words in the stored record; rounds, Keep going, practice, catch-up, the job
// line, Day complete and Tomorrow leave them out; Your words still counts them (plan.md Design
// "Every-card consumers keep state.cards"); the all-paused "Nothing due" note (r1 C4).
const DAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const FAR = Date.UTC(2030, 0, 1); // never due tomorrow
const SP = 'Spanish';
const FR = 'French';
const card = (key: string, deck: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
  ...extra,
});
const due = (key: string, deck: string, at: number, extra: Partial<StoredCard> = {}) =>
  card(key, deck, {
    schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
    ...extra,
  });
const dayOf = (reviews: string[], extra: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: DAY, reviews, newCards: [], answered: {} },
  ...extra,
});
type Ready = Extract<TodayState, { status: 'ready' }>;
const state = (day: DayRecord, cards: StoredCard[], paused?: string[]): Ready => ({
  status: 'ready',
  ...{ day, cards, streak: 3 },
  ...(paused && { paused }),
});
const keysOf = (cards: StoredCard[] | undefined) => cards?.map((c) => c.key);
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const html = (s: TodayState) => decode(renderToString(<TodayView {...props(s)} />));
const text = (markup: string, cls: string) => elements(markup, cls).map((el) => shown(el));

const CARDS = [due('s0', SP, OLD), due('s1', SP, OLD), due('f0', FR, OLD), due('f1', FR, OLD)];
const QUEUED = dayOf(['s0', 's1', 'f0', 'f1'], { answered: { s0: 'right' } });

describe('openCards and the round helpers (plan step 3)', () => {
  it('openCards leaves out paused decks; absent paused means none', () => {
    expect(keysOf(openCards(state(QUEUED, CARDS, [FR])))).toEqual(['s0', 's1']);
    expect(keysOf(openCards(state(QUEUED, CARDS)))).toEqual(['s0', 's1', 'f0', 'f1']);
  });

  it("a round leaves out a paused deck's queued words; its distractors still come from every card", () => {
    const running = roundAt(state(QUEUED, CARDS, [FR]), 0);
    expect(keysOf(running?.round.cards)).toEqual(['s0', 's1']);
    expect(running?.pool).toContain('back f0');
  });

  it("a Keep going round leaves out a paused deck's words", () => {
    const day = { ...QUEUED, extraRounds: [['s1', 'f1']] };
    expect(keysOf(extraRoundAt(state(day, CARDS, [FR]), 0)?.round.cards)).toEqual(['s1']);
  });

  it("practice leaves out a paused deck's words", () => {
    expect(keysOf(practiceAt(state(QUEUED, CARDS, [SP]), 10)?.cards)).toEqual(['f0', 'f1']);
  });
});

describe('Today with a paused deck (plan step 3)', () => {
  it('the job line counts only open cards; Your words counts every word', () => {
    const markup = html(state(QUEUED, CARDS, [FR]));
    expect(text(markup, 'today-job__count')[0]).toMatch(/^1 card left/);
    expect(text(markup, 'deck-progress__total')).toEqual(['4 words']);
  });

  it("no catch-up line for a paused deck's overdue words", () => {
    const held = [due('h0', FR, OLD), due('h1', FR, OLD)];
    const cards = [due('s0', SP, OLD), ...held];
    expect(text(html(state(dayOf(['s0']), cards)), 'today-job__catch-up')).toHaveLength(1);
    expect(text(html(state(dayOf(['s0']), cards, [FR])), 'today-job__catch-up')).toEqual([]);
  });

  // The open words are done: Day complete, celebrated; Keep going offers n0 only (m0 is paused);
  // Tomorrow counts n0 alone (f0 due, m0 new: both paused).
  it('a day whose open words are done is complete; Keep going and Tomorrow skip the pause', () => {
    const cards = [due('s0', SP, FAR), due('f0', FR, OLD), card('m0', FR), card('n0', SP)];
    const s = state(dayOf(['s0', 'f0'], { answered: { s0: 'right' } }), cards, [FR]);
    const markup = html(s);
    expect(elements(markup, 'today-complete')).toHaveLength(1);
    // M16 16.2 plan Steps 1–2: the count moves from the note to the Learn tile's name, "Learn 1
    // more word" (the note is "Today stays done." alone)
    expect(text(markup, 'keep-going__tile-name')[0]).toBe('Learn 1 more word');
    expect(shown(markup)).toMatch(/About 1 card(?!s)/);
    expect(screenFor({ screen: 'today', celebrate: true }, s).celebrate).toBe(true);
  });

  // r1 C4: no open active card → the paused note in place of a date
  it.each([
    ['every deck paused', [due('s0', SP, FAR), due('f0', FR, FAR)], [SP, FR]],
    ['the open cards archived', [due('s0', SP, FAR, { archived: true }), due('f0', FR, FAR)], [FR]],
  ])('Nothing due, with %s, says why', (_, cards, paused) => {
    const markup = shown(html(state(dayOf(['f0']), cards, paused)));
    expect(markup).toContain('Nothing due today');
    expect(markup).toContain('Nothing to study while your decks are paused.');
    expect(markup).not.toContain('Next review');
  });
});
