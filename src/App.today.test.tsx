import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

// Sources: PR 7b plan Step 3 ("<TodayScreen /> replaces <Home />"); the showcase it sat above went in
// 7c. Home and its "Import cards" button are gone; TodayView's own Import button isn't shown while
// loading (7b plan Step 2).
describe('Today screen in the app', () => {
  it('renders the Today loading state, with no home section', () => {
    const html = renderToString(<App />);
    // The status line is empty until loading has been slow (LOADING_DELAY_MS).
    expect(html.match(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/g)).toHaveLength(1);
    expect(html).not.toContain('Loading…');
    expect(html).not.toMatch(/<button\b[^>]*>\s*Import cards\s*<\/button>/);
  });
});
