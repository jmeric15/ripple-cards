import { describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../settings/SettingsScreen';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { byClass, classes, text } from '../today/testVnodes';
import { decls, parse, type Rule } from './testReading';

// Acceptance, 17.0 plan Step 4 "Focus ring, Settings at 320 pt, the progress track's radius".
// request.md Plan gate answer 1 ("all three"): "the focus ring on full-width buttons, and Settings'
// Daily goal on narrow screens". Milestone plan deferred notes: 15.7 "`.btn--block` focus ring
// clipped at the sides" → "full-width buttons' focus ring drawn inside, so `.screens`' clip doesn't
// cut it"; 15.6 "Settings Daily goal text ~11 lines at 320 pt" → "Settings' Daily goal row stacks
// its stepper under the text at 320 pt"; 14.4a-1 b3 "`.round-progress` literal 999px" →
// "`.round-progress` uses `var(--radius-pill)`". plan.md Step 4 names the selectors, the
// `settings-row--stack` modifier, "Below 24rem wide the row stacks: text first, the stepper under
// it, aligned to the start", and "the switch rows are unchanged". Vitest stubs .css imports to '',
// so the stylesheets are read from disk, in the order main.tsx loads them (base.css, then app.css).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const BASE = read('./base.css');
const APP = read('../app.css');
const CASCADE = parse(BASE + APP);
const toPx = (length: string) => parseFloat(length) * (/r?em$/.test(length.trim()) ? 16 : 1);

// The ring itself (base.css): 3px wide.
const RING_WIDTH_PX = 3;
const BLOCK_FOCUS = ['.btn--block:focus-visible', '.btn--block:has(:focus-visible)'];

describe('full-width buttons draw their focus ring inside (plan Step 4)', () => {
  // Fixture guard, pins unchanged behaviour: the ring every button gets is 3px of the text colour.
  it('[guard] the ring is a 3px outline in the text colour', () => {
    const ring = decls(CASCADE, (s) => s === '.btn:focus-visible');
    expect(ring).toContainEqual(['outline', `${RING_WIDTH_PX}px solid var(--color-text)`]);
  });

  // plan Step 4 "`.btn--block:focus-visible, .btn--block:has(:focus-visible) { outline-offset:
  // -6px; }`"; "Draw it inside": an offset of minus the ring's width or more keeps the whole ring
  // within the button's box, which `.screens` doesn't clip.
  it.each(BLOCK_FOCUS)(
    '%s sets a negative outline-offset that keeps the ring inside',
    (selector) => {
      const offsets = decls(CASCADE, (s) => s === selector).filter(([p]) => p === 'outline-offset');
      expect(offsets.length, `an outline-offset on ${selector}`).toBeGreaterThan(0);
      expect(toPx(offsets.at(-1)![1])).toBeLessThanOrEqual(-RING_WIDTH_PX);
    },
  );

  // plan Step 4 "beside the ring rule": both selectors weigh the same as `.btn:focus-visible`
  // (its outline-offset 3px), so the inside offset must come later in the cascade to win.
  it.each(BLOCK_FOCUS)('%s comes after the ring rule, so its offset wins', (selector) => {
    const at = (match: (s: string) => boolean) =>
      CASCADE.findIndex((rule: Rule) => rule.selectors.some(match));
    const ring = at((s) => s === '.btn:focus-visible');
    expect(ring).toBeGreaterThanOrEqual(0);
    const inside = CASCADE.map((rule, i) => (rule.selectors.includes(selector) ? i : -1)).filter(
      (i) => i >= 0,
    );
    expect(inside.length, `a rule for ${selector}`).toBeGreaterThan(0);
    expect(Math.max(...inside)).toBeGreaterThan(ring);
  });
});

// --- Settings at 320 pt -----------------------------------------------------------------------

/** Each @media block whose condition caps the width, with that cap in px and its body. */
function widthCapped(css: string): { capPx: number; body: string }[] {
  const found: { capPx: number; body: string }[] = [];
  for (const m of css.matchAll(/@media([^{]*)\{/g)) {
    const condition = m[1];
    const cap =
      /max-width\s*:\s*([\d.]+(?:px|r?em))/.exec(condition) ??
      /width\s*<=?\s*([\d.]+(?:px|r?em))/.exec(condition);
    if (!cap) continue;
    const open = m.index + m[0].length;
    let depth = 1;
    let i = open;
    for (; depth > 0 && i < css.length; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    found.push({ capPx: toPx(cap[1]), body: css.slice(open, i - 1) });
  }
  return found;
}
const STACK = '.settings-row--stack';
const onStack = (s: string) => s.includes(STACK);
// plan Step 4 "at 320 pt" and "Below 24rem wide" (24rem = 384 px): the cap stacks the row at 320.
const NARROW_PX = 320;
const BELOW_PX = 384;
const narrowBlocks = () =>
  widthCapped(APP).filter(({ capPx }) => capPx >= NARROW_PX && capPx <= BELOW_PX);
/** The stylesheet with every width-capped @media block cut out. */
const wideOnly = (css: string) =>
  widthCapped(css).reduce((rest, { body }) => rest.replace(body, ''), css);

describe("Settings' Daily goal row stacks below 24rem (plan Step 4)", () => {
  // plan Step 4 "A modifier class on that row (`settings-row--stack`)"; "the switch rows are
  // unchanged"
  it('only the Daily goal row carries settings-row--stack', () => {
    const tree = SettingsView({ settings: DEFAULT_SETTINGS, onChange: vi.fn(), onBack: vi.fn() });
    const rows = byClass(tree, 'settings-row');
    expect(rows.length).toBeGreaterThan(1);
    expect(text(rows[0])).toContain('Daily goal');
    expect(classes(rows[0])).toEqual(
      expect.arrayContaining(['settings-row', 'settings-row--stack']),
    );
    for (const row of rows.slice(1)) expect(classes(row)).not.toContain('settings-row--stack');
  });

  // plan Step 4 "Below 24rem wide the row stacks: text first, the stepper under it": a width
  // @media in app.css that applies at 320 pt and not past 24rem sets the row to a column (not
  // column-reverse, which would put the stepper first)
  it('a media query below 24rem sets the stacked row to flex-direction: column', () => {
    const directions = narrowBlocks().flatMap(({ body }) =>
      decls(parse(body), onStack).filter(([p]) => p === 'flex-direction'),
    );
    expect(directions.map(([, v]) => v)).toContain('column');
    expect(directions.map(([, v]) => v)).not.toContain('column-reverse');
  });

  // plan Step 4 "the stepper under it, aligned to the start"
  it('the stacked row aligns the stepper to the start', () => {
    const aligns = narrowBlocks().flatMap(({ body }) =>
      decls(parse(body), onStack).filter(([p]) => p === 'align-items' || p === 'align-self'),
    );
    expect(aligns.map(([, v]) => v)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^(flex-)?start$/)]),
    );
  });

  // plan Step 4 "Below 24rem wide": wider than that the row keeps text and stepper side by side.
  it('outside that media query the row is not a column', () => {
    const wide = decls(parse(wideOnly(APP)), onStack).filter(([p]) => p === 'flex-direction');
    expect(wide.map(([, v]) => v).filter((v) => v.startsWith('column'))).toEqual([]);
  });
});

describe("the round's progress track uses the pill radius (plan Step 4)", () => {
  // plan Step 4 "`.round-progress` (`app.css:1201`): `border-radius: 999px` → `var(--radius-pill)`"
  it('.round-progress has border-radius var(--radius-pill), and no 999px', () => {
    const radii = decls(parse(APP), (s) => s === '.round-progress')
      .filter(([p]) => p === 'border-radius')
      .map(([, v]) => v);
    expect(radii).toContain('var(--radius-pill)');
    expect(radii).not.toContain('999px');
  });
});
