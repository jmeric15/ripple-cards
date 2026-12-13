import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

// Sources: PR 7b plan Step 3 ("<TodayScreen /> replaces <Home />"); the showcase it sat above went in
// 7c. Home and its "Import cards" button are gone; TodayView's own Import button isn't shown while
// loading (7b plan Step 2).
describe('Today screen in the app', () => {
  it('renders the Today loading state, with no home section', () => {
    const html = renderToString(<App />);
    const loading = html.indexOf('Loading…');
    expect(loading).toBeGreaterThan(-1);
    expect(html.indexOf('Loading…', loading + 1)).toBe(-1);
    expect(html).not.toMatch(/<button\b[^>]*>\s*Import cards\s*<\/button>/);
  });
});
