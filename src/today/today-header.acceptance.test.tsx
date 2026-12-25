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

// M14 14.4b: the band (and its date line) went; the Today line holds "Today" and the streak pill.
describe('the plain header (plan step 2)', () => {
  // request.md:125 "no coloured band": the Today line sets no fill, or a transparent one.
  it('the Today line has no background fill', () => {
    for (const fill of fills('.today-job')) expect(fill).toMatch(/^(none|transparent)$/);
  });

  // Plan round 1 P1-9 "today-layout keeps the band stretch pin".
  it('the Today line stretches across the page', () => {
    expect(values(rules, '.today-job', 'align-self')).toContain('stretch');
  });

  // request.md:125 "'Today' heading ... in ink": nothing on its way sets another colour (14.4b
  // review F6; the band's own ink test went with it).
  // 15.7 changed (plan v2 Step 4, 14.4b cr2-N1; r1 F11): every rule whose selector contains
  // `.today-job__title` (so `.today-job__title span` too), plus the `.today-job` and
  // `.today-job__head` rules it inherits from; not every descendant of `.today-job`.
  it('the large "Today" stays ink', () => {
    const onTheWay = (selector: string) =>
      selector.includes('.today-job__title') ||
      selector === '.today-job' ||
      selector === '.today-job__head';
    const colours = decls(rules, onTheWay).filter(([property]) => property === 'color');
    for (const [, colour] of colours) expect(colour).toBe(INK);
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

  // request.md:125 pill text in ink.
  it('reads in ink', () => {
    expect(last('.today-streak', 'color')).toBe(INK);
  });

  // request.md:78 AA in both themes: ink on the card colour. Guard: passes before the change.
  it.each(THEMES)('%s: text on surface is at least 4.5:1', (theme) => {
    expect(contrast(palette[theme].text, palette[theme].surface)).toBeGreaterThanOrEqual(
      TEXT_MINIMUM,
    );
  });
});
