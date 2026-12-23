import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

const headingText = (html: string): string | undefined =>
  /<h1[^>]*>([\s\S]*?)<\/h1>/
    .exec(html)?.[1]
    .replace(/<[^>]+>/g, '')
    .trim();

describe('app shell', () => {
  // M7 T1.1 (request "no app bar on Today"): the app opens on Today, so its one top-level
  // heading is Today's own; the "Ripple" bar heads the other screens.
  it("renders Today's top-level heading at launch", () => {
    expect(headingText(renderToString(<App />))).toBe('Today');
  });
});
