import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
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
  expect(found[0]).toMatch(/^<div\b/);
  return found[0];
};
const tiles = (markup: string) =>
  [...nav(markup).matchAll(/<button\b[^>]*>.*?<\/button>/g)].map((m) => m[0]);

describe('hero (plan.md Step 3)', () => {
  it('.today-hero holds Pip and the progress ring', () => {
    const hero = elements(html(ready(deck(9))), 'today-hero');
    expect(hero).toHaveLength(1);
    expect(hero[0]).toMatch(/aria-label="Pip\b/);
    expect(hero[0]).toContain('role="progressbar"');
  });
});

describe('secondary tiles (plan.md Step 3)', () => {
  it.each([
    [
      'a ready day',
      deck(9),
      ['Add a word', 'Word list', 'Stats', 'Backup', 'Import cards', 'Settings'],
    ],
    ['no cards', [], ['Add a word', 'Restore a backup', 'Import cards', 'Settings']],
    [
      'all archived',
      deck(3, { archived: true }),
      ['Add a word', 'Word list', 'Restore a backup', 'Import cards', 'Settings'],
    ],
  ] as const)('%s: div.today-nav holds the tiles in order', (_, cards, want) => {
    const found = tiles(html(ready([...cards])));
    expect(found.map(shown)).toEqual(want);
    for (const tile of found) expect(tile).toMatch(/class="[^"]*\bbtn--tile\b/);
  });

  it('Start buttons come before the tiles (focus order)', () => {
    const page = html(ready(deck(9)));
    const lastStart = page.lastIndexOf('aria-label="Start round');
    expect(lastStart).toBeGreaterThan(-1);
    expect(page.indexOf('class="today-nav')).toBeGreaterThan(lastStart);
  });
});

describe('tile grid CSS (plan.md Step 3)', () => {
  const rules = parse(stylesheets());
  it('.today-nav is a two-column grid', () => {
    const d = new Map(decls(rules, (s) => s === '.today-nav'));
    expect(d.get('display')).toBe('grid');
    expect(d.get('grid-template-columns')).toMatch(/^(1fr 1fr|repeat\(2,\s*[^)]*\))$/);
  });

  it('an odd last tile spans both columns', () => {
    const odd = (s: string) =>
      s.startsWith('.today-nav') &&
      /:last-child:nth-child\(odd\)|:nth-child\(odd\):last-child/.test(s);
    const span = decls(rules, odd).find(([p]) => p === 'grid-column');
    expect(span?.[1]).toMatch(/^(1\s*\/\s*-1|span 2|1\s*\/\s*span 2)$/);
  });

  it('.btn--tile stacks icon above label and keeps the 20px/800 label', () => {
    const d = decls(rules, (s) => s === '.btn--tile');
    expect(d.length).toBeGreaterThan(0);
    expect(new Map(d).get('flex-direction')).toBe('column');
    for (const [p, v] of d) {
      if (p === 'font-size') expect(v).toMatch(/^(20px|1\.25rem|var\(--text-[\w-]+\))$/);
      if (p === 'font-weight') expect(v).toBe('800');
    }
  });
});
