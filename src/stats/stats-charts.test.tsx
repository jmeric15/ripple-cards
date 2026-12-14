import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { parse, values } from '../design/testReading';
import { palette } from '../design/tokens';
import { byClass } from '../today/testVnodes';
import { HEATMAP_WEEKS } from './stats';
import { StatsView } from './StatsScreen';

// Acceptance, plan step 4. request.md:132 "a larger forecast and heatmap"; request.md:133 "The
// heatmap squares are 14px … the forecast bars are thin." Selectors, --weeks and the surface
// check: plan step 4.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const last = (selector: string, property: string) => values(APP, selector, property).at(-1) ?? '';
const view = (): ComponentChildren =>
  StatsView({
    ...{ state: { status: 'ready', days: [], log: [], todayKey: '2026-03-10' } },
    ...{ cards: [], streak: 0, now: Date.UTC(2026, 2, 10, 3), onBack: () => {}, onRetry: () => {} },
  });
const styleVar = (style: unknown, name: string) =>
  typeof style === 'string'
    ? new RegExp(`${name}:\\s*([^;]+)`).exec(style)?.[1].trim()
    : String((style as Record<string, unknown> | undefined)?.[name]);

describe('Heatmap fills the card', () => {
  // plan step 4: --weeks set inline from HEATMAP_WEEKS (one source of truth) and read by the CSS
  it('sets --weeks on the heatmap from HEATMAP_WEEKS', () => {
    const [heatmap] = byClass(view(), 'heatmap');
    expect(styleVar(heatmap.props.style, '--weeks')).toBe(String(HEATMAP_WEEKS));
    expect(last('.heatmap', 'grid-template-columns')).toMatch(
      /^repeat\(\s*var\(--weeks\)\s*,\s*minmax\(0,\s*1fr\)\s*\)$/,
    );
  });

  // request.md:133 "squares are 14px": cells sized by the column, square, rows not fixed lengths
  it('sizes heatmap cells by their column and keeps them square', () => {
    expect(last('.heatmap .heat', 'width')).toBe('auto');
    expect(last('.heatmap .heat', 'height')).toBe('auto');
    expect(last('.heatmap .heat', 'aspect-ratio')).toBe('1');
    expect(last('.heatmap', 'grid-template-rows')).not.toMatch(/\d(rem|px|em)\b/);
    expect(values(APP, '.heatmap', 'grid-auto-columns')).toEqual([]);
  });
});

describe('Forecast spans the card', () => {
  // request.md:132 "larger forecast"; plan step 4: 7 equal columns across the card, not 2.5rem
  it('spreads the seven days in equal columns', () => {
    expect(last('.forecast', 'grid-template-columns')).toMatch(/^repeat\(\s*7\s*,\s*1fr\s*\)$/);
  });

  // request.md:133 "the forecast bars are thin"; plan step 4: bar width a share of its column and
  // its full height above the old 4.5rem
  it('draws wider, taller bars', () => {
    expect(last('.forecast__bar', 'width')).toMatch(/%$/);
    const height = /calc\(var\(--share\)\s*\*\s*([\d.]+)rem\)/.exec(
      last('.forecast__bar', 'height'),
    );
    expect(Number(height?.[1])).toBeGreaterThan(4.5);
  });
});

describe('Heat colours on a card', () => {
  // plan step 4 (heatTokens gains the surface); thresholds from heatTokens.test.ts (heat0 1.5,
  // heat1 2, heat3 3). A guard: the cells now sit on --color-surface, not the page.
  it.each(
    (['light', 'dark'] as const).flatMap((theme) =>
      (
        [
          ['heat0', 1.5],
          ['heat1', 2],
          ['heat3', 3],
        ] as const
      ).map(([k, min]) => [theme, k, min] as const),
    ),
  )('%s: %s on the surface is at least %s:1', (theme, key, min) => {
    const colours: Record<string, string> = palette[theme];
    expect(contrast(colours[key], colours.surface)).toBeGreaterThanOrEqual(min);
  });
});
