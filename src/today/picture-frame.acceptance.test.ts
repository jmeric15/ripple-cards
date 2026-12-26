import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';

// Acceptance, 18.4 plan v3 Step 4 (the frame's CSS, U4); moved unchanged from
// word-list-picture.acceptance.test.tsx when the Word list mark split off into 18.4b
// feat/picture-mark. Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md:62-64 approved the
//   milestone plan; milestone:308 "Rounded frame with a border token in light and dark".
// - gate1:N = request.md line N, "## Gate 1 (2026-12-26)": every Unsettled item took the plan's
//   behaviour; 103-104 "U4 8rem cap in rounds, centred in flip cards".
// Vitest stubs .css imports to '', so the stylesheet is read from disk, as src/design/flip-css.test.ts
// does; the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const stylesheet = readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
// gate1:103-104 U4: in a round the frame is at most 8rem tall (the form keeps 12rem), and in a flip
// card, which centres its text, the picture is centred too.
describe('the picture frame in rounds (gate1:103-104)', () => {
  const rules = parse(splitReducedMotion(stylesheet).outside);
  /** Whether `selector` is `.card-picture` under an ancestor with one of `classes`. */
  const under = (selector: string, classes: string[]) => {
    const parts = selector.split(/\s*[\s>+~]\s*/);
    const target = parts.pop() ?? '';
    if (!/\.card-picture$/.test(target)) return false;
    const ancestors = parts.join(' ');
    return classes.some((cls) => new RegExp(`\\.${cls}(?![\\w-])`).test(ancestors));
  };
  const valuesOf = (matches: (selector: string) => boolean, property: string) =>
    decls(rules, matches)
      .filter(([p]) => p === property)
      .map(([, v]) => v.trim());
  /** The last value of `property` on `.card-picture` rules under one of `classes`, else the frame's own. */
  const lastFor = (classes: string[], property: string) =>
    valuesOf((selector) => under(selector, classes), property).at(-1) ??
    valuesOf((selector) => selector === '.card-picture', property).at(-1);

  // Every place a round shows it: Meet's intro card, a question's card (`.flip-card`), the answer
  // panel, Spell the word and Sentence builder (`.unscramble`); all sit in `.round`.
  it('caps it at 8rem wherever a round shows it, and keeps 12rem in the form', () => {
    for (const place of ['intro-card', 'flip-card', 'answer-panel', 'unscramble']) {
      expect(lastFor(['round', 'round-stage', place], 'max-height'), place).toBe('8rem');
    }
    expect(lastFor(['card-form', 'form-field'], 'max-height'), 'the form').toBe('12rem');
  });

  it('centres it in a flip card', () => {
    const align = lastFor(['flip-card'], 'align-self');
    const margin = lastFor(['flip-card'], 'margin-inline') ?? lastFor(['flip-card'], 'margin');
    expect(align === 'center' || /\bauto\b/.test(margin ?? '')).toBe(true);
  });
});
