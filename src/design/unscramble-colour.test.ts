import { renderToString } from 'preact-render-to-string';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { Icon, type IconName } from './Icon';
import { palette } from './tokens';
import { tokensToCss } from './tokensToCss';

// Acceptance, plan step 4 (token and icon). request.md Gate 0 Q4 "Unscramble gets magenta
// #c026d3, the same in light and dark mode. A white icon on it has 4.7:1 contrast ... It gets a
// new tiles icon."
const MAGENTA = '#c026d3';
const WHITE = '#ffffff';
const NON_TEXT_MIN = 3; // WCAG 1.4.11, the floor every game badge meets

const unscramble = (theme: 'light' | 'dark') =>
  (palette[theme] as Record<string, string>).gameUnscramble?.toLowerCase();

describe('the unscramble colour (plan step 4; Gate 0 Q4)', () => {
  it.each(['light', 'dark'] as const)('is magenta #c026d3 in %s mode', (theme) => {
    expect(unscramble(theme)).toBe(MAGENTA);
  });

  it('is the CSS variable --color-game-unscramble', () => {
    expect(tokensToCss()).toContain(`--color-game-unscramble: ${MAGENTA};`);
  });

  it('takes a white icon at 3:1 or more', () => {
    expect(contrast(WHITE, unscramble('light') ?? '#ffffff')).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });
});

describe('the tiles icon (plan step 4)', () => {
  it('renders an svg path', () => {
    const html = renderToString(h(Icon, { name: 'tiles' as IconName }));
    expect(html).toMatch(/^<svg\b/);
    expect(html).toMatch(/<path d="M[^"]+"/);
  });
});
