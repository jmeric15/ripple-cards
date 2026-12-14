import type { ComponentChildren } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { screenFor, TodayView } from '../today/TodayScreen';
import type { StoredCard } from '../storage/db';
import type { TodayState } from '../today/todayActions';
import { buttons, text } from '../today/testVnodes';

// Sources: plan.md "Screen" (48–56), step 4 (74–81). The view's own tests: settings-list.test.tsx.
const click = (tree: ComponentChildren, label: string) =>
  buttons(tree)
    .find((b) => text(b).trim() === label)
    ?.props.onClick?.();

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
