import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text } from './testVnodes';
import { submittedText, TypeCardView } from './TypeCardView';

// Sources: plan.md Step 3 (props; before: the front, a form with a labelled input and its
// attributes, a "Check" submit button, empty submits too; submittedText calls preventDefault and
// blurs; after: readOnly, role="status" texts, "You typed: {text}" when not right, example,
// notes, Next, screen-enter); request.md "type the back".
const BASE = { key: 'k', tags: [], archived: false, createdAt: 1 };
const CARD: StoredCard = { ...BASE, front: 'gato', back: 'cat', example: 'El gato duerme.' };
type Props = Parameters<typeof TypeCardView>[0];
type Typed = NonNullable<Props['typed']>;
const props = (overrides: Partial<Props>): Props => ({
  ...{ card: { ...CARD, notes: 'masculine noun' }, onSubmit: () => {}, onNext: () => {} },
  ...overrides,
});
const html = (o: Partial<Props>) => renderToString(<TypeCardView {...props(o)} />);
const shown = (o: Partial<Props>) => text(TypeCardView(props(o)));
const status = (o: Partial<Props>) =>
  /<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/
    .exec(html(o))?.[1]
    .replace(/<[^>]*>/g, '')
    .trim();
const next = (o: Partial<Props>) =>
  buttons(TypeCardView(props(o))).find((b) => /Next/.test(text(b)));

// The form's vnode, to call its onSubmit as the browser would.
type FormNode = VNode<{ onSubmit?: (e: Event) => void; children?: ComponentChildren }>;
const findForm = (node: ComponentChildren): FormNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(findForm).find(Boolean);
  const vnode = node as FormNode;
  return vnode.type === 'form' ? vnode : findForm(vnode.props.children);
};

// A submit event from a form holding one input, however the helper reaches it: currentTarget or
// target, elements[0], elements.namedItem(…), elements.<name>, or querySelector.
const submitEvent = (value: string) => {
  const input = { value, blur: vi.fn() };
  const elements = new Proxy([input], {
    get: (list, key) =>
      key === 'namedItem' || key === 'item' ? () => input : (Reflect.get(list, key) ?? input),
  });
  const form = { elements, querySelector: () => input };
  const event = { preventDefault: vi.fn(), currentTarget: form, target: form };
  return { event: event as unknown as Event, input, preventDefault: event.preventDefault };
};

describe('TypeCardView before an answer', () => {
  it('shows the front, a labelled input with its keyboard attributes and a Check button', () => {
    const page = html({});
    expect(shown({})).toContain('gato');
    expect(page).toMatch(/<form/);
    const input = /<input[^>]*>/.exec(page)?.[0] ?? '';
    expect(/<label/.test(page) || /aria-label(ledby)?="[^"]+"/.test(input)).toBe(true);
    for (const off of ['autocomplete', 'autocapitalize', 'autocorrect'])
      expect(input).toContain(`${off}="off"`);
    expect(input).toContain('spellcheck="false"');
    expect(input).toMatch(/enterkeyhint="done"/i);
    expect(input).not.toMatch(/readonly/i);
    const check = buttons(TypeCardView(props({}))).find((b) => /Check/.test(text(b)));
    expect(check?.props).not.toMatchObject({ type: 'button' }); // a submit button
    expect(status({})).toBe('');
    expect(next({})).toBeUndefined();
    expect(shown({})).not.toMatch(/El gato duerme|masculine noun|Correct|Not quite|You typed/);
    expect(page).not.toContain('screen-enter');
  });

  // plan Step 3: submit calls onSubmit with the input's value, empty too; submittedText "calls
  // event.preventDefault() … and blurs the input"
  it.each(['huose', ''])('submitting %j calls onSubmit with it, without reloading', (value) => {
    const onSubmit = vi.fn();
    const { event, input, preventDefault } = submitEvent(value);
    findForm(TypeCardView(props({ onSubmit })))?.props.onSubmit?.(event);
    expect(onSubmit.mock.calls).toEqual([[value]]);
    expect([preventDefault.mock.calls.length, input.blur.mock.calls.length]).toEqual([1, 1]);
    expect(submittedText(submitEvent(value).event)).toBe(value);
  });
});

describe('TypeCardView after an answer', () => {
  it.each([
    ['right', 'Correct!', false],
    ['typo', 'Almost — the answer is cat', true],
    ['wrong', 'Not quite — the answer is cat', true],
  ] as const)('%s: the status line, read-only input and details', (result, line, echo) => {
    const typed: Typed = { text: 'caat', result };
    expect(status({ typed })).toBe(line);
    expect(/<input[^>]*>/.exec(html({ typed }))?.[0]).toMatch(/readonly/i);
    expect(shown({ typed }).includes('You typed: caat')).toBe(echo);
    expect(shown({ typed })).toMatch(/El gato duerme\..*masculine noun/);
    expect(html({ typed })).toContain('screen-enter');
  });

  // plan Step 3: "Next" (onNext), only after an answer
  it('Next calls onNext, and does not submit again', () => {
    const [onNext, onSubmit] = [vi.fn(), vi.fn()];
    next({ typed: { text: 'cat', result: 'right' }, onNext, onSubmit })?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
