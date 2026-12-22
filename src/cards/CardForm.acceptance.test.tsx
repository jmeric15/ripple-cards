import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { buttons, elements, text } from '../today/testVnodes';
import { stylesheets } from '../today/fixtures';
import { CardFormView } from './CardForm';

// Acceptance, plan step 2 (plan.md:30-49 "The form"). request.md:231 "A card form with front, back,
// example and notes."
const noop = () => {};
type Props = Parameters<typeof CardFormView>[0];
// plan.md:33 `fields`: all four, as strings (named as saveCard's CardFields)
const FIELDS = { front: 'perro', back: 'dog', example: 'Mi perro', notes: 'masc.' };
const props = (over: Partial<Props> = {}): Props => ({
  ...{ heading: 'Add a word', fields: FIELDS, onField: noop, onSave: noop, onCancel: noop },
  ...{ busy: false },
  ...over,
});
const html = (over: Partial<Props> = {}) => renderToString(<CardFormView {...props(over)} />);
const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const tags = (page: string, name: string) =>
  [...page.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(([tag]) => tag);
/** The input or textarea tag a visible label names: wrapped by it, or pointed at by `for`. */
const controlFor = (page: string, label: string) => {
  const labels = [...page.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/g)];
  const found = labels.find(([, , inner]) => strip(inner).trim().startsWith(label));
  if (!found) return undefined;
  const wrapped = /<(input|textarea)\b[^>]*>/.exec(found[2])?.[0];
  if (wrapped) return wrapped;
  const id = /\bfor="([^"]+)"/.exec(found[1])?.[1];
  return [...tags(page, 'input'), ...tags(page, 'textarea')].find((t) => t.includes(`id="${id}"`));
};
const buttonTag = (page: string, label: string) =>
  [...page.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].find(
    ([, , inner]) => strip(inner).trim() === label,
  )?.[1];
const LABELS = [
  ['Word', 'front'],
  ['Meaning', 'back'],
  ['Example', 'example'],
  ['Notes', 'notes'],
] as const;

describe('card form fields', () => {
  // plan.md:32 heading "Add a word" or "Edit word"
  it.each(['Add a word', 'Edit word'])('shows the heading %j', (heading) => {
    expect(strip(html({ heading }))).toContain(heading);
  });

  // request.md:242 (Gate 1, answer 4) `<h2 class="screen-title" data-focus="screen" tabIndex={-1}>`
  it('titles the screen with a focusable h2.screen-title', () => {
    const h2 = /<h2\b([^>]*)>([\s\S]*?)<\/h2>/.exec(html({ heading: 'Edit word' }));
    expect(strip(h2?.[2] ?? '').trim()).toBe('Edit word');
    expect(h2?.[1]).toMatch(/class="[^"]*\bscreen-title\b/);
    expect(h2?.[1]).toMatch(/data-focus="screen"/);
    expect(h2?.[1]).toMatch(/tabindex="-1"/i);
  });

  // plan.md:39 "each with a visible label"; plan.md:33 the fields' values
  it.each(LABELS)('labels %s and shows its value', (label, name) => {
    const control = controlFor(html(), label);
    expect(control, `${label} control`).toBeDefined();
    const shown = control!.startsWith('<textarea')
      ? html().includes(`>${FIELDS[name]}</textarea>`)
      : control!.includes(`value="${FIELDS[name]}"`);
    expect(shown).toBe(true);
  });

  // plan.md:40 Word and Meaning: aria-required, no auto-capital, autocorrect or spellcheck
  it.each(['Word', 'Meaning'])('%s is a required input with no autocorrection', (label) => {
    const control = controlFor(html(), label) ?? '';
    expect(control).toMatch(/^<input\b/);
    for (const attr of ['aria-required="true"', 'autocapitalize="off"', 'autocorrect="off"'])
      expect(control).toContain(attr);
    expect(control).toContain('spellcheck="false"');
  });

  // plan.md:41 Example is an <input>; Notes is a 3-row textarea
  it('makes Example an input and Notes a 3-row textarea', () => {
    expect(controlFor(html(), 'Example')).toMatch(/^<input\b/);
    expect(controlFor(html(), 'Notes')).toMatch(/^<textarea\b[^>]*\brows="3"/);
  });

  // plan.md:42 "All use 20 px text: `.paste-text`'s rule, shared as `.field-input`"
  it('gives all four the 20 px .field-input class', () => {
    for (const [label] of LABELS)
      expect(controlFor(html(), label), label).toMatch(/class="[^"]*\bfield-input\b/);
    const { outside } = splitReducedMotion(stylesheets());
    const rule = decls(parse(outside), (sel) => sel.includes('.field-input'));
    expect(rule.some(([p, v]) => p === 'font-size' && v.trim() === 'var(--text-lg)')).toBe(true);
  });

  // plan.md:34 onField(name, value); request.md:241 (Gate 1, answer 3) "Inputs use `onInput`"
  it('reports a typed value through onField', () => {
    const onField = vi.fn();
    const word = elements(CardFormView(props({ onField }))).find(
      (el) => el.type === 'input' && el.props.value === FIELDS.front,
    );
    const handler = word?.props.onInput as (e: unknown) => void;
    const target = { value: 'gato' };
    handler({ currentTarget: target, target });
    expect(onField).toHaveBeenCalledWith('front', 'gato');
  });
});

