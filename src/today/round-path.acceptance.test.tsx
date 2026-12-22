import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { ringArc } from '../design/ProgressRing';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { palette } from '../design/tokens';
import type { DayRecord } from '../storage/db';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import { todayRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 1 (6.7a rounds as nodes on a winding path) as changed by plan review
// r1 (R1-1..R1-7, R1-10) and r2 (R2-1..R2-4). request.md:40-42: "Still a <ul> of buttons in order
// for VoiceOver; the path SVG is aria-hidden; nodes zig-zag left/right by index; no new animation".
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (markup: string) =>
  elements(elements(markup, 'round-list')[0], 'round-row').filter((r) => r.startsWith('<li'));
const liClasses = (row: string) => /^<li\b[^>]*class="([^"]*)"/.exec(row)![1].split(/\s+/);
const node = (row: string) => elements(row, 'round-row__node')[0] ?? '';
const openTag = (el: string) => el.slice(0, el.indexOf('>') + 1);
const pathD = (row: string, cls: string) =>
  new RegExp(`<path\\b[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`)
    .exec(row)?.[0]
    .match(/\bd="([^"]*)"/)?.[1];

// 30 reviews → three rounds of 10 (README "30 or more make three"); keys from todayRounds.
const CARDS = deck(30);
const dayOf = (state: TodayState) => (state as { day: DayRecord }).day;
const R = todayRounds(dayOf(ready(CARDS)), CARDS).map((r) => r.cards.map((c) => c.key));
const FRESH = ready(CARDS);
const MID = ready(CARDS, [...R[0], ...R[1].slice(0, 4)]); // Round 1 done, Round 2 part-done
const ONLY_3 = ready(CARDS, R[2].slice(0, 2)); // Round 3 begun, Rounds 1 and 2 untouched
// Keep going: the day's two cards done, then extra rounds of new words (pattern of keep-going-today).
const withExtras = (extraRounds: string[][], answered: string[]): TodayState => {
  const state = ready(deck(8).slice(0, 2), ['k0', 'k1', ...answered]);
  return { ...state, cards: deck(8), day: { ...dayOf(state), extraRounds } } as TodayState;
};
const EXTRA_OPEN = withExtras([['k2', 'k3']], []);
const EXTRA_SECOND = withExtras([keys(6).slice(2), ['k6', 'k7']], keys(6).slice(2));

describe('round nodes: order and labels (Step 1; request.md:41 "a <ul> of buttons in order")', () => {
  it.each([
    ['a fresh day', FRESH, ['Start round 1', 'Start round 2', 'Start round 3']],
    ['Round 2 part-done', MID, [undefined, 'Continue round 2', 'Start round 3']],
    ['Round 3 begun', ONLY_3, ['Start round 1', 'Start round 2', 'Continue round 3']],
    ['an open extra after the day', EXTRA_OPEN, [undefined, 'Start extra round 1']],
  ])('%s: each row is its text, then the node button with the old label', (_, state, labels) => {
    const rows = rowsOf(html(state));
    expect(rows.map((r) => /<button\b[^>]*aria-label="([^"]*)"/.exec(r)?.[1])).toEqual(labels);
    for (const row of rows.filter((r) => r.includes('<button'))) {
      expect(row.indexOf('<button')).toBeGreaterThan(row.indexOf('round-row__text'));
      expect(openTag(node(row))).toMatch(/^<button\b/);
    }
    expect(elements(html(state), 'round-list')[0]).not.toMatch(/btn--compact|round-row__badge/);
  });

  it("a done row's node is an aria-hidden ✓ and no button; an extra's carries its game (R2-4)", () => {
    const done = rowsOf(html(MID))[0];
    expect(openTag(node(done))).toMatch(/^<span\b[^>]*aria-hidden="true"/);
    expect(shown(node(done))).toBe('✓');
    expect(done).not.toContain('<button');
    const extra = openTag(node(rowsOf(html(EXTRA_OPEN))[1]));
    expect(extra).toMatch(/round-row__node--(choice|typing|matching|flip)\b/);
  });
});

