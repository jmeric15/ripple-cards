import { describe, expect, it } from 'vitest';
import { palette } from './tokens';

type Theme = keyof typeof palette;
const THEMES: Theme[] = ['light', 'dark'];
const PAGES = ['background', 'surface'] as const;
// WCAG 2.2 SC 1.4.11 Non-text Contrast: graphics needed to understand content need 3:1.
const GRAPHIC_MINIMUM = 3;

// Read through a plain record so the test compiles before the Pip keys exist.
const colour = (theme: Theme, key: string): string => {
  const value = (palette[theme] as Record<string, string>)[key];
  if (value === undefined) throw new Error(`palette.${theme} has no "${key}"`);
  return value;
};

// WCAG 2.2 "relative luminance" and "contrast ratio" definitions (sRGB).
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
const onPages = THEMES.flatMap((t) => PAGES.map((bg) => [t, bg] as const));

describe("Pip's colours", () => {
  // request.md:67 "Pip, an original otter mascot"; request.md:23 "dark mode"; plan step 1:
  // fur, belly and ink are the same in both themes so Pip keeps his look.
  it.each(['pipFur', 'pipBelly', 'pipInk'])('%s is the same in light and dark', (key) => {
    expect(colour('dark', key).toLowerCase()).toBe(colour('light', key).toLowerCase());
  });

  // request.md:67 Pip drawn in SVG; request.md:23 "dark mode"; WCAG 2.2 SC 1.4.11 (3:1).
  it.each(onPages)("%s: Pip's fur on %s is at least 3:1", (theme, bg) => {
    expect(contrast(colour(theme, 'pipFur'), colour(theme, bg))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  // request.md:67; WCAG 2.2 SC 1.4.11: the belly patch is a shape drawn on the fur.
  it.each(THEMES)('%s: the belly against the fur is at least 3:1', (theme) => {
    expect(contrast(colour(theme, 'pipBelly'), colour(theme, 'pipFur'))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  // request.md:67; WCAG 2.2 SC 1.4.11: eyes, nose and whiskers sit on fur or belly (plan step 1).
  it.each(THEMES.flatMap((t) => (['pipFur', 'pipBelly'] as const).map((bg) => [t, bg] as const)))(
    '%s: the ink (eyes, nose, whiskers) on %s is at least 3:1',
    (theme, bg) => {
      expect(contrast(colour(theme, 'pipInk'), colour(theme, bg))).toBeGreaterThanOrEqual(
        GRAPHIC_MINIMUM,
      );
    },
  );

  // request.md:67 "cheering" pose (plan step 1: its sparkles sit on the page, off Pip's body);
  // request.md:23 "dark mode"; WCAG 2.2 SC 1.4.11 (3:1).
  it.each(onPages)('%s: the sparkle colour on %s is at least 3:1', (theme, bg) => {
    expect(contrast(colour(theme, 'sparkle'), colour(theme, bg))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });
});
