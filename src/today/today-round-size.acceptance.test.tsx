import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan step 3 (plan.md:23-24), "After plan round 1" B1 and C2 (plan.md:32-33) and
// "After plan round 2" C1 (plan.md:40). request.md:3 "A round size setting (for example 5, 8 or
// 12), with every due card staying in the day".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const THIRTEEN = ready(deck(13)); // 13 reviews k0–k12, multiple choice
const rows = (state = THIRTEEN, roundSize: number) =>
  elements(renderToString(<TodayView {...props(state)} roundSize={roundSize} />), 'round-row').map(
    (row) => shown(row),
  );

describe('TodayView cuts rows at its roundSize prop (plan.md:24, 32)', () => {
  // plan.md:18 "13 reviews at 5 → 5,4,4; at 12 → 7,6"; 13 at 8 → 7,6 (fewest rounds of ≤ 8)
  it.each([
    [5, ['5 left', '4 left', '4 left']],
    [8, ['7 left', '6 left']],
    [12, ['7 left', '6 left']],
  ])('13 reviews at %i', (size, lefts) => {
    const got = rows(THIRTEEN, size);
    expect(got.map((r) => /\d+ left/.exec(r)?.[0])).toEqual(lefts);
    expect(got.every((r) => r.startsWith('Review'))).toBe(true);
  });

  // plan.md:18 "new words 6 at size 5 → one round of 6 (not 5+1)"
  it('6 new words at size 5 make one New words row of 6', () => {
    const state = ready(deck(6), [], { newCards: keys(6) });
    expect(rows(state, 5)).toEqual([expect.stringMatching(/^New words .*6 left · Matching pairs/)]);
  });

  // plan.md:8-9 "rows regroup from the stored queue; progress is per card (`answered`), so nothing
  // done is lost": k0–k4 answered is round 1 done at 5, and 5 of round 1's 7 at 8
  it('progress stays with the cards when the size changes', () => {
    const state = ready(deck(13), keys(5));
    // M3 PR 8: a part-done row reads "N of M left".
    const lefts = (size: number) =>
      rows(state, size).map((r) => /done|\d+( of \d+)? left/.exec(r)?.[0]);
    expect(lefts(5)).toEqual(['done', '4 left', '4 left']);
    expect(lefts(8)).toEqual(['2 of 7 left', '6 left']);
  });
});

describe('screenFor takes the round size from the mode (plan.md:33)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  type RoundMode = Parameters<typeof screenFor>[0];
  const run = (index: number, size: number) =>
    screenFor({ screen: 'round', index, size } as RoundMode, THIRTEEN);
  const runningKeys = (index: number, size: number) => {
    const got = run(index, size);
    return 'running' in got ? got.running?.round.cards.map((c) => c.key) : undefined;
  };

  // plan.md:32 "with size 5, screenFor({screen:'round', index:1, size:5}, state).running.round.cards
  // equals TodayView's second row's cards": 13 at 5 → k0–k4, k5–k8, k9–k12
  it("index 1 at size 5 is the second row's four cards", () => {
    expect(runningKeys(1, 5)).toEqual(['k5', 'k6', 'k7', 'k8']);
    expect(rows(THIRTEEN, 5)[1]).toContain('4 left');
  });

  // 13 at 12 → k0–k6, k7–k12
  it('index 1 at size 12 is k7–k12', () => {
    expect(runningKeys(1, 12)).toEqual(keys(13).slice(7));
  });

  // 13 at 5 has a third round; at 12 it doesn't, so screenFor falls back to the checklist
  it.each([
    [5, 'round-2'],
    [12, 'today'],
  ])('index 2 at size %i → %s', (size, name) => {
    expect(run(2, size).name).toBe(name);
  });

  // plan.md:33 "another tab changing the setting can't regroup a running round"
  it('ignores a different stored setting', () => {
    const raw = JSON.stringify({
      newPerDay: 10,
      accentsMustMatch: false,
      sound: false,
      roundSize: 12,
    });
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: () => {} });
    expect(runningKeys(1, 5)).toEqual(['k5', 'k6', 'k7', 'k8']);
  });
});

// TodayScreen only shows rows after its async load, which render-to-string never runs, so this
// reads the source (as round-settings.test.ts does).
describe('TodayScreen reads roundSize once and uses it for rows and Start (plan.md:23, 40)', () => {
  const source = readFileSync(new URL('./TodayScreen.tsx', import.meta.url), 'utf8');
  const todayView = source.slice(source.indexOf('<TodayView\n'));
  const onStart = /onStart=\{\(index\)\s*=>[^}]*\}\)?\}/.exec(todayView)?.[0] ?? '';

  // plan.md:40 "reads `const roundSize = readSettings().roundSize` ONCE per render"
  it('reads readSettings().roundSize once', () => {
    expect(source.match(/const roundSize = readSettings\(\)\.roundSize;/g)).toHaveLength(1);
    expect(source.match(/readSettings\(\)\.roundSize/g)).toHaveLength(1);
  });

  // plan.md:40 "passes the same value to TodayView's rows"
  it("passes it to TodayView's rows", () => {
    expect(todayView.slice(0, todayView.indexOf('/>'))).toMatch(/\broundSize=\{roundSize\}/);
  });

  // plan.md:40 "onStart={(index) => setMode({ screen: 'round', index, size: roundSize })}";
  // "onStart uses that variable, not a second readSettings()"
  it('Start takes the size from that variable', () => {
    expect(onStart).toMatch(/setMode\(\{\s*screen: 'round',\s*index,\s*size: roundSize\s*\}\)/);
    expect(onStart).not.toContain('readSettings');
  });
});
