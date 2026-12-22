import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ImportView } from './ImportScreen';

// Acceptance, plan step 5 (plan.md:66-72). request.md:192 "a stranger can start using Ripple
// without a card file"; request.md:194 "5.1 Paste a list".
const noop = () => {};
type Props = Parameters<typeof ImportView>[0];
const render = (props: Partial<Props> = {}) =>
  renderToString(
    <ImportView
      {...{ installed: true, state: { status: 'idle' } as const }}
      {...{
        onPick: noop,
        onPaste: noop,
        onAddDeck: noop,
        onArchive: noop,
        onRetry: noop,
        onDone: noop,
      }}
      {...props}
    />,
  );
const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const buttonTagFor = (html: string, label: string) =>
  [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(
    ([, , inner]) => textOf(inner).trim() === label,
  )?.[1];

describe('Import screen: Paste a list', () => {
  // plan.md:67-68 a card headed by an h3 "Paste a list"; first, before the file picker
  // (decisions.md: Today's Paste a list button leads here)
  it('shows a Paste a list card before the file picker card', () => {
    const html = render();
    const heading = html.search(/<h3\b[^>]*>\s*Paste a list\s*<\/h3>/);
    expect(heading).toBeGreaterThan(-1);
    expect(html.search(/type="file"/)).toBeGreaterThan(heading);
  });

  // plan.md:69 a textarea with the visible label "One word per line" and two example lines
  it('has a labelled textarea with two example lines as its placeholder', () => {
    const html = render();
    const textarea = /<textarea\b[^>]*>/.exec(html)?.[0] ?? '';
    expect(textarea).not.toBe('');
    expect(textarea).toMatch(/placeholder="perro – dog(\n|&#10;)gato – cat"/);
    const label = /<label\b[^>]*>([\s\S]*?)<\/label>/g;
    const labels = [...html.matchAll(label)].map(([whole]) => whole);
    const forArea = labels.find((l) => textOf(l).includes('One word per line'));
    expect(forArea).toBeDefined();
    const id = /\bid="([^"]+)"/.exec(textarea)?.[1];
    // a label wrapping the textarea, or one pointing at it by id
    expect(forArea!.includes('<textarea') || (id && forArea!.includes(`for="${id}"`))).toBeTruthy();
  });

  // plan.md:70 the hint
  it('explains the separators', () => {
    expect(textOf(render())).toContain(
      'Put a dash, =, : or a tab between the word and its meaning.',
    );
  });

  // plan.md:71 Add cards: primary, block, disabled while the textarea is blank
  it('offers a full-width primary Add cards button, disabled while blank', () => {
    const attrs = buttonTagFor(render(), 'Add cards') ?? '';
    expect(attrs).toMatch(/class="[^"]*\bbtn--block\b/);
    expect(attrs).not.toMatch(/btn--(secondary|ghost)/);
    expect(attrs).toMatch(/\bdisabled\b/);
  });

  // plan.md:71 reads "Adding…" and stays disabled while busy
  it('reads Adding… while busy', () => {
    const attrs = buttonTagFor(render({ busy: true }), 'Adding…');
    expect(attrs).toMatch(/\bdisabled\b/);
  });

  // request.md:233 (Gate 1, answer 4) one busy flag: both the file picker and Add cards disabled
  it('disables both the file picker and Add cards while busy', () => {
    const html = render({ busy: true });
    expect(/<input\b[^>]*type="file"[^>]*>/.exec(html)?.[0]).toMatch(/\bdisabled\b/);
    const paste = buttonTagFor(html, 'Add cards') ?? buttonTagFor(html, 'Adding…');
    expect(paste).toMatch(/\bdisabled\b/);
  });
});

// request.md:230 (Gate 1, answer 1) the done state carries `source: 'file' | 'paste'`; plan.md:73
const DONE_EMPTY = { summary: null, skipped: [], duplicates: [], fallback: false };
const doneFrom = (source: 'file' | 'paste') =>
  ({ status: 'done', result: DONE_EMPTY, source }) as unknown as Props['state'];

describe('Import screen after a paste', () => {
  it.each([
    ['paste', 'No cards found in what you pasted.', 'No cards found in this file.'],
    ['file', 'No cards found in this file.', 'No cards found in what you pasted.'],
  ] as const)('with no cards from a %s, says %j', (source, shown, hidden) => {
    const text = textOf(render({ state: doneFrom(source) }));
    expect(text).toContain(shown);
    expect(text).not.toContain(hidden);
  });

  // request.md:234 (Gate 1, answer 5) the report replaces both cards; Done returns to Today
  it('shows the report instead of the file picker and the paste card', () => {
    const result = { ...DONE_EMPTY, summary: { added: 2, updated: 0, unchanged: 0, missing: [] } };
    const state = { status: 'done', result, source: 'paste' } as unknown as Props['state'];
    const html = render({ state });
    expect(textOf(html)).toMatch(/Added/);
    expect(html).not.toMatch(/<textarea\b/);
    expect(html).not.toMatch(/type="file"/);
    expect(html).not.toMatch(/<h3\b[^>]*>\s*Paste a list/);
    expect(buttonTagFor(html, 'Done')).toBeDefined();
  });
});
