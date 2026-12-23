import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { deck, props, ready } from './fixtures';
import { ScreenFrame, TodayView } from './TodayScreen';

// Acceptance, plan step 1 ("The bar moves into the screen layer"). Every expectation comes from
// request.md:22 "1. Layout and colour, no new stored data: no app bar on Today" and request.md:84
// "• No app bar;". The app bar is TopBar's `header.top-bar` holding the "Ripple" title.
const APP_BAR = /class="top-bar\b/;
const RIPPLE_TITLE = />\s*Ripple\s*</;

const loading = () => h(TodayView, props(undefined as never));
const readyDay = () => h(TodayView, props(ready(deck(3))));

describe('Today has no app bar (plan step 1)', () => {
  // request.md:22 "no app bar on Today": the launch screen is Today (loading), so App shows no bar
  it('the app at launch renders no top bar and no "Ripple" title', () => {
    const html = renderToString(h(App, {}));
    expect(html).not.toMatch(APP_BAR);
    expect(html).not.toMatch(RIPPLE_TITLE);
  });

  // request.md:22 "no app bar on Today", through the seam plan step 1 names: ScreenFrame name 'today'
  it.each([
    ['loading', loading],
    ['a ready day', readyDay],
  ])('ScreenFrame "today" around Today (%s) renders no top bar', (_, child) => {
    // The seam must exist and render its child, or "no top bar" would pass on an empty string.
    expect(typeof ScreenFrame).toBe('function');
    const html = renderToString(h(ScreenFrame, { name: 'today', children: child() }));
    expect(html).toMatch(/>\s*Today\s*</);
    expect(html).not.toMatch(APP_BAR);
    expect(html).not.toMatch(RIPPLE_TITLE);
  });
});
