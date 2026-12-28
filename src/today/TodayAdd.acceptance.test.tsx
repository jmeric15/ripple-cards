import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, iconOf, byClass, classes, text } from './testVnodes';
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
const navButtons = (state: TodayState) => buttons(byClass(TodayView(props(state)), 'today-links'));

describe('Add a word on Today', () => {
  // plan.md:53 "a tile ... first in `.today-nav`, shown with and without cards". M7 T1.3: with
  // active cards it is the shortcut "Add" (plus icon) under the rows; with none, still the first tile.
  it('is the first tile with no cards', () => {
    const [first] = navButtons(ready([]));
    expect(text(first).trim()).toBe('Add a word');
    expect(classes(first as never)).toContain('today-links__link');
  });

  it('is the shortcut "Add", with the plus icon, with cards, and calls onAddWord', () => {
    const onAddWord = vi.fn();
    const add = buttons(
      byClass(TodayView(props(ready([ONE]), { onAddWord })), 'today-shortcuts'),
    )[1];
    expect(text(add).trim()).toBe('Add');
    expect(iconOf(add.props.children)).toBe('plus');
    add.props.onClick?.();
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
