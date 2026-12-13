import { h, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { expect, it, vi } from 'vitest';
import { RestoreSection } from '../backup/RestoreSection';
import { ImportView } from '../import/ImportScreen';
import { FilePicker } from './FilePicker';

// Sources: plan.md:59-71 (import and restore allowed in a browser tab, under the note; the shared
// FilePicker({ label, accept, onPick, disabled? }); Importing… while busy), :88-92 (step 4).
const NOTE =
  'Ripple is open in a browser tab, so what you import or restore here stays in this browser, ' +
  'which may clear it if the site goes unused for a while. The installed app (Add to Home Screen) keeps its own.';
const shown = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const PICKER = /<input\b[^>]*type="file"[^>]*>/;
const importView = (installed: boolean, busy = false) =>
  renderToString(h(ImportView, { installed, busy, state: { status: 'idle' } } as never));
const restore = (installed: boolean, status = 'idle') =>
  renderToString(
    h(RestoreSection, { installed, restore: { status, message: 'Bad file' } } as never),
  );

// plan.md:59-68, 88-90 a browser tab: the note above the picker, no "Safari"; installed: no note
it.each([
  ['ImportView', importView, '.csv,.tsv,.txt'],
  ['RestoreSection', restore, '.json,application/json'],
  ['RestoreSection invalid', (on: boolean) => restore(on, 'invalid'), '.json,application/json'],
])('%s in a browser tab', (_, view, accept) => {
  const tab = view(false);
  expect(shown(tab)).toContain(NOTE);
  expect(shown(tab)).not.toContain('Safari');
  expect(PICKER.exec(tab)?.[0]).toContain(`accept="${accept}`);
  expect(tab.indexOf('browser tab')).toBeLessThan(tab.search(PICKER));
  expect(view(true)).toMatch(PICKER);
  expect(view(true)).not.toContain('browser tab');
  expect(tab).not.toContain('role="note"'); // Gate 1 answer 5: a plain card
});

// Gate 1 answer 4: the note shows only where a picker shows
it('RestoreSection checking in a tab: no picker, no note', () => {
  expect(restore(false, 'checking')).not.toMatch(PICKER);
  expect(restore(false, 'checking')).not.toContain('browser tab');
});

// plan.md:70-71 ImportScreen: busy → disabled, "Importing…"
it('ImportView disables the picker while importing', () => {
  expect(shown(importView(true, true))).toContain('Importing…');
  expect(PICKER.exec(importView(true, true))?.[0]).toMatch(/\bdisabled\b/);
});

type Node = VNode<{ type?: string; onChange?: (e: Event) => void; children?: ComponentChildren }>;
const fileInput = (node: ComponentChildren): Node | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(fileInput).find(Boolean);
  const { props } = node as Node;
  return props.type === 'file' ? (node as Node) : fileInput(props.children);
};

// plan.md:69-70, 90-91 FilePicker shows its label and accept list, clears the value (so the same
// file can be picked again) and calls onPick with the file; no file → no call
it.each([
  ['a file', [new File(['x'], 'cards.csv')]],
  ['no file', []],
])('FilePicker with %s', (_, files) => {
  const onPick = vi.fn();
  const props = { label: 'Choose a file', accept: '.csv', onPick };
  expect(shown(renderToString(h(FilePicker, props)))).toContain('Choose a file');
  const off = renderToString(h(FilePicker, { ...props, disabled: true })).match(PICKER)?.[0];
  expect(off).toMatch(/accept=".csv"/);
  expect(off).toMatch(/\bdisabled\b/);
  const input = { files, value: 'C:\\fakepath\\cards.csv' };
  const event = { currentTarget: input, target: input } as unknown as Event;
  fileInput(FilePicker(props))?.props.onChange?.(event);
  expect(input.value).toBe('');
  expect(onPick.mock.calls).toEqual(files.length ? [[files[0]]] : []);
});
