import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

// 17.0 code review r1: a full-width button's focus ring is drawn inside, on the face, so it takes
// the face's ink. WCAG 1.4.11 asks 3:1 of a focus indicator against what's next to it.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const RING_MIN = 3;
const THEMES = ['light', 'dark'] as const;
// Each full-width face in use: [face, its ink, what's under the ring].
const FACES = [
  ['coral (btn)', 'onPrimary', 'primary'],
  ['teal (btn--secondary)', 'onSecondary', 'secondary'],
  ['red (btn--danger)', 'onDanger', 'danger'],
  ['ghost on a card', 'text', 'surface'],
  ['ghost on the page', 'text', 'background'],
] as const;

describe('the inside focus ring of a full-width button', () => {
  it('takes the face ink (currentColor) on both of its selectors', () => {
    for (const selector of ['.btn--block:focus-visible', '.btn--block:has(:focus-visible)']) {
      const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) =>
        sel.split(',').some((s) => s.trim() === selector),
      );
      expect(rule?.[2], selector).toMatch(/outline-color\s*:\s*currentColor/);
    }
  });

  it.each(THEMES.flatMap((theme) => FACES.map((face) => [theme, ...face] as const)))(
    '%s %s: the ring (%s on %s) is at least 3:1',
    (theme, _, ink, under) => {
      const colours = palette[theme] as Record<string, string>;
      expect(contrast(colours[ink], colours[under])).toBeGreaterThanOrEqual(RING_MIN);
    },
  );
});
