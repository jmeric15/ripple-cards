import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { parse, values } from '../design/testReading';
import { byClass, classes, elements, inside, text, type ElementNode } from '../today/testVnodes';
import type { StatsState } from './statsActions';
import { StatsView } from './StatsScreen';

// Acceptance, plan step 3. request.md:132 "Stats in grouped cards"; request.md:133 "a long centred
// column of numbers with no cards to group them, and Back is below the fold" and "the hierarchy
// should lead with the streak and accuracy"; request.md:135-136 one alignment, full-width cards and
// buttons. Card classes, headings and order: plan step 3.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const NOW = Date.UTC(2026, 2, 10, 3);
const READY: StatsState = { status: 'ready', days: [], log: [], todayKey: '2026-03-10' };
const view = (state: StatsState | undefined): ComponentChildren =>
  StatsView({ state, cards: [], streak: 3, now: NOW, onBack: () => {}, onRetry: () => {} });
const within = (card: ElementNode) => elements(card.props.children);
const heading = (card: ElementNode) => text(within(card).find((el) => el.type === 'h3'));
const labels = (card: ElementNode) =>
  byClass(card.props.children, 'stat-tile__label').map((el) => text(el));
// One expansion per tree: testVnodes calls StatsContent afresh on every helper call, so nodes from
// two calls are never identical.
const expand = (tree: ComponentChildren) => {
  const all = elements(tree);
  const cards = all.filter((el) => classes(el).includes('stats-card'));
  const find = (label: string) =>
    all.find((el) => el.type === 'button' && text(el).trim() === label)!;
  const cardOf = (el: ElementNode) => cards.find((c) => inside(c, el));
  return { all, cards, find, cardOf };
};

describe('Stats in grouped cards', () => {
  // request.md:133 lead with streak and accuracy; plan step 3: four section.card.stats-card,
  // (1) Streak + Accuracy with no heading, (2) Cards, (3) Next 7 days, (4) Last 12 weeks
  // M3 PR 7 adds Words learnt after Cards; M12 10.4 Words that keep slipping after it. M12 10.3:
  // Your week leads (Gate 0 Q4 "at the top of Stats", newer than request.md:133), then streak.
  it('groups the figures into seven cards, Your week first, then streak and accuracy', () => {
    const cards = byClass(view(READY), 'stats-card');
    expect(cards.map((c) => [c.type, classes(c).includes('card')])).toEqual(
      Array(7).fill(['section', true]),
    );
    expect(cards.map(heading)).toEqual([
      'Your week',
      '',
      'Cards',
      'Words learnt',
      'Words that keep slipping',
      'Next 7 days',
      'Last 12 weeks',
    ]);
    expect(labels(cards[1])).toEqual(['Streak', 'Accuracy']);
    expect(labels(cards[2])).toEqual(['New', 'Learning', 'Mature']);
    expect(within(cards[3]).some((el) => classes(el).includes('learnt-chart'))).toBe(true);
    expect(within(cards[5]).some((el) => classes(el).includes('forecast'))).toBe(true);
    const inLast = within(cards[6]).flatMap(classes);
    expect(inLast).toEqual(expect.arrayContaining(['heatmap', 'heatmap__legend']));
  });

  // request.md:133 "Back is below the fold"; request.md:135 one button width; plan step 3: Back
  // btn--ghost btn--block after the cards
  it('puts a full-width Back after the cards', () => {
    const { all, cards, find, cardOf } = expand(view(READY));
    const back = find('Back');
    expect(classes(back)).toEqual(expect.arrayContaining(['btn--ghost', 'btn--block']));
    expect(cardOf(back)).toBeUndefined();
    expect(all.indexOf(back)).toBeGreaterThan(all.indexOf(cards.at(-1)!));
  });

  // plan step 3: error as p.inline-alert[role=alert] + Try again btn--block in a stats-card; Back
  // outside it
  it('shows an error as an inline alert in a card, with Back outside', () => {
    const { all, find, cardOf } = expand(
      view({ status: 'error', message: 'Could not load your stats.' }),
    );
    const alert = all.find((el) => classes(el).includes('inline-alert'))!;
    expect(alert?.type).toBe('p');
    expect(alert.props.role).toBe('alert');
    expect(text(alert)).toBe('Could not load your stats.');
    const retry = find('Try again');
    expect(cardOf(alert)).toBeDefined();
    expect(cardOf(retry)).toBe(cardOf(alert));
    expect(classes(retry)).toContain('btn--block');
    expect(cardOf(find('Back'))).toBeUndefined();
  });

  // request.md:133 "long centred column"; request.md:135-136; plan step 3: .stats joins the
  // stretch rule with .backup and .settings
  it('stretches .stats across the screen like Settings and Backup', () => {
    expect(values(APP, '.stats', 'align-items')).toEqual(values(APP, '.settings', 'align-items'));
    expect(values(APP, '.stats', 'align-items').at(-1)).toBe('stretch');
  });

  // plan step 3: tiles in a card share its width (grid, equal minmax(0, 1fr) columns)
  it('lays the tiles of a card out as equal columns', () => {
    expect(values(APP, '.stat-tiles', 'display').at(-1)).toBe('grid');
    expect(values(APP, '.stat-tiles', 'grid-auto-flow').at(-1)).toBe('column');
    expect(values(APP, '.stat-tiles', 'grid-auto-columns').at(-1)).toMatch(/minmax\(0,\s*1fr\)/);
  });
});
