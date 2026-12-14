import { describe, expect, it } from 'vitest';
import { fontStack, palette, typeScale } from './tokens';
import { tokensToCss } from './tokensToCss';

type Theme = keyof typeof palette;
type ColorKey = keyof (typeof palette)['light'];
const THEMES: Theme[] = ['light', 'dark'];
const HEX6 = /^#[0-9a-f]{6}$/i;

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

describe('WCAG contrast formula (self-check)', () => {
  // WCAG 2.2 definition of contrast ratio: black on white is 21:1.
  it('gives 21 for black on white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});

describe('palette', () => {
  // request.md:68 "one set of colour ... settings for light and dark mode".
  it('defines the same colour names for light and dark', () => {
    expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
  });

  // The WCAG contrast formula is defined on sRGB values; request.md:68 one set both themes read.
  it.each(THEMES)('%s: every colour is a 6-digit hex', (theme) => {
    for (const value of Object.values(palette[theme])) expect(value).toMatch(HEX6);
  });

  // request.md:68 a light page and a dark one in dark mode; request.md:23 "dark mode":
  // a dark theme has text lighter than its background, a light theme the reverse.
  it('is light-on-dark in dark mode and dark-on-light in light mode', () => {
    expect(luminance(palette.light.background)).toBeGreaterThan(luminance(palette.light.text));
    expect(luminance(palette.dark.background)).toBeLessThan(luminance(palette.dark.text));
  });

  // request.md:23 "a considered colour scheme ... and dark mode"; WCAG 2.2 SC 1.4.3 Contrast
  // (Minimum): normal text needs at least 4.5:1.
  const textPairs: [ColorKey, ColorKey][] = [
    ['text', 'background'],
    ['text', 'surface'],
    ['textMuted', 'background'],
    ['textMuted', 'surface'],
  ];
  // White on primary and secondary is checked as large text in palette-v2.test.ts.
  it.each(THEMES.flatMap((t) => textPairs.map(([fg, bg]) => [t, fg, bg] as const)))(
    '%s: %s on %s is at least 4.5:1',
    (theme, fg, bg) => {
      expect(contrast(palette[theme][fg], palette[theme][bg])).toBeGreaterThanOrEqual(4.5);
    },
  );

  // request.md:67 "a reusable progress ring"; WCAG 2.2 SC 1.4.11 Non-text Contrast: graphics
  // needed to understand content need at least 3:1 against adjacent colours.
  it.each(
    THEMES.flatMap((t) => (['background', 'surface'] as const).map((bg) => [t, bg] as const)),
  )('%s: the progress arc on %s is at least 3:1', (theme, bg) => {
    expect(contrast(palette[theme].progress, palette[theme][bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('type', () => {
  // request.md:66 "a rounded type scale": a scale grows step by step.
  it('has a type scale that strictly increases from smallest to largest', () => {
    const sizes = Object.values(typeScale).map((size) => parseFloat(String(size)));
    expect(sizes.length).toBeGreaterThan(1);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
  });

  // request.md:66 "rounded"; CSS Fonts Level 4: `ui-rounded` is the platform's rounded UI face.
  it('puts the rounded system face first in the font stack', () => {
    expect(fontStack.trim()).toMatch(/^ui-rounded\b/);
  });
});

describe('tokensToCss', () => {
  const css = tokensToCss();
  const darkAt = css.indexOf('prefers-color-scheme: dark');
  const colorDecls = (block: string): Map<string, string> =>
    new Map(
      [...block.matchAll(/(--color-[\w-]+)\s*:\s*([^;}]+)/g)].map(([, n, v]) => [n, v.trim()]),
    );
  const light = colorDecls(css.slice(0, Math.max(darkAt, 0)));
  const dark = colorDecls(darkAt < 0 ? '' : css.slice(darkAt));
  const sorted = (values: Iterable<string>) => [...values].map((v) => v.toLowerCase()).sort();

  // request.md:23 "dark mode": the dark palette follows the system setting.
  it('has a prefers-color-scheme: dark block', () => {
    expect(darkAt).toBeGreaterThan(0);
  });

  // request.md:68 one set of colour settings "for light and dark mode" that everything reads.
  it('emits every light palette colour as a --color- variable before the dark block', () => {
    expect(sorted(light.values())).toEqual(sorted(Object.values(palette.light)));
  });

  // request.md:68 "for light and dark mode".
  it('re-declares every colour variable with the dark palette in the dark block', () => {
    expect([...dark.keys()].sort()).toEqual([...light.keys()].sort());
    expect(sorted(dark.values())).toEqual(sorted(Object.values(palette.dark)));
  });

  // request.md:66 "a rounded type scale": the CSS carries the rounded font stack.
  it('emits the rounded font stack', () => {
    expect(css).toContain('ui-rounded');
  });
});

describe('progress ring track, borders and feedback colours', () => {
  // WCAG 2.2 SC 1.4.11: the arc must also stand out 3:1 against the track it is drawn over.
  it.each(THEMES)('%s: the progress arc on the track is at least 3:1', (theme) => {
    expect(contrast(palette[theme].progress, palette[theme].track)).toBeGreaterThanOrEqual(3);
  });

  const onPageAndCard = (minimum: number, colors: ColorKey[]) =>
    THEMES.flatMap((t) =>
      colors.flatMap((c) =>
        (['background', 'surface'] as const).map((bg) => [t, c, bg, minimum] as const),
      ),
    );

  // WCAG 2.2 SC 1.4.11: a ghost button's edge is what shows it is a button (3:1).
  // SC 1.4.3: success and danger will label right and wrong answers as text (4.5:1).
  it.each([...onPageAndCard(3, ['border']), ...onPageAndCard(4.5, ['success', 'danger'])])(
    '%s: %s on %s is at least %s:1',
    (theme, color, bg, minimum) => {
      expect(contrast(palette[theme][color], palette[theme][bg])).toBeGreaterThanOrEqual(minimum);
    },
  );
});
