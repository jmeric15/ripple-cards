import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ScreenTransition } from './ScreenTransition';

// Vitest stubs .css imports to '', so base.css is read from disk (pattern from index-html.test.ts).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

// The body of the `@media (prefers-reduced-motion: reduce)` block, by brace matching.
const reducedMotionBlock = (): string => {
  const at = /@media[^{]*prefers-reduced-motion\s*:\s*reduce[^{]*\{/.exec(css);
  if (!at) return '';
  let depth = 1;
  let i = at.index + at[0].length;
  const start = i;
  for (; i < css.length && depth > 0; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
  return css.slice(start, i - 1);
};
const outside = (): string => {
  const block = reducedMotionBlock();
  return block ? css.replace(block, '') : css;
};
// Declarations of rules whose selector list names `selector` (or the universal selector).
const bodiesFor = (source: string, selector: string): string =>
  [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) =>
      sel.split(',').some((s) => s.trim() === selector || s.trim().startsWith('*')),
    )
    .map(([, , body]) => body)
    .join(';');

describe('ScreenTransition', () => {
  // request.md:68 "smooth screen transitions": the screen is wrapped in the animated element.
  it('renders its child inside a .screen-enter element', () => {
    const html = renderToString(
      <ScreenTransition screenKey="style">
        <p>child</p>
      </ScreenTransition>,
    );
    expect(html).toMatch(/<div[^>]*class="[^"]*\bscreen-enter\b[^"]*"[^>]*>\s*<p>child<\/p>/);
  });

  // request.md:68 "smooth screen transitions".
  it('animates .screen-enter when motion is allowed', () => {
    expect(bodiesFor(outside(), '.screen-enter')).toMatch(/animation(-name)?\s*:\s*(?!none)\S/);
  });
});

// request.md:68 "turn off when Reduce Motion is on"; iOS Reduce Motion is exposed to web pages as
// `prefers-reduced-motion: reduce` (Media Queries Level 5).
describe('Reduce Motion', () => {
  it('has a prefers-reduced-motion: reduce block in base.css', () => {
    expect(reducedMotionBlock()).not.toBe('');
  });

  it('turns off the screen animation', () => {
    expect(bodiesFor(reducedMotionBlock(), '.screen-enter')).toMatch(
      /animation(-name)?\s*:\s*none/,
    );
  });

  it('turns off the button press transition', () => {
    expect(bodiesFor(reducedMotionBlock(), '.btn')).toMatch(/transition(-property)?\s*:\s*none/);
  });
});
