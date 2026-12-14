import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

// Acceptance for M2 PR 13 step 1 (plan.md:30-39): the brain's colours become pip* tokens.
type Theme = keyof typeof palette;
const THEMES: Theme[] = ['light', 'dark'];
// WCAG 2.2 SC 1.4.11 (graphics 3:1) and SC 1.4.3 (text-level ink 4.5:1), per plan.md:39.
const GRAPHIC_MINIMUM = 3;
const INK_MINIMUM = 4.5;

// Read through a plain record so the test compiles before the pip* keys exist.
const colour = (theme: Theme, key: string): string => {
  const value = (palette[theme] as Record<string, string>)[key];
  if (value === undefined) throw new Error(`palette.${theme} has no "${key}"`);
  return value.toLowerCase();
};

// plan.md:31-32 exact values; request.md:130 the mascot's own colours move into pip* tokens.
const PIP = {
  pipBody: '#ff9db2',
  pipEdge: '#d45a77',
  pipInk: '#3a1d2b',
  pipCheek: '#ff7a90',
  pipShine: '#ffffff',
};

describe("Pip's brain colours", () => {
  // plan.md:31-32 "same in both themes".
  it.each(THEMES)('%s: the pip* keys are the planned values', (theme) => {
    expect(Object.fromEntries(Object.keys(PIP).map((k) => [k, colour(theme, k)]))).toEqual(PIP);
  });

  // plan.md:32-35, 38: the outline separates the pale body from every surface Pip sits on.
  it.each(
    THEMES.flatMap((t) =>
      ['background', 'surface', 'successSoft', 'dangerSoft'].map((bg) => [t, bg] as const),
    ),
  )('%s: pipEdge on %s is at least 3:1', (theme, bg) => {
    expect(contrast(colour(theme, 'pipEdge'), colour(theme, bg))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  // plan.md:39 "ink ≥4.5:1 on body".
  it.each(THEMES)('%s: pipInk on pipBody is at least 4.5:1', (theme) => {
    expect(contrast(colour(theme, 'pipInk'), colour(theme, 'pipBody'))).toBeGreaterThanOrEqual(
      INK_MINIMUM,
    );
  });
});
