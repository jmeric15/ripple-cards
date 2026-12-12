import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

// Sources: plan.md Step 3 ("a home section above the showcase: Pip, "N cards" and an "Import
// cards" button"; test list: "App renders the "Import cards" button").
describe('home section', () => {
  it('renders an Import cards button above the showcase', () => {
    const html = renderToString(<App />);
    const button = /<button\b[^>]*>\s*Import cards\s*<\/button>/i.exec(html);
    expect(button).not.toBeNull();
    expect(button!.index).toBeLessThan(html.indexOf('aria-label="Showcase screen"'));
  });
});
