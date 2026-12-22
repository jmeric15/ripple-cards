import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan step 6 (plan.md:77-84). request.md:192 "a stranger can start using Ripple
// without a card file".
const card = (key: string, archived: boolean): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
});
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: undefined,
  cards,
  streak: 0,
});
type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, overrides: Partial<Props> = {}): Props => ({
  ...{ state, onStart: noop, onImport: noop, onStats: noop, onBackup: noop },
  ...{ backupDue: false, onSettings: noop, onRetry: noop },
  ...overrides,
});
const noop = () => {};
const shown = (state: TodayState) =>
  renderToString(<TodayView {...props(state)} />)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
const labelled = (state: TodayState, label: string, overrides: Partial<Props> = {}) =>
  buttons(TodayView(props(state, overrides))).filter((b) => text(b).trim() === label);
const EMPTY = ready([]);

describe('Today with no cards', () => {
  // plan.md:79-80 the message and the note
  it('asks for some words and points to pasting', () => {
    const page = shown(EMPTY);
    expect(page).toContain('Add some words to start');
    expect(page).toContain('Paste a list of words, pick a starter deck, or import a card file.');
    expect(page).not.toContain('Import a card file to start');
  });

  // plan.md:81, 83 a primary Paste a list button that calls the existing onImport
  it('has a primary Paste a list button that opens the Import screen', () => {
    const onImport = vi.fn();
    const [paste] = labelled(EMPTY, 'Paste a list', { onImport });
    expect(paste).toBeDefined();
    expect(String((paste.props as { class?: string }).class)).not.toMatch(/btn--(secondary|ghost)/);
    paste.props.onClick?.();
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  // plan.md:84 the all-archived message
  it('says how to add more when every card is archived', () => {
    expect(shown(ready([card('a', true), card('b', true)]))).toContain(
      'All your cards are archived. Bring some back from the Word list, or paste a list or import a file.',
    );
  });
});
