import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import { parse, values } from '../design/testReading';
import { buttons, byClass, classes, elements, inside, text } from '../today/testVnodes';
import { ImportView } from './ImportScreen';

// Acceptance, plan step 2. request.md:132 "Import centred like the rest"; request.md:134 "The only
// left-aligned screen … Choose a file is full width here and nowhere else"; request.md:135 "Milestone
// 2 gives one of each" (one alignment, one button width); request.md:136 Settings and Backup are
// full-width (align-items: stretch) cards with full-width buttons. Reading: decisions.md line 2.
// Classes (import-card, inline-alert, btn--block): plan step 2.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
type Props = Parameters<typeof ImportView>[0];
const view = (overrides: Partial<Props> = {}): ComponentChildren =>
  ImportView({
    ...{ installed: true, state: { status: 'idle' } },
    ...{
      onPick: () => {},
      onPaste: () => {},
      onAddDeck: () => {},
      onArchive: () => {},
      onRetry: () => {},
      onDone: () => {},
    },
    ...overrides,
  });
const cardHolding = (tree: ComponentChildren, match: (t: string) => boolean) =>
  byClass(tree, 'import-card').find((c) => match(text(c)));
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b).trim() === label)!;

describe('Import layout matches the other screens', () => {
  // request.md:135-136; plan step 2: .import joins the shared screen rule and the stretch rule
  it('puts .import in the shared screen rule with .stats and in the stretch rule', () => {
    const shared = APP.find(
      (r) => r.selectors.includes('.import') && r.selectors.includes('.stats'),
    );
    expect(shared?.body).toMatch(/display:\s*flex/);
    expect(values(APP, '.import', 'align-items')).toContain('stretch');
    // no rule of its own with a different gap or alignment, so titles don't jump between screens
    expect(values(APP, '.import', 'gap')).toEqual(values(APP, '.settings', 'gap'));
    expect(values(APP, '.import', 'text-align')).toEqual(values(APP, '.settings', 'text-align'));
  });

  // plan step 2: idle is a card holding the columns line, the tab note and a block picker
  it('shows the columns line, the browser-tab note and a full-width picker in one card', () => {
    const tree = view({ installed: false });
    const card = cardHolding(tree, (t) => /front and back columns/.test(t));
    expect(card && classes(card)).toContain('card');
    const inCard = elements(card!.props.children);
    const picker = inCard.find((el) => el.type === 'label');
    expect(text(picker)).toMatch(/Choose a file/);
    expect(classes(picker!)).toContain('btn--block');
    expect(inCard.some((el) => classes(el).includes('file-picker__note'))).toBe(true);
  });

  // plan step 2: error as p.inline-alert[role=alert] and Try again btn--block, in an import-card
  it('shows an error as an inline alert with a full-width Try again in a card', () => {
    const tree = view({ state: { status: 'error', message: 'Could not read the file.' } });
    const [alert] = byClass(tree, 'inline-alert');
    expect(alert?.type).toBe('p');
    expect(alert.props.role).toBe('alert');
    expect(text(alert)).toBe('Could not read the file.');
    const card = byClass(tree, 'import-card').find((c) => inside(c, alert));
    const retry = button(tree, 'Try again');
    expect(card && inside(card, retry)).toBe(true);
    expect(classes(retry)).toContain('btn--block');
  });

  // request.md:135 one button width; plan step 2: Done btn--ghost btn--block after the cards,
  // still disabled while busy
  it.each([false, true])('Done is a full-width ghost button after the cards (busy: %s)', (busy) => {
    const tree = view({ busy });
    const done = button(tree, 'Done');
    expect(classes(done)).toEqual(expect.arrayContaining(['btn--ghost', 'btn--block']));
    expect(Boolean(done.props.disabled)).toBe(busy);
    expect(byClass(tree, 'import-card').some((c) => inside(c, done))).toBe(false);
    const all = elements(tree);
    expect(all.indexOf(done)).toBeGreaterThan(all.indexOf(byClass(tree, 'import-card')[0]));
  });
});