describe('card form saving', () => {
  // plan.md:37 the <form> has noValidate
  it('turns off the browser validation', () => {
    expect(tags(html(), 'form')[0]).toMatch(/\bnovalidate\b/);
  });

  // plan.md:38 "Its `onSubmit` calls `preventDefault()`, then `onSave`"
  it('submit prevents the page load, then saves', () => {
    const onSave = vi.fn();
    const form = elements(CardFormView(props({ onSave }))).find((el) => el.type === 'form');
    const preventDefault = vi.fn();
    (form?.props.onSubmit as (e: unknown) => void)({ preventDefault });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(preventDefault.mock.invocationCallOrder[0]).toBeLessThan(
      onSave.mock.invocationCallOrder[0],
    );
  });

  // plan.md:44 Save: primary, block, a submit button; plan.md:45 Cancel: ghost
  it('offers a primary block Save submit and a ghost Cancel', () => {
    const save = buttonTag(html(), 'Save') ?? '';
    expect(save).toMatch(/type="submit"/);
    expect(save).toMatch(/class="[^"]*\bbtn--block\b/);
    expect(save).not.toMatch(/btn--(secondary|ghost)/);
    expect(buttonTag(html(), 'Cancel')).toMatch(/class="[^"]*\bbtn--ghost\b/);
  });

  // plan.md:34 onCancel
  it('Cancel calls onCancel', () => {
    const onCancel = vi.fn();
    const cancel = buttons(CardFormView(props({ onCancel }))).find(
      (b) => text(b).trim() === 'Cancel',
    );
    cancel?.props.onClick?.();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  // plan.md:46 "Both are disabled while busy"
  it('disables Save and Cancel while busy', () => {
    const page = html({ busy: true });
    expect(buttonTag(page, 'Save')).toMatch(/\bdisabled\b/);
    expect(buttonTag(page, 'Cancel')).toMatch(/\bdisabled\b/);
    expect(buttonTag(html(), 'Save')).not.toMatch(/\bdisabled\b/);
  });

  // plan.md:47 "An error shows in an `inline-alert` (`role="alert"`) above Save"; message from
  // plan.md:22
  it('shows an error in an alert above Save', () => {
    const page = html({ error: 'Type the word.' });
    const alert = /<(\w+)\b[^>]*class="[^"]*\binline-alert\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/.exec(
      page,
    );
    expect(alert?.[0]).toMatch(/role="alert"/);
    expect(strip(alert?.[2] ?? '').trim()).toBe('Type the word.');
    expect(page.indexOf(alert?.[0] ?? '\0')).toBeLessThan(page.search(/>\s*Save\s*<\/button>/));
    expect(html()).not.toMatch(/\binline-alert\b/);
  });
});
