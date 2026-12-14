import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ScreenLayers, ScreenTransition } from './ScreenTransition';
import type { Screens } from './screenLayers';

// Sources: request.md:22 ("smooth transitions"), request.md:82 ("Keep ... accessibility (focus
// moves, VoiceOver labels)"), request.md:99 (plan item: "outgoing layer inert + aria-hidden ...
// focus scoped to incoming"), request.md:100 ("directional screen transitions with exit");
// plan.md Step 1. Assumed export: ScreenLayers({ screens, animate }: { screens: Screens;
// animate: boolean }), the stateless markup ScreenTransition renders; ScreenTransition gains
// `depth: number`.

const current = <h1 id="stats-title">Stats</h1>;
const old = <h1 id="today-title">Today</h1>;
const forward: Screens = {
  key: 'stats',
  node: current,
  depth: 1,
  visit: 1,
  leaving: { key: 'today', node: old, direction: 'forward' },
};
const back: Screens = {
  key: 'today',
  node: old,
  depth: 0,
  visit: 2,
  leaving: { key: 'stats', node: current, direction: 'back' },
};
const settled: Screens = { key: 'stats', node: current, depth: 1, visit: 1 };

/** Each wrapper div directly holding a screen heading: [opening tag, heading id]. */
const wrappers = (html: string): [string, string][] =>
  [...html.matchAll(/(<div\b[^>]*>)\s*<h1 id="([\w-]+)"/g)].map(([, tag, id]) => [tag, id]);

describe('ScreenLayers', () => {
  it('wraps the layers in a .screens container', () => {
    const html = renderToString(<ScreenLayers screens={forward} animate />);
    expect(html).toMatch(/^<div\b[^>]*class="[^"]*\bscreens\b[^"]*"/);
  });

  // request.md:82 "VoiceOver labels": the live screen comes first so ids resolve to it.
  it('renders the current screen first, then the leaving one', () => {
    const html = renderToString(<ScreenLayers screens={forward} animate />);
    expect(wrappers(html).map(([, id]) => id)).toEqual(['stats-title', 'today-title']);
  });

  // request.md:99 "outgoing layer inert + aria-hidden".
  it('marks only the leaving wrapper inert and aria-hidden', () => {
    const [[currentTag], [leavingTag]] = wrappers(
      renderToString(<ScreenLayers screens={forward} animate />),
    );
    expect(leavingTag).toMatch(/\binert\b/);
    expect(leavingTag).toMatch(/aria-hidden="true"/);
    expect(currentTag).not.toMatch(/\binert\b|aria-hidden/);
  });

  // request.md:100 "directional ... with exit".
  it('slides forward: current in, leaving out, both forward', () => {
    const [[currentTag], [leavingTag]] = wrappers(
      renderToString(<ScreenLayers screens={forward} animate />),
    );
    expect(currentTag).toMatch(/class="[^"]*\bscreen-in--forward\b/);
    expect(leavingTag).toMatch(/class="[^"]*\bscreen-out--forward\b/);
  });

  it('slides back: current in, leaving out, both back', () => {
    const [[currentTag], [leavingTag]] = wrappers(
      renderToString(<ScreenLayers screens={back} animate />),
    );
    expect(currentTag).toMatch(/class="[^"]*\bscreen-in--back\b/);
    expect(leavingTag).toMatch(/class="[^"]*\bscreen-out--back\b/);
  });

  it('renders one still wrapper once nothing is leaving', () => {
    const html = renderToString(<ScreenLayers screens={settled} animate />);
    const found = wrappers(html);
    expect(found.map(([, id]) => id)).toEqual(['stats-title']);
    expect(html).not.toMatch(/screen-in--|screen-out--|\binert\b|aria-hidden/);
  });

  it('gives the current screen no enter class when animate is false', () => {
    const [[currentTag]] = wrappers(
      renderToString(<ScreenLayers screens={forward} animate={false} />),
    );
    expect(currentTag).not.toMatch(/screen-in--/);
  });

  // The old rise class stays for the answer panels only (plan.md Assumptions).
  it('no longer uses the .screen-enter rise on screens', () => {
    expect(renderToString(<ScreenLayers screens={forward} animate />)).not.toMatch(/screen-enter/);
  });
});

describe('ScreenTransition first render', () => {
  // plan.md Step 1: the launch shows the first screen still.
  it('shows the screen still inside .screens, with nothing leaving', () => {
    const html = renderToString(
      <ScreenTransition screenKey="today" depth={0}>
        <h1 id="today-title">Today</h1>
      </ScreenTransition>,
    );
    expect(html).toMatch(/class="[^"]*\bscreens\b/);
    expect(wrappers(html).map(([, id]) => id)).toEqual(['today-title']);
    expect(html).not.toMatch(/screen-in--|screen-out--|screen-enter|\binert\b|aria-hidden/);
  });
});
