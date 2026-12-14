import { describe, expect, it } from 'vitest';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

type Theme = keyof typeof palette;
const THEMES: Theme[] = ['light', 'dark'];
const PAGES = ['background', 'surface'] as const;
// WCAG 2.2 SC 1.4.3: normal text 4.5:1, large text (>= 18.66px bold) 3:1; SC 1.4.11 non-text 3:1.
const TEXT_MINIMUM = 4.5;
const LARGE_TEXT_MINIMUM = 3;
const GRAPHIC_MINIMUM = 3;
const LARGE_BOLD_PX = 18.66;
const BOLD_WEIGHT = 700;

// Read through a plain record so the test compiles before the new keys exist (as pip-colours.test).
const colour = (theme: Theme, key: string): string => {
  const value = (palette[theme] as Record<string, string>)[key];
  if (value === undefined) throw new Error(`palette.${theme} has no "${key}"`);
  return value.toLowerCase();
};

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

// Vitest stubs .css imports to '', so base.css is read from disk (pattern from base-css.test.ts).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const baseCss = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const btnBody = [...baseCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, sel]) => sel.split(',').some((s) => s.trim() === '.btn'))
  .map(([, , body]) => body)
  .join(';');
const tokenCss = tokensToCss();
const toPx = (length: string): number => {
  const name = /^var\(\s*(--[\w-]+)\s*\)$/.exec(length.trim())?.[1];
  const value = name
    ? (new RegExp(`${name}\\s*:\\s*([^;}]+)`).exec(tokenCss)?.[1].trim() ?? '')
    : length.trim();
  const n = parseFloat(value);
  if (/rem$/.test(value)) return n * 16;
  return /px$/.test(value) ? n : Number.NaN;
};

describe('palette v2: the approved look', () => {
  // request.md:95 "on white or deep navy-charcoal"; plan step 1 values.
  it.each([
    ['light', 'background', '#ffffff'],
    ['light', 'surface', '#ffffff'],
    ['dark', 'background', '#131722'],
    ['dark', 'surface', '#1d2331'],
  ] as const)('%s %s is %s', (theme, key, value) => {
    expect(colour(theme, key)).toBe(value);
  });

  // request.md:95 "multi-colour palette coral/.../teal/gold"; plan step 1: coral actions, teal
  // secondary, gold accent, white labels on both, the same in both themes.
  it.each(
    THEMES.flatMap((t) =>
      (
        [
          ['primary', '#f0563f'],
          ['secondary', '#0e9488'],
          ['accent', '#ffc233'],
          ['onPrimary', '#ffffff'],
          ['onSecondary', '#ffffff'],
        ] as const
      ).map(([key, value]) => [t, key, value] as const),
    ),
  )('%s %s is %s', (theme, key, value) => {
    expect(colour(theme, key)).toBe(value);
  });

  // plan step 1: "pipInk stays #1b2440 as its own literal ... not tied to the text colour".
  it.each(THEMES)("%s: Pip's ink stays #1b2440", (theme) => {
    expect(colour(theme, 'pipInk')).toBe('#1b2440');
  });

  // plan step 1: light text becomes #1f2430, so the ink is no longer the shared NAVY.
  it("light: Pip's ink is no longer the text colour", () => {
    expect(colour('light', 'pipInk')).not.toBe(colour('light', 'text'));
  });
});

