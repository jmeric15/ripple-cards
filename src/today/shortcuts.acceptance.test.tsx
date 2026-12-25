import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse } from '../design/testReading';
import { palette } from '../design/tokens';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import { buttons, byClass, type ButtonNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 3, Change 1, P1-B1, P1-B2, P1-C4, P2-1. request.md:83 "Words, Add and
// Stats right under Start"; :116-117 "Empty and all-archived Todays keep their current entries";
// :122 "three across at 320 pt with labels wrapping"; :124-126 "inside Today's job, after Start,
// `nav` of three 44px chips (chip background, ink label, a 16px icon)"; :78 text WCAG AA.

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const OPEN = ready(deck(9));
const COMPLETE = ready(deck(9), keys(9));
// 30 unseen words: more than 3 days of new words, so no running-low notice sits in between (16.8).
const NOTHING_DUE: TodayState = {
  ...{ status: 'ready', cards: deck(30), streak: 0 },
  day: { day: '2026-03-10', reviews: [], newCards: [], answered: {} },
};
const row = (markup: string) => {
  const found = elements(markup, 'today-shortcuts');
  expect(found, 'one .today-shortcuts').toHaveLength(1);
  return found[0];
};
// M14 14.4a: the rows' card under the Today line.
const lastIn = (card: string) => card.endsWith(`${row(card)}</div>`);

describe('shortcuts row (plan.md Change 1)', () => {
  it.each([OPEN, COMPLETE, NOTHING_DUE])('nav "Shortcuts": Words, Add, Stats with icons', (s) => {
    const nav = row(html(s));
    expect(nav).toMatch(/^<nav\b[^>]*aria-label="Shortcuts"/);
    const chips = [...nav.matchAll(/<button\b[^>]*>.*?<\/button>/g)].map((m) => m[0]);
    expect(chips.map(shown)).toEqual(['Words', 'Add', 'Stats']);
    for (const chip of chips) {
      expect(chip).toMatch(/^<button\b[^>]*class="btn btn--shortcut\b/);
      expect(chip).toMatch(/<svg\b[^>]*aria-hidden="true"/); // the icon, beside its label
    }
  });

  it.each([0, 1, 2])('chip %i calls only its own handler', (index) => {
    const spies = { onWords: vi.fn(), onAddWord: vi.fn(), onStats: vi.fn() };
    const [nav] = byClass(TodayView({ ...props(OPEN), ...spies }), 'today-shortcuts');
    expect(nav, '.today-shortcuts').toBeDefined();
    (buttons(nav) as ButtonNode[])[index].props.onClick!();
    const calls = Object.values(spies).map((f) => f.mock.calls.length);
    expect(calls).toEqual([0, 1, 2].map((i) => (i === index ? 1 : 0)));
  });

  // M14 14.3b-2: the Start button went; the shortcuts follow the rows.
  it("open day: last in the Today's job card, after the rows", () => {
    const card = elements(html(OPEN), 'today-job__card')[0];
    expect(card.indexOf('round-list')).toBeGreaterThan(-1);
    expect(card.indexOf('round-list')).toBeLessThan(card.indexOf(row(card)));
    expect(lastIn(card)).toBe(true);
  });

  it("complete day: last in the Today's job card, not the page variant", () => {
    const card = elements(html(COMPLETE), 'today-job__card')[0];
    expect(lastIn(card)).toBe(true);
    expect(row(card)).not.toContain('today-shortcuts--page');
  });

  // M14 14.4a: Words mastered came first under the band; M14 14.4b: the Today line follows it.
  it('nothing-due day: directly after the Today line, as today-shortcuts--page', () => {
    const markup = html(NOTHING_DUE);
    expect(shown(markup)).toContain('Nothing due today');
    const card = elements(markup, 'today-job')[0];
    expect(markup.slice(markup.indexOf(card) + card.length).startsWith(row(markup))).toBe(true);
    expect(row(markup)).toMatch(/^<nav\b[^>]*class="[^"]*\btoday-shortcuts--page\b/);
  });

  it.each([[[]], [deck(3, { archived: true })]])(
    '[guard] no row on an empty or all-archived Today',
    (cards) => {
      expect(elements(html(ready(cards)), 'today-shortcuts')).toEqual([]);
    },
  );
});

describe('shortcuts CSS (P1-B1, P1-B2, P1-C4, P2-1)', () => {
  const rules = parse(stylesheets());
  const of = (match: (s: string) => boolean) => new Map(decls(rules, match));
  const fill = (d: Map<string, string>) => d.get('background') ?? d.get('background-color');

  it('.today-shortcuts: a 3-column grid at every width, stretched', () => {
    const d = of((s) => s === '.today-shortcuts');
    expect([d.get('display'), d.get('grid-template-columns'), d.get('align-self')]).toEqual([
      ...['grid', 'repeat(3, minmax(0, 1fr))', 'stretch'],
    ]);
  });

  it('.btn--shortcut: ≥44px tall, tight padding, ink on the track chip', () => {
    const d = of((s) => s === '.btn--shortcut');
    expect(parseFloat(d.get('min-height') ?? '0')).toBeGreaterThanOrEqual(44);
    expect(d.get('padding')).toBe('var(--space-2) var(--space-1)');
    expect([fill(d), d.get('color')]).toEqual(['var(--color-track)', 'var(--color-text)']);
  });

  it('[guard] nothing on the row stops a label wrapping', () => {
    const d = decls(rules, (s) => /btn--shortcut|today-shortcuts/.test(s));
    expect(
      d.filter(([p, v]) => /^(white-space: nowrap|overflow.*: hidden)$/.test(`${p}: ${v}`)),
    ).toEqual([]);
  });

  it('on the page: surface fill and a var(--color-border) edge', () => {
    const d = of((s) => s.startsWith('.today-shortcuts--page'));
    expect(fill(d)).toBe('var(--color-surface)');
    expect(d.get('border-color') ?? d.get('border') ?? '').toMatch(/var\(--color-border\)/);
  });

  it.each(['light', 'dark'] as const)('[guard] %s: ink on track ≥4.5, border on page ≥3', (t) => {
    expect(contrast(palette[t].text, palette[t].track)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette[t].border, palette[t].background)).toBeGreaterThanOrEqual(3);
  });
});
