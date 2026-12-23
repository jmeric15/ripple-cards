import { describe, expect, it } from 'vitest';
// ?raw (typed by vite/client) because the repo has no @types/node and tsc checks src.
import html from '../index.html?raw';

// Acceptance, plan step 2 ("Launch skeleton"). request.md:22 "no app bar on Today": the app opens
// on Today, so what index.html paints before the script runs must not show the app bar either.
const appInnerHtml = (): string =>
  /<div id="app">([\s\S]*?)<\/div>\s*<script\b/.exec(html)?.[1] ?? '';

describe('launch skeleton (plan step 2)', () => {
  it('finds the #app element', () => {
    expect(html).toMatch(/<div id="app">/);
  });

  // request.md:22 "no app bar on Today"
  it('shows no top bar and no "Ripple" title before the script runs', () => {
    const skeleton = appInnerHtml();
    expect(skeleton).not.toMatch(/top-bar/);
    expect(skeleton).not.toMatch(/>\s*Ripple\s*</);
  });
});
