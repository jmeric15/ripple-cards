import { options, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Stepper } from '../design/Stepper';
import { buttons, byClass, elements, text, type ElementNode } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, saveSettings, type Settings } from './settings';
import { SettingsScreen, SettingsView } from './SettingsScreen';

// Acceptance, plan step 2 (plan.md:20-22) and "After plan round 1" N1 (plan.md:35). request.md:3
// "A round size setting (for example 5, 8 or 12)".
const KEY = 'ripple.settings';
const LABEL = 'Cards per round'; // plan.md:21
const HINT = 'Every card due today still gets its turn.'; // plan.md:21
const fakeStore = (raw?: string) => {
  const map = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const read = (stored: unknown) => readSettings(fakeStore(JSON.stringify(stored)));

describe('Settings.roundSize (plan.md:20)', () => {
  // plan.md:20 "default 8"
  it('defaults to 8', () => {
    expect(DEFAULT_SETTINGS.roundSize).toBe(8);
    expect(readSettings(fakeStore()).roundSize).toBe(8);
    expect(readSettings(fakeStore('not json')).roundSize).toBe(8);
  });

  // plan.md:35 N1 "an old stored object without roundSize reads as 8", other fields kept
  it('reads an old stored object without roundSize as 8, keeping its other fields', () => {
    expect(read({ newPerDay: 3, accentsMustMatch: true, sound: true })).toEqual({
      newPerDay: 3,
      accentsMustMatch: true,
      sound: true,
      roundSize: 8,
    });
  });

  // plan.md:20 "integer 5–12": the ends and a middle value are kept
  it.each([5, 6, 8, 12])('keeps a stored %i', (roundSize) => {
    expect(read({ roundSize }).roundSize).toBe(roundSize);
  });

  // plan.md:20 "invalid stored → default"
  it.each([4, 13, 0, -5, 7.5, '8', null, true, {}])('reads a stored %j as 8', (roundSize) => {
    expect(read({ roundSize }).roundSize).toBe(8);
  });

  // an invalid roundSize leaves the other fields alone (each field is checked on its own)
  it('an invalid roundSize keeps the valid fields', () => {
    expect(read({ newPerDay: 0, accentsMustMatch: true, sound: false, roundSize: 13 })).toEqual({
      newPerDay: 0,
      accentsMustMatch: true,
      sound: false,
      roundSize: 8,
    });
  });

  it.each([5, 12])('reads back a saved roundSize of %i', (roundSize) => {
    const store = fakeStore();
    const settings: Settings = { newPerDay: 7, accentsMustMatch: false, sound: false, roundSize };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
  });
});

// The Stepper vnode itself (elements() expands components, losing their props).
type AnyNode = VNode<Record<string, unknown> & { children?: ComponentChildren }>;
const findStepper = (node: ComponentChildren, label: string): AnyNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findStepper(child, label);
      if (hit) return hit;
    }
    return undefined;
  }
  const vnode = node as AnyNode;
  if ((vnode.type as unknown) === Stepper && vnode.props.labelledBy === label) return vnode;
  if (typeof vnode.type === 'function') {
    return findStepper((vnode.type as (p: object) => ComponentChildren)(vnode.props), label);
  }
  return findStepper(vnode.props.children, label);
};
const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const view = (settings: Settings) => {
  const onChange = vi.fn();
  const tree = SettingsView({ settings, onChange, onBack: () => {} });
  const row = byClass(tree, 'settings-row').find((r) => text(r).includes(LABEL));
  return { tree, row, onChange };
};
// The id of the row's visible label, which the Stepper must be labelled by.
const labelIdIn = (row: ElementNode) =>
  elements(row).find((el) => el.type === 'span' && text(el) === LABEL)?.props.id as string;

