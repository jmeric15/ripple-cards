import { describe, expect, it } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse, values } from '../design/testReading';
import { palette } from '../design/tokens';
import { stylesheets } from './fixtures';

// Acceptance, plan step 2 "Plain header and streak pill" (with plan round 1 P1-6). request.md:125
// "Design header: page background c.bg; date line muted 14px, 'Today' heading 30px 900 in ink, the
// streak pill on the card colour with a 2px line border and a coral flame — no coloured band.";
// request.md:78 "All text passes WCAG AA in light and dark".

type Theme = keyof typeof palette;
const THEMES: Theme[] = ['light', 'dark'];
const TEXT_MINIMUM = 4.5; // WCAG 2.2 SC 1.4.3
const INK = 'var(--color-text)';

const rules = parse(stylesheets());
const own = (selector: string) => decls(rules, (s) => s === selector);
const fills = (selector: string) =>
  own(selector)
    .filter(([p]) => p === 'background' || p === 'background-color')
    .map(([, v]) => v);
const last = (selector: string, property: string) => values(rules, selector, property).at(-1);

describe('the plain header (plan step 2)', () => {
  // request.md:125 "no coloured band": the band sets no fill, or a transparent one.
  it('the band has no background fill', () => {
    for (const fill of fills('.today-band')) expect(fill).toMatch(/^(none|transparent)$/);
  });

  // request.md:125 "'Today' heading ... in ink".
  it('the band text is ink', () => {
    expect(last('.today-band', 'color')).toBe(INK);
  });

  // request.md:125 "date line muted".
  it('the date is muted', () => {
    expect(last('.today-band__date', 'color')).toBe('var(--color-text-muted)');
  });

  // Plan round 1 P1-9 "today-layout keeps the band stretch pin". Guard: passes before the change.
  it('the band still stretches across the page', () => {
    expect(values(rules, '.today-band', 'align-self')).toContain('stretch');
  });
});

describe('the streak pill (plan step 2, P1-6)', () => {
  // request.md:125 "the streak pill on the card colour".
  it('is filled with the card colour', () => {
    expect(fills('.today-streak').at(-1)).toBe('var(--color-surface)');
  });

  // request.md:125 "a 2px line border"; P1-6 "the design's 2px `divider` edge".
  it('has a 2px divider edge', () => {
    const border = last('.today-streak', 'border') ?? '';
    const width = last('.today-streak', 'border-width') ?? border;
    const colour = last('.today-streak', 'border-color') ?? border;
    expect(width).toMatch(/(^|\s)2px(\s|$)/);
    expect(colour).toContain('var(--color-divider)');
  });

  // request.md:125 pill text in ink: its own colour, or inherited from the band.
  it('reads in ink', () => {
    expect(last('.today-streak', 'color') ?? last('.today-band', 'color')).toBe(INK);
  });

  // request.md:78 AA in both themes: ink on the card colour. Guard: passes before the change.
  it.each(THEMES)('%s: text on surface is at least 4.5:1', (theme) => {
    expect(contrast(palette[theme].text, palette[theme].surface)).toBeGreaterThanOrEqual(
      TEXT_MINIMUM,
    );
  });
});
