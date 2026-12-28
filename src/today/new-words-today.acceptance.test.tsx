import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, shown } from './fixtures';
import * as rounds from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md step 2 (D4). request.md: "Day complete adds "N new words learnt today"
// (today's new + extra cards answered today)"; C7 "keep the user's own wording "N new words learnt
// today" (= new cards answered today, incl. extras)"; M7 T1.4 says "met" on Today. Read through the
// module object so a missing export fails its own test.
const newWordsAnswered = (day: DayRecord) =>
  (rounds as unknown as { newWordsAnswered: (d: DayRecord) => number }).newWordsAnswered(day);

const CARDS = deck(7);
/** k0–k2 reviews, k3–k4 new, k5–k6 an extra round; `answered` keys answered right. */
const day = (answered: string[], over: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: '2026-03-10', reviews: keys(3), newCards: ['k3', 'k4'], typing: [] },
  ...{ extraRounds: [['k5', 'k6']], ...over },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const page = (d: DayRecord) => {
  const state: TodayState = { status: 'ready', day: d, cards: CARDS, streak: 0 };
  return renderToString(<TodayView {...props(state)} />);
};
const note = (markup: string) => elements(markup, 'today-complete__note');

describe('newWordsAnswered (D4)', () => {
  // new + extra keys answered; reviews and the unanswered extra k6 ignored
  it('counts answered new and extra keys only', () => {
    expect(newWordsAnswered(day(keys(6)))).toBe(3);
  });

  it('counts a key once when it is in more than one list', () => {
    expect(newWordsAnswered(day(['k3'], { extraRounds: [['k3'], ['k3']] }))).toBe(1);
  });

  it('is 0 when only reviews were answered', () => {
    expect(newWordsAnswered(day(keys(3)))).toBe(0);
  });
});

describe('Day complete line (D4)', () => {
  it('shows "N new words met today" under "Day complete!"', () => {
    const markup = page(day(keys(6)));
    const [line] = note(markup);
    expect(line).toMatch(/^<p\b/);
    // LT1: tomorrow's count follows on the same line.
    expect(shown(line)).toMatch(/^3 new words met today · /);
    expect(markup.indexOf('today-complete__note')).toBeGreaterThan(markup.indexOf('Day complete!'));
  });

  it('says "1 new word met today" for one', () => {
    const [line] = note(page(day([...keys(3), 'k3', 'k4'], { newCards: ['k3'], extraRounds: [] })));
    expect(shown(line)).toMatch(/^1 new word met today · /);
  });

  // D4 "when the day is complete and N > 0": k2 unanswered, so the day isn't complete
  it('shows no line before the day is complete', () => {
    const markup = page(day(['k0', 'k1', 'k3', 'k4', 'k5']));
    expect(markup).not.toContain('Day complete!');
    expect(note(markup)).toEqual([]);
  });

  // LT1: the line stays for tomorrow's count, without a met part.
  it('names no words met on a complete day with no new word answered', () => {
    const markup = page(day(keys(3), { newCards: [], extraRounds: [] }));
    expect(markup).toContain('Day complete!');
    expect(note(markup).map(shown).join()).not.toMatch(/met today/);
  });
});
