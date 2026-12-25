import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// Acceptance, plan.md Step 2 (level colours). request.md:68 "5 level colour tokens (light/dark,
// contrast-tested)"; request.md:74–75 mockup: Meet grey, Recognise #2f80ed, Build #8b5cf6,
// Recall #0e9488, Master #ffc233. plan.md Design: Meet = `border` (M14: levelMeet); light Master
// takes #b07d00 (#ffc233 is 1.6:1 on white). request.md:7–8 designed dark mode.
const THEMES = ['light', 'dark'] as const;
const LEVEL_TOKENS = ['levelRecognise', 'levelBuild', 'levelRecall', 'levelMaster'] as const;
const NON_TEXT_MIN = 3; // WCAG 1.4.11 non-text contrast

const token = (theme: (typeof THEMES)[number], name: string): string | undefined =>
  (palette[theme] as Record<string, string>)[name];

// M14 14.3b-1: Meet takes levelMeet (no longer the border grey) and Sort joins.
const cases = THEMES.flatMap((theme) =>
  [...LEVEL_TOKENS, 'levelMeet', 'levelSort'].flatMap((name) =>
    (['background', 'surface'] as const).map((on) => [theme, name, on] as const),
  ),
);

describe('level colour tokens (plan.md Step 2)', () => {
  it.each(THEMES.flatMap((t) => LEVEL_TOKENS.map((n) => [t, n] as const)))(
    '%s palette has %s',
    (theme, name) => {
      expect(token(theme, name)).toMatch(/^#[0-9a-f]{6}$/i);
    },
  );

  it.each(cases)('%s %s is at least 3:1 on the %s', (theme, name, on) => {
    const colour = token(theme, name);
    expect(colour, `${theme}.${name} missing`).toBeDefined();
    expect(contrast(colour as string, palette[theme][on])).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });
});

describe('planned level hexes (request.md:74–75, plan.md Design)', () => {
  const WANT = {
    light: {
      levelRecognise: '#2f80ed',
      levelBuild: '#8b5cf6',
      levelRecall: '#0e9488',
      levelMaster: '#b07d00',
    },
    dark: {
      levelRecognise: '#2f80ed',
      levelBuild: '#8b5cf6',
      levelRecall: '#0e9488',
      levelMaster: '#ffc233',
    },
  };
  it.each(THEMES.flatMap((t) => LEVEL_TOKENS.map((n) => [t, n] as const)))(
    '%s %s is the planned hex',
    (theme, name) => {
      expect(token(theme, name)?.toLowerCase()).toBe(WANT[theme][name]);
    },
  );

  // plan.md Design: light `sparkle` keeps #b07d00 (now read from the same constant)
  it('keeps light sparkle at #b07d00', () => {
    expect(palette.light.sparkle.toLowerCase()).toBe('#b07d00');
  });
});

describe('level CSS variables (plan.md Design "--color-level-* through tokensToCss")', () => {
  const css = tokensToCss();
  const [light, dark] = css.split('@media (prefers-color-scheme: dark)');

  it.each([
    ['--color-level-recognise', '#2f80ed', '#2f80ed'],
    ['--color-level-build', '#8b5cf6', '#8b5cf6'],
    ['--color-level-recall', '#0e9488', '#0e9488'],
    ['--color-level-master', '#b07d00', '#ffc233'],
  ])('%s is %s in light and %s in dark', (name, inLight, inDark) => {
    expect(light.toLowerCase()).toContain(`${name}: ${inLight};`);
    expect(dark.toLowerCase()).toContain(`${name}: ${inDark};`);
  });
});
