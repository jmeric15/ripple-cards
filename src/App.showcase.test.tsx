import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

const html = renderToString(<App />);
const withClass = (name: string) =>
  [...html.matchAll(/class="([^"]*)"/g)].filter(([, c]) => c.split(/\s+/).includes(name));

// request.md:69 "The placeholder page becomes a small style showcase that shows all of these".
// Only the first demo screen renders server-side; the ring's screen is a local check.
describe('style showcase', () => {
  // request.md:66 "button ... styles": the three button kinds are on show.
  it('shows at least three styled buttons', () => {
    expect(withClass('btn').length).toBeGreaterThanOrEqual(3);
  });

  // request.md:66 "card styles".
  it('shows a card', () => {
    expect(withClass('card').length).toBeGreaterThanOrEqual(1);
  });

  // request.md:68 "smooth screen transitions": the showcase screen sits in the transition.
  it('wraps the current demo screen in the screen transition', () => {
    expect(withClass('screen-enter').length).toBe(2); // the Today screen's and the demo's
  });
});
