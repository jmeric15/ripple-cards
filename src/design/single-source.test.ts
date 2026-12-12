import { describe, expect, it } from 'vitest';
import html from '../../index.html?raw';

// Vitest stubs .css imports to '', so files are read from disk (pattern from index-html.test.ts);
// the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const HEX_COLOUR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;

// request.md:68 "one set of colour ... settings ..., which the theme colours and manifest also
// read": no file outside the tokens module spells a colour itself.
describe('colours come only from the design tokens', () => {
  it('index.html has no literal colour (theme-color metas are injected from the palette)', () => {
    expect(html.match(HEX_COLOUR)).toBeNull();
  });

  it('vite.config.ts has no literal colour (the manifest reads the palette)', () => {
    expect(read('../../vite.config.ts').match(HEX_COLOUR)).toBeNull();
  });

  it('app.css has no literal colour (it uses the CSS variables)', () => {
    expect(read('../app.css').match(HEX_COLOUR)).toBeNull();
  });

  // request.md:63 one set of colour settings everything reads; request.md:67 Pip "drawn in SVG"
  // (plan step 2: every fill and stroke is a CSS variable).
  it('Pip.tsx has no literal colour (it uses the CSS variables)', () => {
    expect(read('./Pip.tsx').match(HEX_COLOUR)).toBeNull();
  });
});
