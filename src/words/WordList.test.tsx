import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text } from '../today/testVnodes';
import { WordListView } from './WordList';

const PERRO: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: true, createdAt: 5 },
};
const noop = () => {};

describe('Undo after Archive word', () => {
  // The toast mounts already filled when the form closes, which iOS may not announce; focus lands
  // on Undo, so its name says which word.
  it('is named for the archived word', () => {
    const view = WordListView({
      ...{ cards: [PERRO], day: undefined, now: 0, query: '', onQuery: noop },
      ...{ toast: { kind: 'archived', key: PERRO.key }, onEdit: noop, onUndo: noop },
      ...{ onUnarchive: noop, onBack: noop, onDecks: noop }, // onDecks: M10 8.2a
    });
    const undo = buttons(view).find((b) => text(b).trim() === 'Undo');
    expect((undo?.props as Record<string, unknown>)['aria-label']).toBe('Undo archiving "perro"');
  });
});
