import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

// Sources: plan.md Step 3 ("<TodayScreen /> replaces <Home />"; "the Today screen (loading state)
// renders above the showcase toggle"; "The showcase stays until 7c"). Home and its "Import cards"
// button are gone; TodayView's own Import button isn't shown while loading (plan Step 2).
describe('Today screen in the app', () => {
  it('renders the Today loading state above the showcase toggle, with no home section', () => {
    const html = renderToString(<App />);
    const loading = html.indexOf('Loading…');
    expect(loading).toBeGreaterThan(-1);
    expect(html.indexOf('Loading…', loading + 1)).toBe(-1);
    expect(loading).toBeLessThan(html.indexOf('aria-label="Showcase screen"'));
    expect(html).not.toMatch(/<button\b[^>]*>\s*Import cards\s*<\/button>/);
  });
});
