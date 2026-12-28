import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { buttons, iconOf, byClass, classes, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan step 5 ("### 5. Today: the Word list tile"). request.md "This PR": "Reached from
// Today."
const noop = () => {};
const card = (front: string, archived: boolean): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived, createdAt: 1 },
});
const DAY: DayRecord = { day: '2026-12-22', reviews: [], newCards: [], answered: {} };
const ready = (cards: StoredCard[], day: DayRecord | undefined = undefined): TodayState => ({
  status: 'ready',
  day,
  cards,
  streak: 0,
});
type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, over: Partial<Props> = {}): Props => ({
  ...{ state, onStart: noop, onImport: noop, onStats: noop, onBackup: noop },
  ...{ backupDue: false, onSettings: noop, onRetry: noop },
  ...over,
});
const navButtons = (state: TodayState, over: Partial<Props> = {}) =>
  buttons(byClass(TodayView(props(state, over)), 'today-links'));
const ACTIVE = [card('perro', false), card('gato', true)];
const ARCHIVED = [card('perro', true), card('gato', true)];

describe('the Word list tile (plan step 5)', () => {
  // "shown whenever there's any card, including when all are archived". M7 T1.3: with active
  // cards it is the shortcut "Words" (cards icon) under the rows; with every card archived, a tile.
  it('is the shortcut "Words", with the cards icon, with active cards, and calls onWords', () => {
    const onWords = vi.fn();
    const row = byClass(
      TodayView(props(ready(ACTIVE), { onWords } as Partial<Props>)),
      'today-shortcuts',
    );
    const [words] = buttons(row);
    expect(text(words).trim()).toBe('Words');
    expect(iconOf(words.props.children)).toBe('cards');
    words.props.onClick?.();
    expect(onWords).toHaveBeenCalledTimes(1);
  });

  it('is the second tile with every card archived, and calls onWords', () => {
    const onWords = vi.fn();
    const [first, second] = navButtons(ready(ARCHIVED), { onWords } as Partial<Props>);
    expect(text(first).trim()).toBe('Add a word');
    expect(text(second).trim()).toBe('Word list');
    expect(classes(second as never)).toContain('today-links__link');
    second.props.onClick?.();
    expect(onWords).toHaveBeenCalledTimes(1);
  });

  it('is not shown with no cards', () => {
    expect(navButtons(ready([])).map((b) => text(b).trim())).not.toContain('Word list');
  });
});

describe("the 'words' mode (plan step 5)", () => {
  // "`screenFor` returns `{ name: 'words', cards, day }` when ready"
  it.each([
    ['a day', DAY],
    ['no day (every card archived)', undefined],
  ])('maps to the Word list with the cards and %s', (_, day) => {
    const state = ready(ARCHIVED, day);
    expect(screenFor({ screen: 'words' } as never, state)).toEqual({
      name: 'words',
      cards: ARCHIVED,
      day,
    });
  });

  // As Stats does without a loaded day: the checklist shows instead
  it.each([
    ['loading', undefined],
    ['an error', { status: 'error', message: 'disk full' } as TodayState],
  ])('falls back to Today while %s', (_, state) => {
    expect(screenFor({ screen: 'words' } as never, state).name).toBe('today');
  });
});

describe('every card archived (plan step 5)', () => {
  it('points at the Word list', () => {
    const page = text(TodayView(props(ready(ARCHIVED))));
    expect(page).toContain(
      'All your cards are archived. Bring some back from the Word list, or paste a list or import a file.',
    );
  });
});
