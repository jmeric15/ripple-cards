import { describe, expect, it } from 'vitest';
// ?raw (typed by vite/client) because the repo has no @types/node and tsc checks src.
import html from '../index.html?raw';

// Vitest stubs every .css import (even ?raw) to '', so the stylesheet is read from disk; the
// widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8');

const metaContent = (name: string): string | undefined => {
  const tag = [...html.matchAll(/<meta\b[^>]*>/g)]
    .map(([t]) => t)
    .find((t) => new RegExp(`name=["']${name}["']`).test(t));
  return tag ? /content=["']([^"']*)["']/.exec(tag)?.[1] : undefined;
};

describe('index.html iOS Home Screen tags', () => {
  // request.md:65 "iPhone safe-area padding": env(safe-area-inset-*) is 0 unless viewport-fit=cover.
  it('extends the viewport under the notch and home indicator', () => {
    expect(metaContent('viewport')).toMatch(/viewport-fit=cover/);
  });

  // request.md:65 "iOS Home Screen meta tags"; request.md:11-12 Home Screen app with "standalone display".
  it('marks the page as a Home Screen web app', () => {
    expect(metaContent('apple-mobile-web-app-capable')).toBe('yes');
  });

  // request.md:65 "iOS Home Screen meta tags"; request.md:63 "name Ripple".
  it('titles the Home Screen app Ripple', () => {
    expect(metaContent('apple-mobile-web-app-title')).toBe('Ripple');
  });

  // request.md:65 "iOS Home Screen meta tags" (status-bar style is one; its value is Unsettled).
  it('sets a status-bar style for the standalone app', () => {
    expect(metaContent('apple-mobile-web-app-status-bar-style')).toBeTruthy();
  });
});

describe('app.css safe areas', () => {
  // request.md:12 "iPhone safe areas"; request.md:65 "iPhone safe-area padding".
  it.each(['top', 'right', 'bottom', 'left'])('pads for the %s safe-area inset', (side) => {
    expect(css).toContain(`env(safe-area-inset-${side})`);
  });
});
