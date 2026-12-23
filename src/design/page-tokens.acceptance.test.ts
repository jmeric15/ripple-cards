import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

// Acceptance, plan step 1 "Page and border tokens". request.md:123 "Q-D: ... page background
// #f6f7fb — in 1.2"; request.md:78 "All text passes WCAG AA in light and dark; dark has its own
// tones"; plan "Border token": light `border` #878d9f (3.09:1 on #f6f7fb), dark unchanged.

type Theme = keyof typeof palette;
const THEMES: Theme[] = ['light', 'dark'];
// WCAG 2.2 SC 1.4.3 normal text 4.5:1; SC 1.4.11 non-text (and large text) 3:1.
const TEXT_MINIMUM = 4.5;
const GRAPHIC_MINIMUM = 3;

const colour = (theme: Theme, key: keyof (typeof palette)['light']) =>
  palette[theme][key].toLowerCase();

describe('page and border tokens (plan step 1)', () => {
  // request.md:123 Q-D page background #f6f7fb; plan step 1 light `border` #878d9f; plan "Dark
  // unchanged" (values at base 514b1b3).
  it.each([
    ['light', 'background', '#f6f7fb'],
    ['light', 'border', '#878d9f'],
    ['dark', 'background', '#131722'], // guard: passes before the change
    ['dark', 'border', '#6b7590'], // guard: passes before the change
  ] as const)('%s %s is %s', (theme, key, value) => {
    expect(colour(theme, key)).toBe(value);
  });

  // Plan "Border token": ghost-button edges and rings need 3:1 on the page and on cards.
  it.each(
    THEMES.flatMap((t) => (['background', 'surface'] as const).map((bg) => [t, bg] as const)),
  )('%s: border on %s is at least 3:1', (theme, bg) => {
    expect(contrast(colour(theme, 'border'), colour(theme, bg))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  // Plan "Border token": "white text on it 3.31:1 (Meet tile, large text)".
  it.each(THEMES)('%s: white (onTile) on border is at least 3:1', (theme) => {
    expect(contrast(colour(theme, 'onTile'), colour(theme, 'border'))).toBeGreaterThanOrEqual(
      GRAPHIC_MINIMUM,
    );
  });

  // request.md:78 "All text passes WCAG AA"; the header's ink and muted date sit on the page.
  it.each(THEMES.flatMap((t) => (['text', 'textMuted'] as const).map((fg) => [t, fg] as const)))(
    '%s: %s on background is at least 4.5:1',
    (theme, fg) => {
      expect(contrast(colour(theme, fg), colour(theme, 'background'))).toBeGreaterThanOrEqual(
        TEXT_MINIMUM,
      );
    },
  );
});
