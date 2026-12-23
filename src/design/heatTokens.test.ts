import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

describe('heat colours', () => {
  // plan.md:74–78: heat0..heat3 per theme, on the page background (plan.md:64–65; M2 PR 16 put them on cards too: stats-charts.test checks the surface);
  // "heat3 ≥ 3:1 on background (bars), heat1 ≥ 2:1, heat0 ≥ 1.5:1". heat3 is the forecast bar
  // colour, so it meets WCAG 2.2 SC 1.4.11 Non-text Contrast (3:1).
  // M7 T1.2: the heatmap and forecast only ever sit on cards, so the minimums hold on the card
  // surface (light heat0 is 1.41:1 on the grey page, where it never appears).
  it.each(
    (['light', 'dark'] as const).flatMap((theme) =>
      (
        [
          ['heat0', 1.5],
          ['heat1', 2],
          ['heat3', 3],
        ] as const
      ).map(([key, min]) => [theme, key, min] as const),
    ),
  )('%s: %s on the card surface is at least %s:1', (theme, key, min) => {
    const colours: Record<string, string> = palette[theme];
    expect(colours[key]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(colours[key], colours.surface)).toBeGreaterThanOrEqual(min);
  });
});
