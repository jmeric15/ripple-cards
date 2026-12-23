import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, stylesheets } from './fixtures';
import { todayRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// The round nodes' labels, the node to do now and the node CSS, kept from 6.7a's round-path tests
// when M7 T1.5a-2 took the path off Today (the rows stay, plain).
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (markup: string) =>
  elements(elements(markup, 'round-list')[0], 'round-row').filter((r) => r.startsWith('<li'));
const node = (row: string) => elements(row, 'round-row__node')[0] ?? '';
const openTag = (el: string) => el.slice(0, el.indexOf('>') + 1);

// 30 reviews → three rounds of 10 (README "30 or more make three"); keys from todayRounds.
const CARDS = deck(30);
const dayOf = (state: TodayState) => (state as { day: DayRecord }).day;
const R = todayRounds(dayOf(ready(CARDS)), CARDS).map((r) => r.cards.map((c) => c.key));
const FRESH = ready(CARDS);
const MID = ready(CARDS, [...R[0], ...R[1].slice(0, 4)]); // Round 1 done, Round 2 part-done
const ONLY_3 = ready(CARDS, R[2].slice(0, 2)); // Round 3 begun, Rounds 1 and 2 untouched
// Keep going: the day's two cards done, then extra rounds of new words.
const withExtras = (extraRounds: string[][], answered: string[]): TodayState => {
  const state = ready(deck(8).slice(0, 2), ['k0', 'k1', ...answered]);
  return { ...state, cards: deck(8), day: { ...dayOf(state), extraRounds } } as TodayState;
};
const EXTRA_OPEN = withExtras([['k2', 'k3']], []);
const EXTRA_SECOND = withExtras([keys(6).slice(2), ['k6', 'k7']], keys(6).slice(2));

describe('round nodes: labels (request.md M4 "a <ul> of buttons in order")', () => {
  it.each([
    ['a fresh day', FRESH, ['Start round 1', 'Start round 2', 'Start round 3']],
    ['Round 2 part-done', MID, [undefined, 'Continue round 2', 'Start round 3']],
    ['Round 3 begun', ONLY_3, ['Start round 1', 'Start round 2', 'Continue round 3']],
    ['an open extra after the day', EXTRA_OPEN, [undefined, 'Start extra round 1']],
  ])('%s: each open row ends in its node button', (_, state, labels) => {
    const rows = rowsOf(html(state));
    expect(rows.map((r) => /<button\b[^>]*aria-label="([^"]*)"/.exec(r)?.[1])).toEqual(labels);
    expect(elements(html(state), 'round-list')[0]).not.toMatch(/btn--compact|round-row__badge/);
  });

  it("an extra's node carries its game", () => {
    const extra = openTag(node(rowsOf(html(EXTRA_OPEN))[1]));
    expect(extra).toMatch(/round-row__node--(choice|typing|matching|flip)\b/);
  });
});

describe('the node to do now', () => {
  const kind = (row: string) => /round-row__node--(now|open|done)\b/.exec(openTag(node(row)))?.[1];
  it.each([
    ['fresh: Round 1 now', FRESH, ['now', 'open', 'open']],
    ['Continue first part-done: Round 2 now', MID, ['done', 'now', 'open']],
    ['a begun Round 3 over an untouched Round 1', ONLY_3, ['open', 'open', 'now']],
    ['day done: the open extra now', EXTRA_OPEN, ['done', 'now']],
    ['day done: the first open extra now', EXTRA_SECOND, ['done', 'done', 'now']],
  ])('%s; every other node --open or --done', (_, state, expected) => {
    expect(rowsOf(html(state)).map(kind)).toEqual(expected);
  });
});

describe('node colours and CSS', () => {
  const { outside, reduced } = splitReducedMotion(stylesheets());
  const rules = parse(outside);
  const on = (sel: string, prop: string, from = rules) =>
    decls(from, (s) => s === sel)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);

  // WCAG 2.2 SC 1.4.11: the ✓ is a glyph, non-text, 3:1.
  it.each(['light', 'dark'] as const)('%s: onSuccess on success ≥ 3:1', (t) => {
    const theme = palette[t] as Record<string, string>;
    expect(contrast(theme.onSuccess, theme.success)).toBeGreaterThanOrEqual(3);
  });

  // M7 T1.5b-1: a 44 px hit area round a 32 px disc (was a 64 px node).
  it('the node button is reset, 44px, and a done node is success with onSuccess', () => {
    const reset = decls(rules, (s) => s === '.round-row__node').map(([p]) =>
      p.replace(/-(color|family)$/, ''),
    );
    expect(reset).toEqual(
      expect.arrayContaining(['border', 'background', 'padding', 'font', 'color']),
    );
    expect(on('.round-row__node', 'width')).toEqual(['44px']);
    expect(on('.round-row__node--done', 'background').join()).toContain('var(--color-success)');
    expect(on('.round-row__node--done', 'color')).toContain('var(--color-on-success)');
  });

  it('the node joins the :focus-visible list and its press is cancelled under Reduce Motion', () => {
    const focus = rules.find((r) => r.selectors.includes('.btn:focus-visible'));
    expect(focus?.selectors).toContain('.round-row__node:focus-visible');
    expect(on('.round-row__node:active', 'transform')).toContain('translateY(2px)');
    expect(on('.round-row__node:active', 'transform', parse(reduced))).toContain('none');
  });
});
