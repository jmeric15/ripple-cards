import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ScreenLayers } from '../design/ScreenTransition';
import { ScreenFrame } from './TodayScreen';

// Plan step 1: the app bar is part of each non-Today screen's sliding layer, so it slides with its
// screen and never pops in or out; Today (and Welcome, shown under the 'today' name) has none.
const BAR = /<header\b[^>]*class="top-bar"/;
const settings = <h1 data-focus="screen">Settings</h1>;

/** What ScreenFrame hands ScreenTransition to slide: the layer's whole content. */
const layer = (name: string, children: ComponentChildren) =>
  (ScreenFrame({ name, children }) as VNode<{ children: ComponentChildren }>).props.children;

describe('ScreenFrame', () => {
  it('puts the bar inside the screen layer, before the screen, on a non-Today screen', () => {
    const html = renderToString(<ScreenFrame name="settings">{settings}</ScreenFrame>);
    expect(html).toMatch(/<div\b[^>]*class="screen"[^>]*>\s*<header\b[^>]*class="top-bar"/);
    expect(html.indexOf('top-bar')).toBeLessThan(html.indexOf('Settings'));
  });

  // Welcome shows under the 'today' name, so it stands in for both.
  it('gives the today screen no bar', () => {
    const html = renderToString(
      <ScreenFrame name="today">{<h1>Welcome to Ripple</h1>}</ScreenFrame>,
    );
    expect(html).not.toMatch(BAR);
    expect(html).toContain('Welcome to Ripple');
  });

  it('keeps the bar in the leaving copy while the screen slides out', () => {
    const html = renderToString(
      <ScreenLayers
        animate
        screens={{
          key: 'today',
          node: layer('today', <h1>Today</h1>),
          depth: 0,
          visit: 2,
          leaving: { key: 'settings', node: layer('settings', settings), direction: 'back' },
        }}
      />,
    );
    const leaving = /<div\b[^>]*class="screen screen-out--back"[\s\S]*$/.exec(html)?.[0] ?? '';
    const current = html.slice(0, html.length - leaving.length);
    expect(leaving).toMatch(BAR);
    expect(current).not.toMatch(BAR);
  });
});
