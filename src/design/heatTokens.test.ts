import { describe, expect, it } from 'vitest';
import { palette } from './tokens';

// WCAG 2.2 "relative luminance" and "contrast ratio" definitions (sRGB), as in tokens.test.ts.
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('heat colours', () => {
  // plan.md:74–78: heat0..heat3 per theme, on the page background only (plan.md:64–65);
  // "heat3 ≥ 3:1 on background (bars), heat1 ≥ 2:1, heat0 ≥ 1.5:1". heat3 is the forecast bar
  // colour, so it meets WCAG 2.2 SC 1.4.11 Non-text Contrast (3:1).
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
  )('%s: %s on the background is at least %s:1', (theme, key, min) => {
    const colours: Record<string, string> = palette[theme];
    expect(colours[key]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(colours[key], colours.background)).toBeGreaterThanOrEqual(min);
  });
});
