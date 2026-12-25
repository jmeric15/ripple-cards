import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { deck, elements, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 3 (hero and secondary grid). plan.md Design: "Pip and the progress ring
// side by side in a row"; "Stats, Backup, Import cards, Settings become a 2×2 grid of equal tiles
// (same button component, icon above label)"; R1-4 "an odd last tile spans both columns"; R1-5
// div.today-nav. Checks: "Focus order (tab) Start buttons then tiles".

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const nav = (markup: string) => {
  const found = elements(markup, 'today-nav');
  expect(found, 'one .today-nav').toHaveLength(1);
  expect(found[0]).toMatch(/^<nav\b/); // M7 T1.3: a nav labelled "More"
  return found[0];
};
const tiles = (markup: string) =>
  [...nav(markup).matchAll(/<button\b[^>]*>.*?<\/button>/g)].map((m) => m[0]);

describe('hero (plan.md Step 3)', () => {
  // M7 T1.5b-1: an open day has no hero card; the count is on the Today's job card.
  it("an open day's count is on the Today's job card, not a hero", () => {
    const page = html(ready(deck(9)));
    expect(elements(page, 'today-hero')).toEqual([]);
    expect(elements(page, 'today-job')[0]).toContain('today-job__count');
  });
});

describe('secondary tiles (plan.md Step 3)', () => {
  it.each([
    [
      'a ready day',
      deck(9),
      // M7 T1.3: Word list, Add and Stats moved under Start (shortcuts.acceptance).
      ['Backup, never saved', 'Import cards', 'Settings'],
    ],
    ['no cards', [], ['Add a word', 'Restore a backup', 'Import cards', 'Settings']],
    [
      'all archived',
      deck(3, { archived: true }),
      ['Add a word', 'Word list', 'Restore a backup', 'Import cards', 'Settings'],
    ],
  ] as const)('%s: nav.today-nav holds the tiles in order', (_, cards, want) => {
    const found = tiles(html(ready([...cards])));
    // `shown` spaces out tags; VoiceOver joins Backup's hidden ", " to its label.
    expect(found.map((tile) => shown(tile).replace(' ,', ','))).toEqual(want);
    for (const tile of found) expect(tile).toMatch(/class="[^"]*\bbtn--tile\b/);
  });

  it('Start buttons come before the tiles (focus order)', () => {
    const page = html(ready(deck(9)));
    // M14 14.3b-3: each open round's row is a button.
    const lastStart = page.lastIndexOf('class="round-row__button');
    expect(lastStart).toBeGreaterThan(-1);
    expect(page.indexOf('class="today-nav')).toBeGreaterThan(lastStart);
  });
});

describe('tile grid CSS (plan.md Step 3)', () => {
  const rules = parse(stylesheets());
  // M7 T1.5b-1a review: .today centres its children, so a card that doesn't stretch shrinks to its
  // text (170 px on a complete day at 390 pt) instead of matching the band and Your words.
  it.each([
    '.today-band',
    '.since',
    '.today-job',
    '.today-so-far',
    '.week',
    '.today-tomorrow',
    '.deck-progress',
  ])('%s stretches to the full width', (sel) => {
    expect(new Map(decls(rules, (s) => s === sel)).get('align-self')).toBe('stretch');
  });

  // 6.6b: three to a row (flex-wrap), the short last row centred; home-tiles.acceptance pins it.
  it('.today-nav wraps its tiles', () => {
    const d = new Map(decls(rules, (s) => s === '.today-nav'));
    expect(d.get('display')).toBe('flex');
    expect(d.get('flex-wrap')).toBe('wrap');
  });

  // 6.6b: the label is ink on the surface now, so the 20px/800 white-on-colour rule no longer
  // applies; the --text-sm/700 label is pinned in home-tiles.acceptance.
  it('.btn--tile stacks icon above label', () => {
    expect(new Map(decls(rules, (s) => s === '.btn--tile')).get('flex-direction')).toBe('column');
  });
});

// M7 T1.3 review: .btn--shortcut:active has .btn:active's specificity, so it only wins placed later.
it('a pressed shortcut dips 2px: its rule comes after .btn:active', () => {
  const rules = parse(splitReducedMotion(stylesheets()).outside);
  const last = (selector: string) => rules.findLastIndex((r) => r.selectors.includes(selector));
  expect(last('.btn--shortcut:active')).toBeGreaterThan(last('.btn:active'));
});