describe('the node to do now (Step 1 `now`, R1-5, R1-7)', () => {
  const kind = (row: string) => /round-row__node--(now|open|done)\b/.exec(openTag(node(row)))?.[1];
  const kinds = (state: TodayState) => rowsOf(html(state)).map(kind);
  it.each([
    ['fresh: Round 1 now', FRESH, ['now', 'open', 'open']],
    ['Continue first part-done: Round 2 now', MID, ['done', 'now', 'open']],
    ['a begun Round 3 over an untouched Round 1', ONLY_3, ['open', 'open', 'now']],
    ['day done: the open extra now', EXTRA_OPEN, ['done', 'now']],
    ['day done: the first open extra now', EXTRA_SECOND, ['done', 'done', 'now']],
  ])('%s; every other node --open or --done', (_, state, expected) => {
    expect(kinds(state)).toEqual(expected);
  });

  it("the now node's arc is an aria-hidden svg, and the page keeps exactly one .progress-ring", () => {
    const page = html(MID);
    const now = node(rowsOf(page)[1]);
    expect(now).toMatch(/<svg\b[^>]*aria-hidden="true"/);
    expect(now).toContain('stroke-dasharray');
    expect(now).not.toContain('progressbar');
    expect(now).not.toMatch(/<div\b/);
    expect(elements(page, 'progress-ring')).toHaveLength(1);
  });
});

describe('zig-zag and the path drawing (Step 1 Path, R1-1, R1-10)', () => {
  it('odd rows are --right, extras continuing; each row has one aria-hidden svg.round-row__link', () => {
    const right = (s: TodayState) =>
      rowsOf(html(s)).map((r) => liClasses(r).includes('round-row--right'));
    expect([right(FRESH), right(EXTRA_SECOND)]).toEqual([
      [false, true, false],
      [false, true, false],
    ]);
    for (const row of rowsOf(html(FRESH))) {
      const svgs = row.match(/<svg\b[^>]*round-row__link[^>]*>/g) ?? [];
      expect(svgs).toHaveLength(1);
      for (const attr of [
        'aria-hidden="true"',
        'viewBox="0 0 100 100"',
        'preserveAspectRatio="none"',
      ])
        expect(svgs[0]).toContain(attr);
    }
  });

  // in: top middle (50,0) to the node centre (X,50); out: node centre to bottom middle (50,100)
  const ends = (row: string, cls: string) => {
    const n = pathD(row, cls)?.match(/[\d.]+/g);
    return n ? `${n[0]},${n[1]}→${n.at(-2)},${n.at(-1)}` : '-';
  };
  it.each([
    [
      'three day rounds',
      FRESH,
      ['- 25,50→50,100', '50,0→75,50 75,50→50,100', '50,0→25,50 25,50→50,100'],
    ],
    ['a day round then an extra', EXTRA_OPEN, ['- 25,50→50,100', '50,0→75,50 75,50→50,100']],
  ])(
    // 6.7b: the next stop always follows, so the last round keeps its __out half.
    '%s: no __in on the first row, every round has __out, x 25 left, 75 right',
    (_, state, want) => {
      const got = rowsOf(html(state)).map(
        (r) => `${ends(r, 'round-row__in')} ${ends(r, 'round-row__out')}`,
      );
      expect(got).toEqual(want);
    },
  );
});

describe('tokens and ringArc (Step 1 tokens.ts, R1-6, R2-3)', () => {
  const theme = (t: 'light' | 'dark') => palette[t] as Record<string, string>;
  // WCAG 2.2 SC 1.4.11: the ✓ is a glyph, non-text, 3:1; roundBadge goes with the badge (R1-6)
  it.each(['light', 'dark'] as const)('%s: onSuccess on success ≥ 3:1, no roundBadge', (t) => {
    expect(contrast(theme(t).onSuccess, theme(t).success)).toBeGreaterThanOrEqual(3);
    expect(theme(t)).not.toHaveProperty('roundBadge');
  });

  // size 88, stroke 8: radius (88 − 8) / 2 = 40, circumference 2π·40 ≈ 251.327, centre 44
  it.each([
    [0.5, 125.664],
    [Number.NaN, 251.327], // NaN counts as 0 (ProgressRing's doc comment)
    [2, 0],
    [-1, 251.327],
  ])('ringArc(%d, 88, 8) has offset %d', (value, offset) => {
    const { radius, centre, circumference, offset: got } = ringArc(value, 88, 8);
    expect([radius, centre]).toEqual([40, 44]);
    expect(circumference).toBeCloseTo(251.327, 3);
    expect(got).toBeCloseTo(offset, 3);
  });
});

