import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

// Acceptance, plan Step 2 "Tokens". request.md:163-165 the design's teal tint, edge, ink and line,
// light and dark (dark has its own tones, request.md:78-79); request.md:78 "All text passes WCAG AA
// in light and dark". Token names from plan Step 2 (hero → growthTint, heroLine → growthEdge,
// heroInk → growthInk, lineInk → growthLine).
type Theme = 'light' | 'dark';
const THEMES: Theme[] = ['light', 'dark'];
const TEXT_MIN = 4.5; // WCAG 1.4.3 normal text
const GRAPHIC_MIN = 3; // WCAG 1.4.11 non-text (the growth line)
const colour = (theme: Theme, key: string) =>
  (palette[theme] as Record<string, string>)[key]?.toLowerCase();

describe('growth tokens (plan Step 2)', () => {
  it.each([
    ['light', 'growthTint', '#e8f6f4'],
    ['light', 'growthEdge', '#cdeae6'],
    ['light', 'growthInk', '#0a6e65'],
    ['light', 'growthLine', '#0e9488'],
    ['dark', 'growthTint', '#13292b'],
    ['dark', 'growthEdge', '#1d4442'],
    ['dark', 'growthInk', '#5fd4c8'],
    ['dark', 'growthLine', '#4fd1c5'],
  ] as const)('%s %s is the design tone %s', (theme, key, value) => {
    expect(colour(theme, key)).toBe(value);
  });

  // The kicker and count (growthInk), labels (text, textMuted) all sit on the tint.
  it.each(
    THEMES.flatMap((t) =>
      (['growthInk', 'text', 'textMuted'] as const).map((k) => [t, k] as const),
    ),
  )('%s: %s on growthTint is at least 4.5:1', (t, key) =>
    expect(contrast(colour(t, key), colour(t, 'growthTint'))).toBeGreaterThanOrEqual(TEXT_MIN),
  );

  it.each(THEMES)('%s: growthLine on growthTint is at least 3:1', (t) => {
    expect(contrast(colour(t, 'growthLine'), colour(t, 'growthTint'))).toBeGreaterThanOrEqual(
      GRAPHIC_MIN,
    );
  });
});
