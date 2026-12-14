import { describe, expect, it } from 'vitest';

// Vitest stubs .css imports to '', so the stylesheets are read from disk (pattern from
// base-css.test.ts); the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

type Rule = { selectors: string[]; body: string };
// Innermost rules only: `[^{}]` stops a match from spanning an enclosing @media.
const parse = (css: string): Rule[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
    selectors: sel.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    body,
  }));
const base = parse(read('./base.css'));
const app = parse(read('../app.css'));

// Every declaration of the rules whose selector list matches, in source order.
const decls = (rules: Rule[], matches: (selector: string) => boolean): [string, string][] =>
  rules
    .filter((r) => r.selectors.some(matches))
    .flatMap((r) =>
      [...r.body.matchAll(/(?:^|;|\s)([\w-]+)\s*:\s*([^;]+)/g)].map(
        ([, p, v]): [string, string] => [p, v.trim()],
      ),
    );
const values = (rules: Rule[], selector: string, property: string): string[] =>
  decls(rules, (s) => s === selector)
    .filter(([p]) => p === property)
    .map(([, v]) => v);
const last = (rules: Rule[], selector: string, property: string) =>
  values(rules, selector, property).at(-1);
const toPx = (length: string): number => {
  const n = parseFloat(length);
  return /rem$/.test(length) ? n * 16 : n;
};
const isSizing = ([p]: [string, string]) => p === 'font' || p === 'font-size';

describe('.btn label (plan step 2; WCAG large text keeps white on coral/teal at 3:1)', () => {
  // plan step 2: "font-size: var(--text-lg)" declared after `font:` (else the shorthand resets it).
  it('sets font-size var(--text-lg) after its font shorthand', () => {
    const sizing = decls(base, (s) => s === '.btn').filter(isSizing);
    expect(sizing.at(-1)).toEqual(['font-size', 'var(--text-lg)']);
  });

  // plan step 2 (700 -> 800); WCAG 2.2 large text needs bold (>= 700).
  it('sets a bold weight (at least 700)', () => {
    expect(Number(last(base, '.btn', 'font-weight'))).toBeGreaterThanOrEqual(700);
  });

  // Guard (plan step 1: the 3:1 rule can't be used without the large label): app.css never
  // re-sizes a .btn label.
  it('is not re-sized by app.css', () => {
    expect(decls(app, (s) => s.includes('.btn')).filter(isSizing)).toEqual([]);
  });
});

describe('.card elevation (request.md:81 "Dark mode is designed, not inverted"; plan step 2)', () => {
  it('has a 1px divider edge', () => {
    expect(last(base, '.card', 'border')).toBe('1px solid var(--color-divider)');
  });

  it('mixes its shadow from --color-shadow, not --color-text (the dark-mode glow)', () => {
    const shadow = values(base, '.card', 'box-shadow').join(' ');
    expect(shadow).toContain('var(--color-shadow)');
    expect(shadow).not.toContain('--color-text');
  });
});

describe('answer feedback tints (plan step 2; the border stays: never colour alone)', () => {
  it.each([
    ['.choice__option--right', 'var(--color-success-soft)', 'var(--color-success)'],
    ['.choice__option--wrong', 'var(--color-danger-soft)', 'var(--color-danger)'],
    ['.match__tile--done', 'var(--color-success-soft)', 'var(--color-success)'],
  ])('%s has background %s and keeps border %s', (selector, background, border) => {
    const backgrounds = [
      ...values(app, selector, 'background'),
      ...values(app, selector, 'background-color'),
    ];
    expect(backgrounds.at(-1)).toBe(background);
    expect(last(app, selector, 'border-color')).toBe(border);
  });
});

describe('.update-bar (plan step 2: its 16px text cannot use the 3:1 large-text pair)', () => {
  // palette-v2.test.ts checks background on text is at least 4.5:1 in both themes.
  it('is an inverted toast: background --color-text, text --color-background', () => {
    expect(last(app, '.update-bar', 'background')).toBe('var(--color-text)');
    expect(last(app, '.update-bar', 'color')).toBe('var(--color-background)');
  });

  const isBarButton = (s: string) => /^\.update-bar ?>? ?button$/.test(s);
  const button = (property: string) =>
    decls(app, isBarButton)
      .filter(([p]) => p === property)
      .map(([, v]) => v)
      .at(-1);

  it('styles its buttons to inherit the bar colour on a transparent background', () => {
    expect(button('color')).toBe('inherit');
    expect(button('background')).toBe('transparent');
  });

  // plan step 2: "border: 2px solid currentColor" (edge well over 3:1); 44px tap target.
  it('gives its buttons a currentColor edge and a 44px tap target', () => {
    expect(button('border')).toMatch(/currentColor/i);
    expect(toPx(button('min-height') ?? '0')).toBeGreaterThanOrEqual(44);
    expect(toPx(button('min-width') ?? '0')).toBeGreaterThanOrEqual(44);
  });
});

describe('.flip-card__actions (plan step 2: 20px labels must not overflow a 390px screen)', () => {
  it('wraps', () => {
    expect(last(app, '.flip-card__actions', 'flex-wrap')).toBe('wrap');
  });
});
