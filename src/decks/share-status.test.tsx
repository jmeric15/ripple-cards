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
// 18.3: a share says the CSV holds words only.
const SHARED = 'Shared Spanish. The CSV holds words only; pictures stay on this phone.';
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ reverse: [], onReverse: noop }, // + M11 9.1e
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
    expect(status(props({ lastPause, shared }))).toBe(SHARED);
    const renamed = { from: 'Old', to: 'Older' };
    expect(status(props({ renamed, shared }))).toBe(SHARED);
    const downloaded = { deck: 'Spanish', how: 'downloaded' } as const;
    expect(status(props({ shared: downloaded }))).toBe(
      'Saved Spanish.csv to Downloads. The CSV holds words only; pictures stay on this phone.',
    );
  });
});

describe('deckShared', () => {
  const open: ListView = {
    decks: { draft: '', renamed: { from: 'a', to: 'b' }, lastPause: { kind: 'all' } },
  };

  const statusOf = (view: ListView) => status(props({ ...view.decks, paused: ['Spanish'] }));

  it('a save is the only line, and focus stays on that deck’s Share button', () => {
    const after = deckShared(open, 'Spanish', { status: 'saved', how: 'shared' });
    expect(statusOf(after)).toBe(SHARED);
    expect(listFocus(after).selector).toBe('[data-focus="share"][data-deck="Spanish"]');
  });

  it('a closed share sheet or an error leaves the line empty, with no older line back', () => {
    const paused: ListView = {
      decks: { draft: '', lastPause: { kind: 'toggle', deck: 'Spanish' } },
    };
    expect(statusOf(paused)).toBe('Paused Spanish.');
    const shared = deckShared(paused, 'French', { status: 'saved', how: 'downloaded' });
    expect(statusOf(deckShared(shared, 'French', { status: 'cancelled' }))).toBe('');
    const error = { status: 'error', message: 'x' } as const;
    expect(statusOf(deckShared(paused, 'French', error))).toBe('');
  });

  it('keeps an open rename open', () => {
    const renaming: ListView = { decks: { editing: 'Spanish', draft: 'Españ' } };
    const after = deckShared(renaming, 'French', { status: 'cancelled' });
    expect(after.decks).toMatchObject({ editing: 'Spanish', draft: 'Españ' });
  });

  it('does nothing once the Decks screen has been left', () => {
    expect(deckShared({}, 'Spanish', { status: 'saved', how: 'shared' })).toEqual({});
  });
});
