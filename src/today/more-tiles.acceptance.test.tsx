import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import { tokensToCss } from '../design/tokensToCss';
import { deck, elements, props, ready, stylesheets } from './fixtures';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2, Change 2/3/5, P1-C2, P1-C5. request.md:115-118 "the bottom grid keeps
// Backup, Import cards, Settings (and Restore a backup on an empty deck). Empty and all-archived
// Todays keep their current entries"; request.md:119 Backup sub-line; request.md:126-128 'nav
// aria-label="More" ... neutral tiles (2px line edge, card background, ink label, muted sub-line)'.

const DAY = 86_400_000;
const NOON = new Date(2026, 4, 20, 12).getTime(); // local noon, far from a DST change
beforeEach(() => vi.useFakeTimers({ now: NOON }));
afterEach(() => vi.useRealTimers());

/** Text as a screen reader joins it: tags dropped without adding spaces. */
const spoken = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
// lastBackupAt is new in this PR (Change 3); spread in so this compiles before it exists.
const tiles = (cards: ReturnType<typeof deck>, lastBackupAt?: number) => {
  const page = renderToString(<TodayView {...{ ...props(ready(cards)), lastBackupAt }} />);
  const nav = elements(page, 'today-nav');
  expect(nav, 'one .today-nav').toHaveLength(1);
  expect(nav[0]).toMatch(/^<nav\b[^>]*aria-label="More"/);
  return [...nav[0].matchAll(/<button\b[^>]*>.*?<\/button>/g)].map((m) => m[0]);
};

const SETS = [
  [
    'active, saved 2 days ago',
    deck(9),
    NOON - 2 * DAY,
    'Backup, saved 2 days ago|Import cards|Settings',
  ],
  ['active, never saved', deck(9), undefined, 'Backup, never saved|Import cards|Settings'],
  [
    'all archived',
    deck(3, { archived: true }),
    undefined,
    'Add a word|Word list|Restore a backup|Import cards|Settings',
  ],
  ['empty', [], undefined, 'Add a word|Restore a backup|Import cards|Settings'],
] as const;

describe('More tiles (plan.md Step 2)', () => {
  it.each(SETS)(
    '%s: exactly these neutral tiles, no icon or colour square',
    (_, cards, at, want) => {
      const found = tiles([...cards], at);
      expect(found.map(spoken)).toEqual(want.split('|'));
      for (const tile of found) {
        expect(tile).toMatch(/class="btn btn--tile"/);
        expect(tile).not.toMatch(/today-tile__icon|--tile-colour|<svg/);
      }
    },
  );

  it('Backup\'s visible sub-line follows a visually hidden ", " (P1-C5)', () => {
    const backup = tiles(deck(9), NOON - 2 * DAY)[0];
    const sub = elements(backup, 'today-tile__sub');
    expect(sub.map(spoken)).toEqual(['saved 2 days ago']);
    expect(sub[0]).not.toMatch(/aria-hidden|visually-hidden/);
    expect(backup).toMatch(
      /<span class="visually-hidden">, <\/span>\s*<span\b[^>]*today-tile__sub/,
    );
  });
});

describe('tile styles (Change 2, 5; P1-C2)', () => {
  const of = (sel: string) => new Map(decls(parse(stylesheets()), (s) => s === sel));

  it('no --color-tile-* in the stylesheets or the emitted tokens', () => {
    expect(stylesheets() + tokensToCss()).not.toMatch(/--color-tile-/);
  });

  it('[guard] --color-on-tile is still emitted in both themes (level tiles read it)', () => {
    expect(tokensToCss().match(/--color-on-tile:/g)).toHaveLength(2);
  });

  it('a tile: surface fill, ink label, 2px var(--color-border) edge; muted sub-line', () => {
    const d = of('.btn--tile');
    expect(d.get('background') ?? d.get('background-color')).toBe('var(--color-surface)');
    expect(d.get('color')).toBe('var(--color-text)');
    expect(d.get('border')).toMatch(/^2px\b.*var\(--color-border\)$/);
    expect(of('.today-tile__sub').get('color')).toBe('var(--color-text-muted)');
  });
});
