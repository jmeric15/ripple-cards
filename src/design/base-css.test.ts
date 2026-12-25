import { describe, expect, it } from 'vitest';
import { tokensToCss } from './tokensToCss';

// Vitest stubs .css imports to '', so base.css is read from disk (pattern from index-html.test.ts).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

// Innermost rules only: `[^{}]` stops a match from spanning an enclosing @media.
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
  selectors: sel.split(',').map((s) => s.trim()),
  body,
}));
const declValues = (selector: string, property: string): string[] =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .flatMap((r) =>
      [...r.body.matchAll(new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([^;]+)`, 'g'))].map(([, v]) =>
        v.trim(),
      ),
    );
const toPx = (length: string): number => {
  const n = parseFloat(length);
  return /rem$/.test(length) ? n * 16 : n;
};

describe('base.css buttons', () => {
  // request.md:66 "button ... styles"; request.md:10,23 iPhone, "mobile-first": Apple HIG and
  // WCAG 2.2 SC 2.5.5 set a 44 pt / 44 CSS px minimum touch target.
  it('gives .btn a minimum height of at least 44px', () => {
    const heights = [...declValues('.btn', 'min-height'), ...declValues('.btn', 'min-block-size')];
    expect(heights.some((h) => toPx(h) >= 44)).toBe(true);
  });

  // request.md:66 "button ... styles"; WCAG 2.2 SC 2.4.7 Focus Visible.
  // 15.7 changed (plan v2 Step 4, 15.6 code round 1 F1; r1 F7 "fails before the fix"): the
  // welcome's goal cards, radios inside a label, get the same focus ring as every other control.
  it.each(['.btn:focus-visible', '.btn:has(:focus-visible)', '.welcome__goal:has(:focus-visible)'])(
    'styles a visible focus: %s',
    (s) => {
      const focus = rules.filter((r) => r.selectors.includes(s));
      expect(focus.map((r) => r.body).join(';')).toMatch(/(outline|box-shadow)\s*:\s*(?!none)/);
    },
  );
});

describe('base.css cards', () => {
  // request.md:66 "button and card styles".
  it('has a .card rule', () => {
    expect(rules.some((r) => r.selectors.includes('.card'))).toBe(true);
  });
});

describe('base.css reads the tokens', () => {
  // request.md:68 "one set of colour ... settings": base.css uses the variables, not literals.
  it('has no literal hex colour', () => {
    expect(css.match(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi)).toBeNull();
  });

  // request.md:66 "a rounded type scale": text is set in the rounded face from the tokens.
  it('sets a font-family that resolves to the rounded stack', () => {
    const tokens = tokensToCss();
    const resolve = (value: string): string => {
      const name = /^var\(\s*(--[\w-]+)/.exec(value)?.[1];
      if (!name) return value;
      return new RegExp(`${name}\\s*:\\s*([^;}]+)`).exec(tokens)?.[1].trim() ?? '';
    };
    const families = rules.flatMap((r) =>
      [...r.body.matchAll(/font-family\s*:\s*([^;]+)/g)].map(([, v]) => resolve(v.trim())),
    );
    expect(families.some((f) => /^ui-rounded\b/.test(f))).toBe(true);
  });
});
