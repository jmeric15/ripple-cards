import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// Acceptance, plan.md Step 1 (tile colours) + plan review r1 C4. request.md: "Settled for 6.6b:
// ... a token for the import colour with contrast guards"; plan.md:10 "all ≥ 3:1 (non-text)".

const THEMES = ['light', 'dark'] as const;
const TILES = ['tileAdd', 'tileWords', 'tileStats', 'tileBackup', 'tileImport', 'tileSettings'];
const NON_TEXT_MIN = 3; // WCAG 1.4.11, plan.md:10
const token = (theme: (typeof THEMES)[number], name: string): string => {
  const value = (palette[theme] as Record<string, string>)[name];
  if (value === undefined) throw new Error(`palette.${theme} has no "${name}"`);
  return value.toLowerCase();
};
const cases = THEMES.flatMap((theme) => TILES.map((name) => [theme, name] as const));

describe('tile colour tokens (plan.md Step 1)', () => {
  // plan.md:61 "tokens gain `onTile: WHITE` (both themes)".
  it.each(THEMES)('%s onTile is white', (theme) => {
    expect(token(theme, 'onTile')).toBe('#ffffff');
  });

  // plan.md:18-19: tileAdd CORAL (= primary), tileWords gameChoice, tileStats gameTyping,
  // tileBackup TEAL (= secondary), tileImport #d97a00, tileSettings #5f6678 (SLATE, C4).
  it.each(THEMES)('%s tile tokens take the plan values', (theme) => {
    expect(token(theme, 'tileAdd')).toBe(token(theme, 'primary'));
    expect(token(theme, 'tileWords')).toBe(token(theme, 'gameChoice'));
    expect(token(theme, 'tileStats')).toBe(token(theme, 'gameTyping'));
    expect(token(theme, 'tileBackup')).toBe(token(theme, 'secondary'));
    expect(token(theme, 'tileImport')).toBe('#d97a00');
    expect(token(theme, 'tileSettings')).toBe('#5f6678');
  });

  // plan.md:21 + C4 "Contrast test pairs `onTile` with each tile token (≥3:1)".
  it.each(cases)('%s %s: the white icon is at least 3:1', (theme, name) => {
    expect(contrast(token(theme, 'onTile'), token(theme, name))).toBeGreaterThanOrEqual(
      NON_TEXT_MIN,
    );
  });

  // plan.md:19-20 "CSS vars come out as `--color-tile-add` …"; C4 `var(--color-on-tile)`.
  it('tokensToCss emits the tile and on-tile custom properties', () => {
    const css = tokensToCss();
    for (const v of ['add', 'words', 'stats', 'backup', 'import', 'settings'])
      expect(css).toContain(`--color-tile-${v}:`);
    expect(css).toContain('--color-on-tile:');
  });
});
