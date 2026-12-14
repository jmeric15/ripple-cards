import { describe, expect, it } from 'vitest';
import { motion } from './tokens';
import { tokensToCss } from './tokensToCss';
import { decls, parse, splitReducedMotion, values, type Rule } from './testReading';

// Sources: request.md:81 ("Animate only transform and opacity ... Respect Reduce Motion
// everywhere, with a still alternative for every animation"); plan.md:57-68 (step 2: the 3D turn,
// the motion.flip token, .round-actions, the removed .flip-card__actions rule); plan.md:73-77
// (step 3: the elevation-css wrap promise moves to .round-actions; flip CSS tests);
// decisions.md R1-1, R1-2, R1-5.

// Vitest stubs .css imports to '', so the stylesheet is read from disk (as in
// elevation-css.test.ts); the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const { outside, reduced } = splitReducedMotion(css);
const app = parse(outside);
const still = parse(reduced);

const squash = (v: string) => v.replace(/\s+/g, ' ').trim();
const last = (rules: Rule[], selector: string, property: string) =>
  values(rules, selector, property).map(squash).at(-1);
// The last value of `property` on any rule whose selector ends in `ending` (so
// `.flip__inner.flip__inner--revealed` counts for `.flip__inner--revealed`).
const lastEndingIn = (rules: Rule[], ending: string, property: string) =>
  decls(rules, (s) => s === ending || s.endsWith(ending))
    .filter(([p]) => p === property)
    .map(([, v]) => squash(v))
    .at(-1);
// A face's value from its own modifier rule, else from the shared .flip__face rule.
const faceValue = (modifier: string, property: string) =>
  last(app, modifier, property) ?? last(app, '.flip__face', property);

describe('motion.flip token (plan.md:63)', () => {
  it("is '400ms'", () => {
    expect(motion.flip).toBe('400ms');
  });

  it('is emitted as --motion-flip', () => {
    expect(tokensToCss()).toContain('--motion-flip: 400ms;');
  });
});

describe('the 3D turn (plan.md:57-63, 76-77)', () => {
  // plan.md:57 ".flip full width with perspective"; plan.md:67 ".round-stage > .flip full width"
  it('.flip sets a perspective and takes the full width', () => {
    expect(last(app, '.flip', 'perspective')).toBeTruthy();
    const widths = [last(app, '.flip', 'width'), last(app, '.round-stage > .flip', 'width')];
    expect(widths).toContain('100%');
  });

  // plan.md:58 ".flip__inner display grid, transform-style: preserve-3d"
  it('.flip__inner is a 3D grid', () => {
    expect(last(app, '.flip__inner', 'display')).toBe('grid');
    expect(last(app, '.flip__inner', 'transform-style')).toBe('preserve-3d');
  });

  // plan.md:59 "transition: transform var(--motion-flip) var(--motion-ease-out)"
  it('.flip__inner transitions transform over --motion-flip, easing out', () => {
    expect(last(app, '.flip__inner', 'transition')).toBe(
      'transform var(--motion-flip) var(--motion-ease-out)',
    );
  });

  // plan.md:59-60 "--revealed → transform: rotateY(180deg)"
  it('.flip__inner--revealed turns the card over', () => {
    expect(lastEndingIn(app, '.flip__inner--revealed', 'transform')).toBe('rotateY(180deg)');
  });

  // plan.md:60-61 ".flip__face grid-area 1/1, backface-visibility: hidden"; plan.md:77 "both
  // faces have backface-visibility hidden"
  it.each(['.flip__face--front', '.flip__face--back'])(
    '%s shares one grid cell and hides its back',
    (face) => {
      expect(faceValue(face, 'backface-visibility')).toBe('hidden');
      expect(faceValue(face, 'grid-area')?.replace(/\s/g, '')).toBe('1/1');
    },
  );

  // plan.md:62-63 front rotateY(0deg), back rotateY(180deg); decisions.md R1-5
  it.each([
    ['.flip__face--front', 'rotateY(0deg)'],
    ['.flip__face--back', 'rotateY(180deg)'],
  ])('%s is 3D-transformed to %s', (face, transform) => {
    expect(last(app, face, 'transform')).toBe(transform);
  });
});

describe('Reduce Motion (request.md:81; plan.md:65-66)', () => {
  // plan.md:65-66 "Reduce Motion: .flip__inner { transition: none }"
  it('.flip__inner has no transition under prefers-reduced-motion', () => {
    expect(last(still, '.flip__inner', 'transition')).toBe('none');
  });

  // plan.md:66 "(the card still turns, instantly)": the turn itself is not switched off
  it('keeps the turned state under Reduce Motion', () => {
    const undone = lastEndingIn(still, '.flip__inner--revealed', 'transform');
    expect(undone === undefined || undone === 'rotateY(180deg)').toBe(true);
  });
});

describe('.round-actions, the pinned action row (plan.md:13-15, 64-65; decisions.md R1-1, R1-2)', () => {
  // plan.md:64 "width 100%, margin-top auto, flex row, flex-wrap: wrap, gap space-3"
  it.each([
    ['width', '100%'],
    ['margin-top', 'auto'],
    ['display', 'flex'],
    ['gap', 'var(--space-3)'],
  ])('sets %s: %s', (property, value) => {
    expect(last(app, '.round-actions', property)).toBe(value);
  });

  it('is a row (flex-direction unset or row)', () => {
    expect([undefined, 'row']).toContain(last(app, '.round-actions', 'flex-direction'));
  });

  // plan.md:73-74 moved from elevation-css.test.ts: "20px labels never overflow"
  it('wraps', () => {
    expect(last(app, '.round-actions', 'flex-wrap')).toBe('wrap');
  });

  // plan.md:64-65 "children flex: 1 1 auto"
  it('lets its buttons grow: flex 1 1 auto', () => {
    const child = decls(app, (s) => /^\.round-actions ?>? ?[.\w*-]+$/.test(s))
      .filter(([p]) => p === 'flex')
      .map(([, v]) => squash(v));
    expect(child.at(-1)).toBe('1 1 auto');
  });
});

describe('removed rules (plan.md:66-68)', () => {
  // plan.md:66-67 "Remove the now unused .flip-card__actions rule"
  it('has no .flip-card__actions rule', () => {
    expect(decls(parse(css), (s) => s.includes('.flip-card__actions'))).toEqual([]);
  });

  // plan.md:67-68 "Choice keeps .flip-card/.flip-card__front (shared with choice), so those stay"
  it.each(['.flip-card', '.flip-card__front'])('keeps %s', (selector) => {
    expect(decls(app, (s) => s === selector).length).toBeGreaterThan(0);
  });
});
