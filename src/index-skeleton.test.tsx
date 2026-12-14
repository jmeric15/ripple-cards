import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
// ?raw (typed by vite/client) because the repo has no @types/node and tsc checks src.
import html from '../index.html?raw';
import { App } from './App';
import { TopBar } from './design/TopBar';

const normalise = (markup: string): string =>
  markup
    // renderToString writes an empty attribute (alt="") as a bare name; compare them as equal.
    .replace(/\s([\w-]+)=""/g, ' $1')
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .replace(/\s*\/>/g, '>')
    .trim();

// %BASE_URL% resolved to the same base TopBar reads (import.meta.env.BASE_URL), so the comparison
// holds whatever base Vitest runs with.
const appInnerHtml = (): string =>
  (/<div id="app">([\s\S]*?)<\/div>\s*<script\b/.exec(html)?.[1] ?? '').replaceAll(
    '%BASE_URL%',
    import.meta.env.BASE_URL,
  );

describe('index.html launch skeleton', () => {
  // plan.md:23 (R1-1): #app holds the same markup as <main><TopBar /></main>, so first paint shows
  // the bar and Preact reuses those nodes instead of drawing a second bar.
  it('matches the rendered top bar exactly', () => {
    const expected = renderToString(
      <main>
        <TopBar />
      </main>,
    );
    expect(normalise(appInnerHtml())).toBe(normalise(expected));
  });
});

describe('App with the top bar', () => {
  // plan.md:24 "App tests keep h1 'Ripple'"; one h1 per page, so the bar replaces the old heading.
  it('renders exactly one h1, reading Ripple, inside the top bar', () => {
    const app = renderToString(<App />);
    const h1s = [...app.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)];
    expect(h1s.map(([, inner]) => inner.replace(/<[^>]+>/g, '').trim())).toEqual(['Ripple']);
    expect(app).toMatch(/<header\b[^>]*class="top-bar"[^>]*>\s*<h1\b/);
  });
});
