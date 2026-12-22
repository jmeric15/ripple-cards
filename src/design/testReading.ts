// Helpers for tests that read stylesheets and rendered markup. Vitest stubs .css imports to '', so
// tests read the files from disk and check rules with these. Regex-level on purpose: our CSS has
// no nested braces beyond @media.

/** An optional decorative <Icon> before a button's label, so a regex on the label still finds the
 * button (the icon is aria-hidden; the label stays its accessible name). */
// A Today tile wraps its icon in an aria-hidden colour square (span); other buttons hold it bare.
const ICON_SVG = String.raw`<svg\b[^>]*aria-hidden="true"[^>]*>.*?</svg>`;
export const OPTIONAL_ICON = String.raw`(?:<span\b[^>]*aria-hidden="true"[^>]*>${ICON_SVG}</span>|${ICON_SVG})?`;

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

const REDUCED_MOTION = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/g;

/** The index just past the `}` that closes the block whose `{` ends at `open`. */
const blockEnd = (css: string, open: number): number => {
  let depth = 1;
  let i = open;
  for (; depth > 0 && i < css.length; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
  return i;
};

/** The bodies of every reduced-motion block, and the stylesheet with those blocks cut out. */
export const splitReducedMotion = (css: string): { outside: string; reduced: string } => {
  let outside = '';
  let reduced = '';
  let at = 0;
  for (const match of css.matchAll(REDUCED_MOTION)) {
    const open = match.index + match[0].length;
    const end = blockEnd(css, open);
    outside += css.slice(at, match.index);
    reduced += css.slice(open, end - 1);
    at = end;
  }
  return { outside: outside + css.slice(at), reduced };
};

/** Each @keyframes block's name and the property names its frames declare. */
export const keyframes = (css: string): Map<string, string[]> =>
  new Map(
    [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)].map((match) => {
      const open = match.index + match[0].length;
      const body = css.slice(open, blockEnd(css, open) - 1);
      const props = [...body.matchAll(/([\w-]+)\s*:/g)].map(([, p]) => p);
      return [match[1], [...new Set(props)]];
    }),
  );
