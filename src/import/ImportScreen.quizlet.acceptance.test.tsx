import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ImportView } from './ImportScreen';

// Acceptance, 17.3 plan v1 Step 2 (Paste's hint); lands with Step 2. request.md:16 "Also check
// that a real Quizlet export imports, and fix it if not." Rendered as
// ImportScreen.paste.acceptance.test.tsx renders it.
const noop = () => {};
const render = () =>
  renderToString(
    <ImportView
      installed
      state={{ status: 'idle' }}
      onPick={noop}
      onPaste={noop}
      onAddDeck={noop}
      onArchive={noop}
      onRetry={noop}
      onDone={noop}
    />,
  );
const HINT = 'Put a dash, =, : or a tab between the word and its meaning.';
// plan Step 2, quoted
const QUIZLET_HINT = 'From Quizlet: Export → keep Tab and New line → Copy text, then paste here.';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mutedLine = (text: string) =>
  new RegExp(`<p\\b[^>]*class="[^"]*\\bmuted\\b[^"]*"[^>]*>\\s*${escape(text)}\\s*</p>`);

describe('Import screen: Paste a list, the Quizlet hint', () => {
  // plan Step 2 "a second muted line under the existing one"; plan Tests "Paste card shows the
  // Quizlet hint"
  it('shows the Quizlet steps as a muted line under the separators hint, in the Paste card', () => {
    const html = render();
    const hint = html.search(mutedLine(HINT));
    const quizlet = html.search(mutedLine(QUIZLET_HINT));
    expect(hint).toBeGreaterThan(-1);
    expect(quizlet).toBeGreaterThan(hint);
    expect(html.indexOf('Add cards')).toBeGreaterThan(quizlet);
  });
});