describe('the "Cards per round" row (plan.md:20-22)', () => {
  const SETTINGS: Settings = { ...DEFAULT_SETTINGS, newPerDay: 10, roundSize: 8 };

  // plan.md:21 a "Cards per round" row with its hint
  it('is a settings row with the label and hint', () => {
    const { row } = view(SETTINGS);
    expect(row?.type).toBe('li');
    expect(text(row)).toContain(HINT);
  });

  // plan.md:21 "Stepper (5–12)", bound to settings.roundSize and labelled by the row's label
  it.each([5, 8, 12])('a Stepper from 5 to 12 showing %i', (roundSize) => {
    const { row } = view({ ...SETTINGS, roundSize });
    const id = labelIdIn(row!);
    expect(id).toBeTruthy();
    const stepper = findStepper(row, id);
    expect(stepper).toBeDefined();
    expect([attr(stepper!, 'min'), attr(stepper!, 'max'), attr(stepper!, 'value')]).toEqual([
      5,
      12,
      roundSize,
    ]);
    expect(text(row)).toContain(String(roundSize));
  });

  // plan.md:22 "Stepper bounds": the end buttons are dimmed at 5 and 12
  it.each([
    [5, 'Decrease', true],
    [5, 'Increase', false],
    [12, 'Increase', true],
    [12, 'Decrease', false],
  ])('at %i, %s is aria-disabled %s', (roundSize, label, disabled) => {
    const { row } = view({ ...SETTINGS, roundSize });
    const button = buttons(row).find((b) => attr(b, 'aria-label') === label)!;
    expect(attr(button, 'aria-disabled')).toBe(disabled);
  });

  // plan.md:22 "onChange": a tap changes only roundSize, one step; a tap at an end does nothing
  it.each([
    [8, 'Increase', [[{ roundSize: 9 }]]],
    [8, 'Decrease', [[{ roundSize: 7 }]]],
    [5, 'Decrease', []],
    [12, 'Increase', []],
  ])('from %i, %s calls onChange with %j', (roundSize, label, calls) => {
    const settings = { ...SETTINGS, roundSize };
    const { row, onChange } = view(settings);
    buttons(row)
      .find((b) => attr(b, 'aria-label') === label)
      ?.props.onClick?.();
    expect(onChange.mock.calls).toEqual(
      (calls as [{ roundSize: number }][]).map(([c]) => [{ ...settings, ...c }]),
    );
  });

  // the other Stepper still changes only newPerDay
  it('the new-cards Stepper leaves roundSize alone', () => {
    const settings = { ...SETTINGS, roundSize: 5 };
    const { tree, onChange } = view(settings);
    const newRow = byClass(tree, 'settings-row').find((r) => text(r).includes('New cards per day'));
    buttons(newRow)
      .find((b) => attr(b, 'aria-label') === 'Increase')
      ?.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[{ ...settings, newPerDay: 11 }]]);
  });
});

describe('SettingsScreen saves roundSize (plan.md:22 "onChange saves")', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const screen = (stored?: Partial<Settings>) => {
    const store = fakeStore(stored && JSON.stringify({ ...DEFAULT_SETTINGS, ...stored }));
    vi.stubGlobal('localStorage', store);
    let captured: { settings: Settings; onChange: (s: Settings) => void } | undefined;
    const previous = options.vnode;
    options.vnode = (vnode: VNode) => {
      if (vnode.type === SettingsView) captured = vnode.props as unknown as typeof captured;
      previous?.(vnode);
    };
    try {
      renderToString(<SettingsScreen onBack={() => {}} />);
    } finally {
      options.vnode = previous;
    }
    return { ...captured!, store };
  };

  it('shows the stored roundSize and saves a change', () => {
    const { settings, onChange, store } = screen({ roundSize: 12 });
    expect(settings.roundSize).toBe(12);
    onChange({ ...settings, roundSize: 5 });
    expect(JSON.parse(store.map.get(KEY) ?? '{}').roundSize).toBe(5);
    expect(readSettings(store).roundSize).toBe(5);
  });
});
