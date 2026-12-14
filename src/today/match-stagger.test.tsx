import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, keyframes, parse, splitReducedMotion } from '../design/testReading';
import { motion } from '../design/tokens';
import { tokensToCss } from '../design/tokensToCss';
import type { StoredCard } from '../storage/db';
import { elements, shown, stylesheets } from './fixtures';
import { MatchBoardView } from './MatchBoardView';

// Sources: request.md:108 ("12 matching polish (miss shake, stagger)"); request.md:81 ("Animate
// only transform and opacity ... a still alternative for every animation"); plan.md:39-47 (step 3:
// each tile wrapped in `div.match__slot` with `style="--i: <row>"`, the same row index in both
// columns; `.match__slot` plays `motion-rise` (opacity 0 + translateY(8px) → none) via the
// `animation` shorthand with `backwards` fill; `animation-delay: calc(var(--i) *
// var(--motion-stagger))` declared AFTER the shorthand; token `motion.stagger = '40ms'`; Reduce
// Motion `.match__slot { animation: none }`; the slot is display:grid); plan.md:57-60 (step 5 asks).
// Board set-up copied from MatchBoardView.test.tsx.

const card = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], archived: false, createdAt: 1 },
});
const [A, B, C, D, E] = [
  card('a', 'gato', 'cat'),
  card('b', 'perro', 'dog'),
  card('c', 'búho', 'owl'),
  card('d', 'zorro', 'fox'),
  card('e', 'oso', 'bear'),
];
type Props = Parameters<typeof MatchBoardView>[0];
const html = (overrides: Partial<Props>) =>
  renderToString(
    <MatchBoardView
      {...{ fronts: [A, B, C, D, E], backs: [C, A, E, D, B], matched: [] }}
      {...{ onTap: () => {}, onNext: () => {}, nextLabel: 'Next board', ...overrides }}
    />,
  );
// Each slot as "<--i> <its one button's label>", in document order.
const slots = (page: string) =>
  elements(page, 'match__slot').map((slot) => {
    const i = /style="[^"]*--i:\s*(\d+)/.exec(slot)?.[1];
    const count = slot.match(/<button\b/g)?.length ?? 0;
    return `${i} ${count === 1 ? shown(slot) : `${count} buttons`}`;
  });

describe('each tile sits in a .match__slot carrying its row (plan.md:39-41, 57)', () => {
  // plan.md:40-41 "wrapped in `div.match__slot` with `style="--i: <row>"` (the same row index in
  // both columns)"; a 5-pair board (BOARD_MAX) so the last row is 4
  it('wraps every tile, fronts then backs, with --i = its row', () => {
    expect(slots(html({}))).toEqual([
      ...['0 gato', '1 perro', '2 búho', '3 zorro', '4 oso'],
      ...['0 owl', '1 cat', '2 bear', '3 fox', '4 dog'],
    ]);
  });

  // plan.md:40 "div.match__slot"
  it('is a div, one per tile', () => {
    const found = elements(html({}), 'match__slot');
    expect(found).toHaveLength(10);
    expect(found.every((slot) => slot.startsWith('<div'))).toBe(true);
  });

  // plan.md:44-45 the rise "is on the wrapper, so the button's own pop/shake never replaces it":
  // a matched tile is still wrapped, in the same row
  it('keeps a matched tile in its slot', () => {
    expect(slots(html({ matched: ['a'] }))).toContain('0 gato ✓ (matched)');
  });
});

describe('the staggered rise (plan.md:41-47, 58-59)', () => {
  const css = stylesheets();
  const { outside, reduced } = splitReducedMotion(css);
  const slotDecls = decls(parse(outside), (s) => s === '.match__slot');
  const squash = (v: string) => v.replace(/\s+/g, ' ').trim();
  const lastOf = (property: string) =>
    slotDecls
      .filter(([p]) => p === property)
      .map(([, v]) => squash(v))
      .at(-1);

  // plan.md:41-42 "`.match__slot` plays a new `motion-rise` keyframe ... via the `animation`
  // shorthand"; plan.md:43-44 "`backwards` fill in the shorthand"
  it('plays motion-rise with a backwards fill', () => {
    const words = lastOf('animation')?.split(/\s+/) ?? [];
    expect(words).toContain('motion-rise');
    expect(words).toContain('backwards');
  });

  // plan.md:42 "animation-delay: calc(var(--i) * var(--motion-stagger))"
  it('delays each slot by its row times --motion-stagger', () => {
    expect(lastOf('animation-delay')?.replace(/\s/g, '')).toBe(
      'calc(var(--i)*var(--motion-stagger))',
    );
  });

  // plan.md:42-43 the delay is "declared AFTER the shorthand (else it resets to 0)"; plan.md:59
  // "the delay is the last delay the rule declares"
  it('declares the delay after the last animation shorthand', () => {
    const order = slotDecls.map(([p]) => p);
    expect(order.lastIndexOf('animation-delay')).toBeGreaterThan(order.lastIndexOf('animation'));
  });

  // plan.md:46-47 "The slot is display:grid so the button keeps filling the column width"
  it('is a grid', () => {
    expect(lastOf('display')).toBe('grid');
  });

  // plan.md:42 "opacity 0 + translateY(8px) → none"; request.md:81 transform and opacity only
  it('motion-rise rises from 8px below, transparent, on transform and opacity only', () => {
    expect(keyframes(css).get('motion-rise')?.sort()).toEqual(['opacity', 'transform']);
    const body = /@keyframes\s+motion-rise\s*\{([\s\S]*?\}\s*)\}/.exec(css)?.[1] ?? '';
    expect(squash(body)).toMatch(/opacity: 0\b/);
    expect(squash(body)).toMatch(/transform: translateY\(8px\)/);
  });

  // plan.md:46 "Reduce Motion: `.match__slot { animation: none }`"; request.md:81
  it('is still under Reduce Motion', () => {
    const still = decls(parse(reduced), (s) => s === '.match__slot')
      .filter(([p]) => p === 'animation')
      .map(([, v]) => v.trim());
    expect(still.at(-1)).toBe('none');
  });
});

describe('motion.stagger token (plan.md:44)', () => {
  // plan.md:44 "New token `motion.stagger = '40ms'`"
  it("is '40ms'", () => {
    expect(motion.stagger).toBe('40ms');
  });

  // plan.md:42 the delay reads `--motion-stagger`; tokens are emitted by tokensToCss
  it('is emitted as --motion-stagger', () => {
    expect(tokensToCss()).toContain('--motion-stagger: 40ms;');
  });
});
