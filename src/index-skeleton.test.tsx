import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
// ?raw (typed by vite/client) because the repo has no @types/node and tsc checks src.
import html from '../index.html?raw';
import { App } from './App';

const appInnerHtml = (): string =>
  (/<div id="app">([\s\S]*?)<\/div>\s*<script\b/.exec(html)?.[1] ?? '').trim();

describe('index.html launch skeleton', () => {
  // M7 T1.1: Today, the first screen, has no app bar, so neither does the skeleton.
  it('holds no top bar and no heading', () => {
    expect(appInnerHtml()).not.toContain('top-bar');
    expect(appInnerHtml()).not.toMatch(/<h1\b/);
  });

  // Preact reuses the skeleton's nodes only if App's first element is the same one.
  it("is an empty <main>, App's outer element", () => {
    expect(appInnerHtml()).toBe('<main></main>');
    expect(renderToString(<App />)).toMatch(/^<main\b/);
  });
});

describe('App at launch', () => {
  // M7 T1.1: one h1 per page; at launch that is Today's, and Today has no app bar.
  it("renders exactly one h1, Today's, and no top bar", () => {
    const app = renderToString(<App />);
    const h1s = [...app.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    expect(h1s.map(([, inner]) => inner.replace(/<[^>]+>/g, '').trim())).toEqual(['Today']);
    expect(app).not.toContain('top-bar');
  });
});
