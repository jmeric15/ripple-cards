import { describe, expect, it } from 'vitest';
import { contrast, luminance } from './contrast';
import { decls, parse, values } from './testReading';

// Acceptance, plan step 1. request.md:101 "add a shared WCAG contrast test helper replacing the
// four duplicate luminance functions"; request.md:82 keeps contrast. Expected values are WCAG 2.2
// worked examples (relative luminance and contrast ratio definitions, sRGB).

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('luminance (WCAG 2.2 relative luminance)', () => {
  it.each([
    ['#ffffff', 1],
    ['#000000', 0],
    // A pure primary is its coefficient alone.
    ['#ff0000', 0.2126],
    ['#00ff00', 0.7152],
    ['#0000ff', 0.0722],
  ])('%s is %d', (hex, expected) => {
    expect(luminance(hex)).toBeCloseTo(expected, 4);
  });
});

describe('contrast (WCAG 2.2 contrast ratio)', () => {
  it('is 21 for white on black, whichever order', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 2);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 2);
  });

  it('is 1 for a colour on itself', () => {
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 6);
  });

  // The well-known example: #777777 on white just misses AA (4.48 < 4.5).
  it('is 4.48 for #777777 on white', () => {
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});

describe('the four duplicate luminance functions are gone (request.md:101)', () => {
  it.each([
    './tokens.test.ts',
    './heatTokens.test.ts',
    './pip-colours.test.ts',
    './palette-v2.test.ts',
  ])('%s imports the shared helper and defines no luminance of its own', (path) => {
    const text = source(path);
    expect(text).toMatch(/from '\.\/contrast'/);
    expect(text).not.toMatch(/const luminance\s*=/);
    expect(text).not.toMatch(/function luminance\b/);
  });
});

// plan step 1 (R1-3) moves elevation-css.test.ts's rule helpers into testReading.ts. request.md does
// not settle this structure; the expected values come from the worked CSS literal below.
describe('testReading CSS helpers (plan step 1, worked example)', () => {
  const css = '.a, .b { color: red; transform: none } @media (x) { .a { color: blue } }';
  const rules = parse(css);

  it('parses innermost rules with split selectors', () => {
    expect(rules.map((r) => r.selectors)).toEqual([['.a', '.b'], ['.a']]);
  });

  it('lists declarations of matching rules in source order', () => {
    expect(decls(rules, (s) => s === '.b')).toEqual([
      ['color', 'red'],
      ['transform', 'none'],
    ]);
    expect(values(rules, '.a', 'color')).toEqual(['red', 'blue']);
  });
});

describe('luminance input', () => {
  it('throws on anything but #rrggbb, naming the value', () => {
    expect(() => luminance('#fff')).toThrow('"#fff"');
  });
});
