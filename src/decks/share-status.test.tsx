import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text, type ElementNode } from '../today/testVnodes';
import { deckShared, listFocus, type ListView } from '../words/words';
import { DecksView } from './DecksScreen';

type Props = Parameters<typeof DecksView>[0];
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const CARDS = [card('uno', { deck: 'Spanish' }), card('viejo', { deck: 'Old', archived: true })];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop, onShare: noop },
  ...over,
});
const status = (p: Props) =>
  /role="status">([^<]*)</.exec(renderToString(<DecksView {...p} />))?.[1];

describe('Share as CSV on the Decks screen', () => {
  it('has no button for a deck whose words are all archived', () => {
    const labels = buttons(DecksView(props())).map((b) => (b as ElementNode).props['aria-label']);
    expect(labels).toContain('Share Spanish as CSV');
    expect(labels).not.toContain('Share Old as CSV');
    expect(buttons(DecksView(props())).filter((b) => text(b) === 'Share as CSV')).toHaveLength(1);
  });

  it('says what happened, a share outranking the last pause and rename', () => {
    const lastPause = { kind: 'toggle', deck: 'Spanish' } as const;
    expect(status(props({ lastPause, paused: ['Spanish'] }))).toBe('Paused Spanish.');
    const shared = { deck: 'Spanish', how: 'shared' } as const;
    expect(status(props({ lastPause, shared }))).toBe('Shared Spanish.');
    const renamed = { from: 'Old', to: 'Older' };
    expect(status(props({ renamed, shared }))).toBe('Shared Spanish.');
    const downloaded = { deck: 'Spanish', how: 'downloaded' } as const;
    expect(status(props({ shared: downloaded }))).toBe('Saved Spanish.csv to Downloads.');
  });
});

describe('deckShared', () => {
  const open: ListView = {
    decks: { draft: '', renamed: { from: 'a', to: 'b' }, lastPause: { kind: 'all' } },
  };

  it('a save replaces the rename on the status line and keeps focus where it was', () => {
    const after = deckShared(open, 'Spanish', { status: 'saved', how: 'shared' });
    expect(after.decks).toMatchObject({ shared: { deck: 'Spanish', how: 'shared' } });
    expect(after.decks?.renamed).toBeUndefined();
    expect(listFocus(after)).toEqual(listFocus(open));
  });

  it('a closed share sheet or an error clears an earlier share line', () => {
    const shared = deckShared(open, 'Spanish', { status: 'saved', how: 'downloaded' });
    expect(deckShared(shared, 'Spanish', { status: 'cancelled' }).decks?.shared).toBeUndefined();
    const error = { status: 'error', message: 'x' } as const;
    expect(deckShared(shared, 'Spanish', error).decks?.shared).toBeUndefined();
  });

  it('does nothing once the Decks screen has been left', () => {
    expect(deckShared({}, 'Spanish', { status: 'saved', how: 'shared' })).toEqual({});
  });
});
