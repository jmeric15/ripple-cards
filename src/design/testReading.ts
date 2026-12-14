// Helpers for tests that read stylesheets and rendered markup. Vitest stubs .css imports to '', so
// tests read the files from disk and check rules with these. Regex-level on purpose: our CSS has
// no nested braces beyond @media.

/** An optional decorative <Icon> before a button's label, so a regex on the label still finds the
 * button (the icon is aria-hidden; the label stays its accessible name). */
export const OPTIONAL_ICON = String.raw`(?:<svg\b[^>]*aria-hidden="true"[^>]*>.*?</svg>)?`;

export type Rule = { selectors: string[]; body: string };

/** Innermost rules only: `[^{}]` stops a match from spanning an enclosing @media. */
export const parse = (css: string): Rule[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
    selectors: sel.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    body,
  }));

/** Every declaration of the rules whose selector list matches, in source order. */
export const decls = (rules: Rule[], matches: (selector: string) => boolean): [string, string][] =>
  rules
    .filter((r) => r.selectors.some(matches))
    .flatMap((r) =>
      [...r.body.matchAll(/(?:^|;|\s)([\w-]+)\s*:\s*([^;]+)/g)].map(
        ([, p, v]): [string, string] => [p, v.trim()],
      ),
    );

/** The values of one property on rules with exactly this selector, in source order. */
export const values = (rules: Rule[], selector: string, property: string): string[] =>
  decls(rules, (s) => s === selector)
    .filter(([p]) => p === property)
    .map(([, v]) => v);
