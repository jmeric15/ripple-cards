import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion, type Rule } from '../design/testReading';
import { deck, elements, props, ready, stylesheets } from './fixtures';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (rows joined as a path). request.md:35 'Today's rows read as a learning
// path, reviews first and new words last'; request.md:40–41 "the round rows are joined by a
// connector line so they read as a path". Standing rule (request.md:10): motion only by transform and
// opacity; the connector is static.
const rows = (markup: string) => elements(markup, 'round-row').filter((r) => r.startsWith('<li'));
const rowClass = (row: string) => /^<li\b[^>]*class="([^"]*)"/.exec(row)?.[1].split(/\s+/) ?? [];

// 20 cards → two rounds, reviews dealt in turn: k0, k2 … k18 and k1, k3 … k19 (M6 floor)
const CARDS = deck(20);
const FIRST_ROUND = ['k0', 'k2', 'k4', 'k6', 'k8', 'k10', 'k12', 'k14', 'k16', 'k18'];

describe('Today rows as a path: done rows (plan.md Step 2)', () => {
  it('marks a complete row round-row--done and leaves an incomplete one plain', () => {
    const markup = renderToString(<TodayView {...props(ready(CARDS, FIRST_ROUND))} />);
    const [first, second] = rows(markup);
    expect(rowClass(first)).toContain('round-row--done');
    expect(rowClass(second)).toContain('round-row');
    expect(rowClass(second)).not.toContain('round-row--done');
  });

  it('marks no row done before any round is played', () => {
    const markup = renderToString(<TodayView {...props(ready(CARDS))} />);
    expect(rows(markup)).toHaveLength(2);
    expect(markup).not.toContain('round-row--done');
  });

  // A row half answered is not complete
  it('does not mark a part-answered row done', () => {
    const markup = renderToString(<TodayView {...props(ready(CARDS, ['k0', 'k1']))} />);
    expect(markup).not.toContain('round-row--done');
  });
});

describe('Today rows as a path: the connector (plan.md Step 2)', () => {
  const css = stylesheets();
  const { outside, reduced } = splitReducedMotion(css);
  const rules = parse(outside);
  const connector = (r: string) => r.includes('.round-row') && r.endsWith('::after');
  const all = (match: (s: string) => boolean) => decls(rules, match);
  const declsOn = (match: (s: string) => boolean, prop: string) =>
    all(match)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);
  const plain = (s: string) =>
    connector(s) && !s.includes('--done') && s.includes(':not(:last-child)');
  const done = (s: string) => connector(s) && s.includes('.round-row--done');

  it('positions each row so its connector can hang below it', () => {
    expect(declsOn((s) => s === '.round-row', 'position')).toContain('relative');
  });

  // Every row but the last draws a line to the next, in the border colour before it is walked
  it('draws a connector under every row but the last, in --color-border', () => {
    expect(declsOn(plain, 'position')).toContain('absolute');
    // From the badge's centre down; the next row's ::before runs up from its badge to meet it.
    expect(declsOn(plain, 'top')).toContain('50%');
    const upper = (sel: string) => sel === '.round-row + .round-row::before';
    expect(declsOn(upper, 'bottom')).toContain('50%');
    const paint = [...declsOn(plain, 'background'), ...declsOn(plain, 'background-color')];
    expect(paint.join(' ')).toContain('var(--color-border)');
  });

  // The walked part of the path turns green after a done row
  it('colours the connector after a done row with --color-success', () => {
    const paint = [...declsOn(done, 'background'), ...declsOn(done, 'background-color')];
    expect(paint.join(' ')).toContain('var(--color-success)');
  });

  // request.md:10: static, so nothing moves and nothing needs a Reduce Motion alternative
  it('does not animate the connector', () => {
    const moving = all(connector).filter(([p]) => /^(transition|animation)/.test(p));
    expect(moving).toEqual([]);
    expect(parse(reduced).some((r: Rule) => r.selectors.some(connector))).toBe(false);
  });
});
