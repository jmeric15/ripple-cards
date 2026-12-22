import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import { palette } from '../design/tokens';
import { deck, elements, props, ready, shown, stylesheets } from './fixtures';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (the tiles) and Step 3 (docs), with plan review r1 C1-C4, N3, N4.
// request.md: "3×2 icon tiles ... white card tile, 40px coloured rounded icon square with a white
// icon, 14px/700 label"; "tile label --text-sm 700; the odd-last-tile rule replaced for 3 columns;
// labels kept as now".

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const tiles = (cards: ReturnType<typeof deck>) => {
  const nav = elements(renderToString(<TodayView {...props(ready(cards))} />), 'today-nav');
  expect(nav).toHaveLength(1);
  return [...nav[0].matchAll(/<button\b[^>]*>.*?<\/button>/g)].map((m) => m[0]);
};
// plan.md:8-9 tile sets; plan.md:27 "same order, labels" and "Restore a backup uses 'backup'".
const SETS = [
  [
    'active deck',
    deck(9),
    [
      'Add a word:add',
      'Word list:words',
      'Stats:stats',
      'Backup:backup',
      'Import cards:import',
      'Settings:settings',
    ],
  ],
  [
    'all archived',
    deck(3, { archived: true }),
    [
      'Add a word:add',
      'Word list:words',
      'Restore a backup:backup',
      'Import cards:import',
      'Settings:settings',
    ],
  ],
  [
    'empty',
    [],
    ['Add a word:add', 'Restore a backup:backup', 'Import cards:import', 'Settings:settings'],
  ],
] as const;
const squareColour = (tile: string) =>
  /^<span\b[^>]*--tile-colour:\s*var\(--color-tile-(\w+)\)/.exec(
    elements(tile, 'today-tile__icon')[0] ?? '',
  )?.[1];

describe('Today tiles (plan.md Step 2)', () => {
  it.each(SETS)('%s: labels in order, each square in its colour', (_, cards, want) => {
    const found = tiles([...cards]);
    expect(found.map((t) => `${shown(t)}:${squareColour(t)}`)).toEqual(want);
  });

  // plan.md:25 square aria-hidden; N4 "the square is aria-hidden and holds no text";
  // plan.md:39 btn--secondary/btn--ghost no longer on tiles.
  it.each(SETS)('%s: one aria-hidden, textless square per btn--tile', (_, cards) => {
    for (const tile of tiles([...cards])) {
      expect(tile).toMatch(/class="btn btn--tile"/);
      expect(tile).not.toMatch(/btn--secondary|btn--ghost/);
      const squares = elements(tile, 'today-tile__icon');
      expect(squares).toHaveLength(1);
      expect(squares[0]).toMatch(/^<span\b[^>]*aria-hidden="true"/);
      expect(shown(squares[0])).toBe('');
    }
  });

  // C2: every --color-tile-* named on a square is a palette key in both themes.
  it.each(SETS)('%s: each square colour has a token in both themes', (_, cards) => {
    for (const tile of tiles([...cards])) {
      const key = `tile${(squareColour(tile) ?? '?').replace(/^\w/, (c) => c.toUpperCase())}`;
      expect(Object.keys(palette.light)).toContain(key);
      expect(Object.keys(palette.dark)).toContain(key);
    }
  });
});

describe('tile CSS (plan.md Step 2)', () => {
  const rules = parse(stylesheets());
  const of = (selector: string) => new Map(decls(rules, (s) => s === selector));

  it('.btn--tile: ink on surface, --text-sm/700 label, border colour', () => {
    const d = of('.btn--tile');
    expect(d.get('font-size')).toBe('var(--text-sm)'); // request.md "--text-sm 700"
    expect(d.get('font-weight')).toBe('700');
    expect(d.get('color')).toBe('var(--color-text)'); // plan.md:29
    expect(d.get('background') ?? d.get('background-color')).toBe('var(--color-surface)');
    expect(d.get('border')).toMatch(/^1px\b.*var\(--color-border\)$/); // C3
    expect(d.get('--btn-edge')).toBe('var(--color-border)'); // C3
  });

  it('.today-tile__icon: 40px square, --text-lg, its own colour, white icon', () => {
    const d = of('.today-tile__icon');
    expect(d.get('width')).toBe('40px'); // plan.md:32 "40×40"
    expect(d.get('height')).toBe('40px');
    expect(d.get('font-size')).toBe('var(--text-lg)'); // C1
    expect(d.get('background')).toBe('var(--tile-colour)'); // C2
    expect(d.get('color')).toBe('var(--color-on-tile)'); // C4
  });

  it('.today-nav wraps three per row and centres a short last row', () => {
    const d = of('.today-nav'); // plan.md:34-36
    expect(d.get('display')).toBe('flex');
    expect(d.get('flex-wrap')).toBe('wrap');
    expect(d.get('justify-content')).toBe('center');
    const child = decls(rules, (s) => s.startsWith('.today-nav >'));
    expect(child.some(([p, v]) => /^flex(-basis)?$/.test(p) && /\/\s*3\)/.test(v))).toBe(true);
    expect(
      rules.some((r) => r.selectors.some((s) => s.includes(':last-child:nth-child(odd)'))),
    ).toBe(false);
  });
});

describe('docs (plan.md Step 3)', () => {
  it('README describes the six tiles', () => {
    const readme = doc('../../README.md').replace(/\s+/g, ' '); // plan.md:43-44
    expect(readme).toMatch(/six tiles in a 3×2 grid/);
    expect(readme).toMatch(
      /Add a word, Word list, Stats, Backup, Import cards, Settings, each with its own colour/,
    );
  });

  it('the Today checklist covers the tiles', () => {
    const today =
      /## Today\n([\s\S]*?)\n## /.exec(doc('../../docs/iphone-checklist.md'))?.[1] ?? '';
    const flat = today.replace(/\s+/g, ' '); // plan.md:45-46, N2
    expect(flat).toMatch(/3 columns/);
    expect(flat).toMatch(/icon square[^\]]*dark/);
    expect(flat).toMatch(/320 ?pt[^\]]*Restore a backup[^\]]*wrap/);
    expect(flat).toMatch(/4 or 5 tiles[^\]]*centred/);
    expect(flat).toMatch(/VoiceOver reads only the label/);
  });
});