describe('palette v2: designed dark mode', () => {
  // request.md:81 "Dark mode is designed, not inverted"; plan step 1: the dark shadow is no
  // lighter than the page, so a pale glow can't return through the palette.
  it('dark: the shadow is no lighter than the background', () => {
    expect(luminance(colour('dark', 'shadow'))).toBeLessThanOrEqual(
      luminance(colour('dark', 'background')),
    );
  });

  // request.md:81; plan step 2: "the divider edge plus the lighter surface carry the elevation".
  it('dark: the card surface is lighter than the background', () => {
    expect(luminance(colour('dark', 'surface'))).toBeGreaterThan(
      luminance(colour('dark', 'background')),
    );
  });

  // plan step 1: divider and shadow are new tokens in both themes (divider has no contrast minimum).
  it.each(THEMES.flatMap((t) => ['divider', 'shadow'].map((k) => [t, k] as const)))(
    '%s defines %s as a 6-digit hex',
    (theme, key) => {
      expect(colour(theme, key)).toMatch(/^#[0-9a-f]{6}$/);
    },
  );
});

describe('palette v2: contrast (request.md:82 "Keep ... accessibility (... contrast)")', () => {
  // WCAG 2.2 SC 1.4.3 (4.5:1); plan step 1 "contrast computed, all pass"; the soft-tint pairs and
  // background-on-text (the inverted update bar, plan step 2) are new in this PR.
  const textPairs: [string, string][] = [
    ['text', 'background'],
    ['text', 'surface'],
    ['textMuted', 'background'],
    ['textMuted', 'surface'],
    ['success', 'background'],
    ['success', 'surface'],
    ['danger', 'background'],
    ['danger', 'surface'],
    ['success', 'successSoft'],
    ['danger', 'dangerSoft'],
    ['background', 'text'],
  ];
  it.each(THEMES.flatMap((t) => textPairs.map(([fg, bg]) => [t, fg, bg] as const)))(
    '%s: %s on %s is at least 4.5:1',
    (theme, fg, bg) => {
      expect(contrast(colour(theme, fg), colour(theme, bg))).toBeGreaterThanOrEqual(TEXT_MINIMUM);
    },
  );

  // WCAG 2.2 SC 1.4.11 (3:1): ghost-button edges, the progress arc on the page and on its track.
  const graphicPairs: [string, string][] = [
    ...PAGES.map((bg): [string, string] => ['border', bg]),
    ...PAGES.map((bg): [string, string] => ['progress', bg]),
    ['progress', 'track'],
  ];
  it.each(THEMES.flatMap((t) => graphicPairs.map(([fg, bg]) => [t, fg, bg] as const)))(
    '%s: %s on %s is at least 3:1',
    (theme, fg, bg) => {
      expect(contrast(colour(theme, fg), colour(theme, bg))).toBeGreaterThanOrEqual(
        GRAPHIC_MINIMUM,
      );
    },
  );

  // plan step 1: white on coral (3.44) and teal (3.74) pass only as WCAG large text, so a label pair
  // under 4.5:1 is allowed only while .btn sets a >= 18.66px bold label that the `font:` shorthand
  // can't reset (font-size declared after it).
  it.each(
    THEMES.flatMap((t) =>
      (
        [
          ['onPrimary', 'primary'],
          ['onSecondary', 'secondary'],
        ] as const
      ).map(([fg, bg]) => [t, fg, bg] as const),
    ),
  )(
    '%s: %s on %s is at least 3:1, and under 4.5:1 only with the large .btn label',
    (theme, fg, bg) => {
      const ratio = contrast(colour(theme, fg), colour(theme, bg));
      expect(ratio).toBeGreaterThanOrEqual(LARGE_TEXT_MINIMUM);
      if (ratio >= TEXT_MINIMUM) return;
      const fontDecls = [
        ...btnBody.matchAll(/(?:^|;|\s)(font|font-size|font-weight)\s*:\s*([^;]+)/g),
      ];
      const lastSize = fontDecls.filter(([, p]) => p !== 'font-weight').at(-1);
      expect(lastSize?.[1]).toBe('font-size');
      expect(lastSize?.[2].trim()).toBe('var(--text-lg)');
      expect(toPx(lastSize?.[2] ?? '')).toBeGreaterThanOrEqual(LARGE_BOLD_PX);
      const weight =
        fontDecls
          .filter(([, p]) => p === 'font-weight')
          .at(-1)?.[2]
          .trim() ?? '';
      expect(Number(weight)).toBeGreaterThanOrEqual(BOLD_WEIGHT);
    },
  );
});
