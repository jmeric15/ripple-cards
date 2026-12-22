import type { ComponentChildren, VNode } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, byClass, classes, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan step 3 (plan.md:51-57 "Today"). request.md:192 "a stranger can start using
// Ripple without a card file"; request.md:231 "A card form".
const noop = () => {};
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: undefined,
  cards,
  streak: 0,
});
type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, over: Partial<Props> = {}): Props => ({
  ...{ state, onStart: noop, onImport: noop, onStats: noop, onBackup: noop },
  ...{ backupDue: false, onSettings: noop, onRetry: noop },
  ...over,
});
const ONE = { key: 'a', front: 'a', back: 'b', tags: [], archived: false, createdAt: 1 };
const navButtons = (state: TodayState) => buttons(byClass(TodayView(props(state)), 'today-nav'));
// 6.6b: the icon sits inside the tile's colour square, so look one level down too.
const iconOf = (node: ComponentChildren): string | undefined => {
  const kids = [node].flat(Infinity as 1) as ComponentChildren[];
  for (const c of kids) {
    if (typeof c !== 'object' || c === null || !('props' in c)) continue;
    const v = c as VNode<{ name?: string; children?: ComponentChildren }>;
    const found = v.props.name ?? iconOf(v.props.children);
    if (found) return found;
  }
  return undefined;
};

describe('Add a word on Today', () => {
  // plan.md:53 "a tile with the `plus` icon, first in `.today-nav`, shown with and without cards"
  it.each([
    ['no cards', ready([])],
    ['cards', ready([ONE])],
  ])('is the first tile, with the plus icon, with %s', (_, state) => {
    const [first] = navButtons(state);
    expect(text(first).trim()).toBe('Add a word');
    expect(classes(first as never)).toContain('btn--tile');
    expect(iconOf(first.props.children)).toBe('plus');
  });

  // request.md:239 (Gate 1, answer 1) "The Add tile calls `onAddWord`"
  it('calls onAddWord when the tile is tapped', () => {
    const onAddWord = vi.fn();
    const nav = byClass(TodayView(props(ready([ONE]), { onAddWord })), 'today-nav');
    buttons(nav)
      .find((b) => text(b).trim() === 'Add a word')
      ?.props.onClick?.();
    expect(onAddWord).toHaveBeenCalledTimes(1);
  });

  // plan.md:52 "`Mode` gains `{ screen: 'add' }`"; request.md:240 (Gate 1, answer 2) "returns
  // `{ name: 'add' }` whatever Today's state (loading, error or ready)"
  it.each([
    ['loading', undefined],
    ['error', { status: 'error', message: 'disk full' } as TodayState],
    ['ready, no cards', ready([])],
    ['ready, with cards', ready([ONE])],
  ])("maps the 'add' mode to { name: 'add' } while %s", (_, state) => {
    expect(screenFor({ screen: 'add' } as never, state)).toEqual({ name: 'add' });
  });
});
