import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { screenFor, TodayView } from '../today/TodayScreen';
import type { StoredCard } from '../storage/db';
import type { TodayState } from '../today/todayActions';
import { buttons, text } from '../today/testVnodes';
import { SettingsView } from './SettingsScreen';

// Sources: plan.md "Screen" (48–56), step 4 (74–81).
type Handler = (event: object) => void;
type El = VNode<{ children?: ComponentChildren; onChange?: Handler; onInput?: Handler }>;
// The first element of `type` in a tree, calling function components (as testVnodes does).
const find = (node: ComponentChildren, type: string): El | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => find(n, type)).find(Boolean);
  const el = node as El;
  if (typeof el.type === 'function') return find((el.type as (p: object) => El)(el.props), type);
  return el.type === type ? el : find(el.props.children, type);
};
// Fires a control's change handler with both event targets set, whichever the view reads.
const fire = (el: El | undefined, target: object) =>
  (el?.props.onChange ?? el?.props.onInput)?.({ target, currentTarget: target });
const click = (tree: ComponentChildren, label: string) =>
  buttons(tree)
    .find((b) => text(b).trim() === label)
    ?.props.onClick?.();
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('SettingsView', () => {
  // plan.md:51–53, 76–77: a select of 0…50 showing the stored value, the checkbox state, the notes
  it.each([
    [7, true],
    [0, false],
  ])('shows newPerDay %i and accentsMustMatch %s', (newPerDay, accentsMustMatch) => {
    const settings = { newPerDay, accentsMustMatch };
    const page = renderToString(
      <SettingsView settings={settings} onChange={vi.fn()} onBack={vi.fn()} />,
    );
    const options = [...page.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)];
    expect(options.map(([, , label]) => label.trim())).toEqual(
      Array.from({ length: 51 }, (_, n) => String(n)),
    );
    const selected = options.filter(([, attrs]) => /\bselected\b/.test(attrs));
    expect(selected.map(([, , label]) => label.trim())).toEqual([String(newPerDay)]);
    expect(/<input\b[^>]*\bchecked\b/.test(page)).toBe(accentsMustMatch);
    expect(shown(page)).toMatch(
      /New cards per day.*Applies when the next day's cards are set\..*Accents must match.*Off: cafe counts as café\./,
    );
  });

  // plan.md:54, 77–78: saves on every change (literals); Back returns to Today
  it('reports each change as whole settings, and goes back', () => {
    const [onChange, onBack] = [vi.fn(), vi.fn()];
    const settings = { newPerDay: 10, accentsMustMatch: false };
    const tree = SettingsView({ settings, onChange, onBack });
    fire(find(tree, 'select'), { value: '3' });
    fire(find(tree, 'input'), { checked: true });
    expect(onChange.mock.calls).toEqual([
      [{ newPerDay: 3, accentsMustMatch: false }],
      [{ newPerDay: 10, accentsMustMatch: true }],
    ]);
    click(tree, 'Back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('reaching Settings', () => {
  const card: StoredCard = {
    key: 'a',
    front: 'a',
    back: 'a',
    tags: [],
    archived: false,
    createdAt: 1,
  };
  const ready = (cards: StoredCard[]): TodayState => ({
    status: 'ready',
    day: undefined,
    cards,
    streak: 0,
  });

  // plan.md:49, 79: a "Settings" button on Today, always shown
  it.each([[[]], [[card]]])('Today with cards %j has a Settings button', (cards) => {
    const [noop, onSettings] = [() => {}, vi.fn()];
    const tree = TodayView({
      ...{ state: ready(cards), onStart: noop, onImport: noop, onStats: noop, onRetry: noop },
      ...{ backupDue: false, onBackup: noop, onSettings },
    });
    click(tree, 'Settings');
    expect(onSettings).toHaveBeenCalledTimes(1);
  });

  // plan.md:48–49, 79–80: settings routes in any state, like import
  const error: TodayState = { status: 'error', message: 'x' };
  it.each([undefined, error, ready([]), ready([card])])('routes settings (%#)', (state) => {
    expect(screenFor({ screen: 'settings' } as never, state).name).toBe('settings');
  });
});