describe('path CSS (Step 1 CSS, R1-1..R1-4, R2-1, R2-2)', () => {
  const { outside, reduced } = splitReducedMotion(stylesheets());
  const rules = parse(outside);
  const on = (match: (s: string) => boolean, prop: string, from = rules) =>
    decls(from, match)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);
  const is = (sel: string) => (s: string) => s === sel;
  const nodeSel = (s: string) => s.endsWith('.round-row__node') && !s.includes(':');
  const link = (s: string) => /round-row__(link|in|out)\b/.test(s);

  const props = (sel: string, ...names: string[]) => names.map((p) => on(is(sel), p).join());

  it('rows are a 2-column grid, the node centred in column 1 or 2 above the link', () => {
    const row = props('.round-row', 'display', 'padding', 'gap', 'min-height', 'position');
    expect(row).toEqual(['grid', '0', '0', '104px', 'relative']);
    const columns = /^repeat\(2,\s*minmax\(0,\s*1fr\)\)$/;
    expect(props('.round-row', 'grid-template-columns')[0]).toMatch(columns);
    expect(props('.round-list', 'gap')).toEqual(['0']);
    const node = props('.round-row__node', 'justify-self', 'align-self', 'position', 'z-index');
    expect(node).toEqual(['center', 'center', 'relative', '1']);
    const link1 = props('.round-row__link', 'pointer-events', 'z-index', 'position');
    expect(link1).toEqual(['none', '0', 'absolute']);
    expect(on(nodeSel, 'grid-row').join()).toMatch(/^1\b|,1\b/);
    expect(on((s) => nodeSel(s) && !s.includes('--right'), 'grid-column').join()).toMatch(/\b1\b/);
    expect(on((s) => nodeSel(s) && s.includes('.round-row--right'), 'grid-column').join()).toMatch(
      /\b2\b/,
    );
    const text = decls(rules, is('.round-row__text')).map(([p, v]) => `${p}:${v}`);
    expect(text).toContain('overflow-wrap:anywhere');
    expect(text.join()).toMatch(/padding[\w-]*:[^,]*var\(--space-2\)/);
  });

  // R1-2 ahead: --color-border dashed; walked: --color-success solid
  it('the path is dashed --color-border ahead and solid --color-success where walked', () => {
    const ahead = (s: string) => link(s) && !s.includes('--done');
    expect(on(ahead, 'stroke')).toContain('var(--color-border)');
    expect(on(ahead, 'stroke-dasharray')).not.toEqual([]);
    const walkedOut = (s: string) =>
      s.includes('.round-row--done') && s.endsWith('.round-row__out');
    const walkedIn = (s: string) =>
      /\.round-row--done \+ \.round-row\b/.test(s) && s.endsWith('.round-row__in');
    for (const walked of [walkedOut, walkedIn]) {
      expect(on(walked, 'stroke')).toContain('var(--color-success)');
      expect(on(walked, 'stroke-dasharray')).toContain('none');
    }
  });

  it('the path neither transitions nor animates, and needs no Reduce Motion rule', () => {
    expect(decls(rules, link)).not.toEqual([]);
    expect(decls(rules, link).filter(([p]) => /^(transition|animation)/.test(p))).toEqual([]);
    expect(parse(reduced).some((r) => r.selectors.some(link))).toBe(false);
  });

  it('the node button is reset, at least 64px, and a done node is success with onSuccess', () => {
    const reset = decls(rules, is('.round-row__node')).map(([p]) =>
      p.replace(/-(color|family)$/, ''),
    );
    expect(reset).toEqual(
      expect.arrayContaining(['border', 'background', 'padding', 'font', 'color']),
    );
    const nodes = (s: string) => s.startsWith('.round-row__node') && !s.includes(' ');
    const sizes = on(nodes, 'width').filter((v) => /px$/.test(v));
    expect(sizes).not.toEqual([]);
    expect(Math.min(...sizes.map(parseFloat))).toBeGreaterThanOrEqual(64);
    expect(on(is('.round-row__node--done'), 'background').join()).toContain('var(--color-success)');
    expect(on(is('.round-row__node--done'), 'color')).toContain('var(--color-on-success)');
  });

  it('the node joins the :focus-visible list and its press is cancelled under Reduce Motion', () => {
    const focus = rules.find((r) => r.selectors.includes('.btn:focus-visible'));
    expect(focus?.selectors).toContain('.round-row__node:focus-visible');
    expect(on(is('.round-row__node:active'), 'transform')).toContain('translateY(2px)');
    expect(on(is('.round-row__node:active'), 'transform', parse(reduced))).toContain('none');
  });
});
