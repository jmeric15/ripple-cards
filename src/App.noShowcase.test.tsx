import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App } from './App';

const html = renderToString(<App />);
const button = (label: string) => new RegExp(`<button\\b[^>]*>\\s*${label}\\s*</button>`);

// plan.md Step 1: "the app renders no showcase toggle and none of the showcase's demo text";
// App renders `<main><TopBar /><TodayScreen /></main><UpdatePrompt />`; the bar holds the h1.
describe('app without the style showcase', () => {
  // plan.md Step 1: the showcase toggle and its Style/Progress/Pip buttons are deleted.
  it('renders no showcase toggle', () => {
    expect(html).not.toContain('aria-label="Showcase screen"');
    expect(html).not.toContain('aria-pressed');
    for (const name of ['Style', 'Progress', 'Pip']) expect(html).not.toMatch(button(name));
  });

  // plan.md Step 1: StyleScreen, ProgressScreen and PipScreen are deleted (demo text from App.tsx).
  it('renders none of the showcase demo text or controls', () => {
    for (const text of ['Type and buttons', 'Warm, rounded and playful', 'A card', 'Cards hold a'])
      expect(html).not.toContain(text);
    for (const label of ['Start', 'Practise', 'Later', '−', '\\+'])
      expect(html).not.toMatch(button(label));
    expect(html).not.toMatch(/<h2[^>]*>\s*(Progress|Pip)\s*<\/h2>/);
    expect(html).not.toContain('progress-ring');
    expect(html).not.toContain('pip-figure');
  });

  // plan.md Step 1 (App renders the heading and TodayScreen); request.md 7b Today screen.
  it('keeps the Ripple heading and the Today loading state', () => {
    expect(html).toMatch(/<h1[^>]*>(<img[^>]*>)?\s*Ripple\s*<\/h1>/);
    // The loading status line, empty until loading has been slow (LOADING_DELAY_MS).
    expect(html.match(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/g)).toHaveLength(1);
  });
});
