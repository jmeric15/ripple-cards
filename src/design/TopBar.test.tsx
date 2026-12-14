import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { parse, values } from './testReading';
import { TopBar } from './TopBar';

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
// plan.md:22 names "app.css/base.css" for the bar's rules; read both.
const rules = parse(
  stripComments(
    readFileSync(new URL('./base.css', import.meta.url), 'utf8') +
      readFileSync(new URL('../app.css', import.meta.url), 'utf8'),
  ),
);

const html = renderToString(<TopBar />);

describe('TopBar', () => {
  // plan.md:3,21 a compact top bar: <header class="top-bar"><h1 class="top-bar__title">.
  it('is a header with the class top-bar holding the h1', () => {
    expect(html).toMatch(
      /^<header\b[^>]*class="top-bar"[^>]*>\s*<h1\b[^>]*class="top-bar__title"[^>]*>[\s\S]*<\/h1>\s*<\/header>$/,
    );
  });

  // plan.md:24 (R1-5): h1 text exactly "Ripple" after stripping tags, so VoiceOver reads the name once.
  it('names the app Ripple and nothing else', () => {
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '';
    expect(h1.replace(/<[^>]+>/g, '').trim()).toBe('Ripple');
  });

  // plan.md:21,24: the small app icon is decorative (alt="") and served from the deploy base.
  it('shows the app icon as a decorative image from the base path', () => {
    const img = /<img\b[^>]*>/.exec(html)?.[0] ?? '';
    // renderToString writes alt="" as a bare `alt`; both mean an empty text alternative.
    expect(img).toMatch(/\salt(="")?[\s/>]/);
    expect(img).toContain(`src="${import.meta.env.BASE_URL}icon.svg"`);
  });

  // plan.md:3 replaces "the big 40px heading"; plan.md:22,24 title font-size var(--text-xl).
  // Unsettled: the exact step; anything from --text-xs to --text-xl passes.
  it('sets the title no larger than --text-xl', () => {
    expect(values(rules, '.top-bar__title', 'font-size')).toEqual([
      expect.stringMatching(/^var\(--text-(xs|sm|md|lg|xl)\)$/),
    ]);
  });
});
