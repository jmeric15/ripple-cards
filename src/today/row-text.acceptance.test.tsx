import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { deck, elements, keys, props, ready, shown, stripVisuallyHidden, voiced } from './fixtures';
import { GAME_SHORT_NAMES } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 14.3a-3 plan.md Step 1 "Row text and minutes". Design: a row's right side
// "10 · 2 min", a done round "9 of 10 right" (ripple-m13-16-design.md:33-34). Gate 1
// (request.md:86-87): rows' minutes rounded up, header their sum; only "Pick" → "Pick the word".
// Seconds a card (rounds.ts SECONDS): a review 8, typed 15. Non-breaking spaces read as spaces.
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
// Level practice LP1b: levels with no round show grey "No words here yet" rows (these cards have
// no schedule); the rows read here are the rounds', so the grey ones are left out.
const rowsOf = (markup: string) =>
  elements(markup, 'round-row').filter((r) => r.startsWith('<li') && !r.includes('round-row--off'));
const plain = (markup: string) => shown(markup.replace(/&nbsp;|&#160;|&#xa0;/gi, ' '));
const status = (row: string) => elements(row, 'round-row__status')[0] ?? '';
/** What the eye reads: visually-hidden words left out. */
const seen = (row: string) => plain(stripVisuallyHidden(status(row)));
/** What VoiceOver reads: aria-hidden words left out. */
const heard = (row: string) => voiced(status(row));
const minutes = (text: string) => Number(/(\d+) min\b/.exec(text)?.[1]);

// M14 14.3b-3: each case's row is the round to do now, which shows "Start ›" ("Continue ›") in place
// of its count, so the count and minutes are read as VoiceOver hears them, then ", up next".
describe('an open row: count, then its minutes rounded up (design:33, request.md:86)', () => {
  it.each([
    // 10 × 8 s = 80 s → 2 min (design:33's own example; rounding to nearest would say 1)
    ['a fresh round of 10', ready(deck(10)), 'Start ›', '10 cards · 2 min'],
    // 1 × 8 s: never "0 min"; VoiceOver says "card" for one
    ['a fresh round of 1', ready(deck(1)), 'Start ›', '1 card · 1 min'],
    ['3 of 8 left (3 × 8 s = 24 s)', ready(deck(8), keys(5)), 'Continue ›', '3 of 8 left · 1 min'],
    [
      '1 of 8 left (8 s), not "0 min"',
      ready(deck(8), keys(7)),
      'Continue ›',
      '1 of 8 left · 1 min',
    ],
    // 4 typed × 15 s = 60 s exactly: rounding up leaves 1
    ['4 typed, 60 s', ready(deck(4), [], { typing: keys(4) }), 'Start ›', '4 cards · 1 min'],
  ])('%s', (_, state, eye, voice) => {
    const [row] = rowsOf(html(state));
    expect(seen(row)).toBe(eye);
    expect(heard(row)).toBe(`${voice}, up next`);
  });
});

describe("the job card's minutes are the day's seconds rounded up once (17.0, plan gate Q1)", () => {
  // Recognise 8 × 8 s = 64 s → 2 min; Master 5 typed × 15 s = 75 s → 2 min. The day's 139 s
  // rounded up once is 3 (before 17.0 the rows' sum, 4).
  const page = html(ready(deck(13), [], { typing: keys(13).slice(8) }));

  it('the count reads "13 cards left · 3 min"', () => {
    expect(plain(elements(page, 'today-job__count')[0] ?? '')).toBe('13 cards left · 3 min');
  });

  it('its rows read 2 min and 2 min', () => {
    expect(rowsOf(page).map((row) => minutes(heard(row)))).toEqual([2, 2]);
  });
});

describe('done and Keep going rows: no minutes (design:34; plan "Keep going … unchanged")', () => {
  // The day's round of 2 done, then one open Keep going round of 4 new words.
  const state: TodayState = {
    status: 'ready',
    day: {
      ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [] },
      ...{ extraRounds: [['k2', 'k3', 'k4', 'k5']], answered: { k0: 'right', k1: 'right' } },
    },
    ...{ cards: deck(6), streak: 1 },
  };

  // M14 14.3b-3: the open Keep going row is the round to do now, so its "4 left" is heard.
  it('a done row "2 of 2 right", a Keep going row "4 left"', () => {
    // Level practice LP2 changed (G13): the done Recognise row's "done, 2 of 2 right" is its meta.
    const said = (row: string) => voiced(elements(row, 'round-row__meta--done')[0] ?? status(row));
    expect(rowsOf(html(state)).map(said)).toEqual(['done, 2 of 2 right', '4 left, up next']);
  });
});

describe('"Pick" → "Pick the word", and only that (request.md:87)', () => {
  it("GAME_SHORT_NAMES: pick is 'Pick the word', every other name unchanged", () => {
    expect(GAME_SHORT_NAMES).toEqual({
      ...{ choice: 'Choice', pick: 'Pick the word', swipe: 'Swipe', flip: 'Flip' },
      ...{ unscramble: 'Spell', sentence: 'Sentence', hint: 'Hint', gap: 'Gap' },
      ...{ typing: 'Typing', matching: 'Matching' },
    });
  });

  it("a Recognise row of words whose examples hold them lists 'Pick the word'", () => {
    // Every example holds its word, so the words that don't swipe play Pick the word.
    const cards = deck(10).map((card) => ({ ...card, example: `I see ${card.front} now.` }));
    const [row] = rowsOf(html(ready(cards)));
    const games = plain(elements(row, 'round-row__meta')[0] ?? '').split(' · ');
    expect(games).toContain('Pick the word');
  });
});
