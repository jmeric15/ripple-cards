import { describe, expect, it } from 'vitest';
import { decls, keyframes, parse, splitReducedMotion } from './testReading';

// Sources: request.md:22 ("smooth transitions"), request.md:72 ("motion: screen ... transitions"),
// request.md:81 ("Animate only transform and opacity ... Respect Reduce Motion everywhere, with a
// still alternative for every animation"), request.md:99-100 (plan item: transitions with exits,
// outgoing layer inert); plan.md Step 2. Distances, durations and easing are Unsettled.

// Vitest stubs .css imports to '', so base.css is read from disk.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const { outside, reduced } = splitReducedMotion(css);
const outsideRules = parse(outside);
const reducedRules = parse(reduced);
const frames = keyframes(css);

const DIRECTIONS = ['forward', 'back'] as const;
const strip = (v: string) =>
  v
    .replace(/!important/, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Last value of `property` on rules whose selector satisfies `matches`. */
const last = (rules: ReturnType<typeof parse>, matches: (s: string) => boolean, prop: string) =>
  decls(rules, matches)
    .filter(([p]) => p === prop)
    .map(([, v]) => strip(v))
    .at(-1);

const exactly = (selector: string) => (s: string) => s === selector;
// The leaving wrapper may be styled by its exit class or as the inert layer inside .screens.
const leavingSelector = (direction: string) => (s: string) =>
  s === `.screen-out--${direction}` ||
  /^\.screens\s*>\s*(\[inert\]|\[aria-hidden="true"\])$/.test(s);

/** Keyframes names the class's animation shorthand or animation-name refers to. */
const animationNames = (selector: string): string[] =>
  decls(outsideRules, exactly(selector))
    .filter(([p]) => p === 'animation' || p === 'animation-name')
    .flatMap(([, v]) => v.split(/[\s,]+/))
    .filter((token) => frames.has(token));

describe('.screens container', () => {
  it('is the positioning context for the leaving layer', () => {
    expect(last(outsideRules, exactly('.screens'), 'position')).toBe('relative');
  });

  // A sideways slide must not make the page scroll horizontally.
  it('clips sideways overflow', () => {
    const x = last(outsideRules, exactly('.screens'), 'overflow-x');
    const both = last(outsideRules, exactly('.screens'), 'overflow');
    expect(x ?? both).toBe('clip');
  });
});

describe.each(DIRECTIONS)('leaving layer (%s)', (direction) => {
  const match = leavingSelector(direction);

  it('sits over the incoming screen without adding height', () => {
    expect(last(outsideRules, match, 'position')).toBe('absolute');
    expect(last(outsideRules, match, 'inset')).toBe('0');
    expect(last(outsideRules, match, 'overflow')).toBe('clip');
  });

  // request.md:99 "outgoing layer inert": out of the pointer path too.
  it('takes no taps', () => {
    expect(last(outsideRules, match, 'pointer-events')).toBe('none');
  });
});

describe.each(DIRECTIONS)('directional motion (%s)', (direction) => {
  // request.md:81 "Animate only transform and opacity".
  it.each(['in', 'out'])(`.screen-%s--${direction} animates only transform and opacity`, (way) => {
    const names = animationNames(`.screen-${way}--${direction}`);
    expect(names).not.toEqual([]);
    for (const name of names) {
      const props = frames.get(name) ?? [];
      expect(props).toContain('transform');
      expect(props.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
    }
  });

  // The exit holds its last frame until the timer removes the layer (no flash back).
  it(`.screen-out--${direction} keeps its end state`, () => {
    const fill = decls(outsideRules, exactly(`.screen-out--${direction}`))
      .filter(([p]) => p === 'animation' || p === 'animation-fill-mode')
      .map(([, v]) => v)
      .join(' ');
    expect(fill).toMatch(/\b(forwards|both)\b/);
  });
});

// request.md:81 "Respect Reduce Motion everywhere, with a still alternative".
describe.each(DIRECTIONS)('Reduce Motion (%s)', (direction) => {
  it('the incoming screen appears without animating', () => {
    const value =
      last(reducedRules, exactly(`.screen-in--${direction}`), 'animation') ??
      last(reducedRules, exactly(`.screen-in--${direction}`), 'animation-name');
    expect(value).toBe('none');
  });

  it('the leaving screen disappears at once', () => {
    expect(last(reducedRules, exactly(`.screen-out--${direction}`), 'display')).toBe('none');
  });
});
