import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { deck, elements, keys, props, ready, shown, voiced } from './fixtures';
import { minutesLeft, type TodayRound } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 17.0 plan Step 3 "The Today line's minutes come from the day's total seconds".
// request.md Plan gate answer 1 ("all three"): "Today's minutes from total seconds"; the milestone
// plan's deferred note 15.7 c1-F1 "Today line minutes summed after rounding" and its 17.0 entry:
// "the Today line's minutes from the day's total seconds, not the sum of rounded-up rows (it can read
// 16 min under "Fits your 15-min goal")". plan.md Step 3: "whole minutes of the summed seconds,
// rounded up once … Rows keep their own rounded minutes"; "three 20-second rows read "3 min""; "two
// 30-second rows → 1 min"; "Other cases (0, 1, 299, 300, 301 s; no rounds) unchanged".

/** A round of the day with only the fields minutesLeft reads: `estimate` seconds left. */
const round = (estimate: number): TodayRound => ({
  ...{ stages: [], cards: [], done: 0, total: 10, right: 0, complete: false },
  estimate,
});

describe("minutesLeft: the rounds' seconds summed, then rounded up once (plan Step 3)", () => {
  // plan Step 3 "three 20-second rows read "3 min"": 60 s is 1 min
  it('three 20-second rounds → 1 min', () => {
    expect(minutesLeft([round(20), round(20), round(20)])).toBe(1);
  });

  // plan Step 3 "two 30-second rows → 1 min" (replaces M14 14.3a-3's "the sum of the rows")
  it('two 30-second rounds → 1 min', () => {
    expect(minutesLeft([round(30), round(30)])).toBe(1);
  });

  // milestone plan 17.0 "it can read 16 min under "Fits your 15-min goal"": 301 + 301 + 298 s is
  // 900 s, exactly 15 min (rows 6 + 6 + 5 = 17 when each is rounded first)
  it("rounds of 301, 301 and 298 seconds → 15 min, a 15-min goal's own time", () => {
    expect(minutesLeft([round(301), round(301), round(298)])).toBe(15);
  });

  // a part minute still rounds up: 61 s is 2 min, never 1 (plan Step 3 "rounded up once"); passes on
  // main too (1 + 1), guarding against rounding to nearest
  it('rounds of 30 and 31 seconds → 2 min', () => {
    expect(minutesLeft([round(30), round(31)])).toBe(2);
  });

  // plan Step 3 "Other cases (0, 1, 299, 300, 301 s; no rounds) unchanged"; pins unchanged behaviour
  it.each([
    [0, 0],
    [1, 1],
    [299, 5],
    [300, 5],
    [301, 6],
  ])('one round of %i s → %i min', (seconds, minutes) => {
    expect(minutesLeft([round(seconds)])).toBe(minutes);
  });

  // plan Step 3 "no rounds … unchanged"; pins unchanged behaviour
  it('no rounds → 0', () => {
    expect(minutesLeft([])).toBe(0);
  });
});

describe('the Today line and the rows (plan Step 3)', () => {
  // Seconds a card (README Today; pace.ts SECONDS): a review 8, a typed review 15. Recognise 8 × 8 s
  // = 64 s → its row "2 min"; Master 5 × 15 s = 75 s → its row "2 min". The day's 139 s rounded up
  // once is 3 min.
  const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
  const page = html(ready(deck(13), [], { typing: keys(13).slice(8) }));
  const plain = (markup: string) => shown(markup.replace(/&nbsp;|&#160;|&#xa0;/gi, ' '));
  // Level practice LP1b: Build and Recall show grey rows (these cards have no schedule); the rows
  // read here are the rounds', so the grey ones are left out.
  const rows = elements(page, 'round-row').filter(
    (row) => row.startsWith('<li') && !row.includes('round-row--off'),
  );
  const rowMinutes = (row: string) =>
    Number(/(\d+) min\b/.exec(voiced(elements(row, 'round-row__status')[0] ?? ''))?.[1]);

  // plan Step 3 "whole minutes of the summed seconds, rounded up once"
  it('the line reads "13 cards left · 3 min"', () => {
    expect(plain(elements(page, 'today-job__count')[0] ?? '')).toBe('13 cards left · 3 min');
  });

  // plan Step 3 "Rows keep their own rounded minutes"; pins unchanged behaviour
  it('its rows still read 2 min and 2 min', () => {
    expect(rows.map(rowMinutes)).toEqual([2, 2]);
  });
});
