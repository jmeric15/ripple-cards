import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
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
  const rules = parse(stylesheets());
  const declsOn = (match: (s: string) => boolean, prop: string) =>
    decls(rules, match)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);

  it('positions each row so its connector can hang below it', () => {
    expect(declsOn((s) => s === '.round-row', 'position')).toContain('relative');
  });

  // 6.7a: the CSS connector became the svg path; round-path.acceptance pins its stroke colours,
  // dashes and that it doesn't move.
});
