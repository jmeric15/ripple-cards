import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, text } from '../today/testVnodes';
import { DecksView } from './DecksScreen';

// Acceptance, plan step 4 (Decks screen button). request.md:56 "Decks screen: "Share as CSV" per
// deck". `onShare(deck)` is the plan's prop name (plan step 4 `shareDeck(deck)`; index.md).
type Props = Parameters<typeof DecksView>[0] & { onShare: (deck: string) => void };
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const CARDS = [card('uno', { deck: 'Spanish' }), card('mine'), card('un', { deck: 'French' })];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ cards: CARDS, draft: '', onRename: noop, onDraft: noop, onSave: noop, onCancel: noop },
  ...{ reverse: [], newPerDay: 10, onReverse: noop }, // + M11 9.1e
  ...{ onBack: noop, paused: [], onPause: noop, onOnly: noop, onAll: noop, onShare: noop },
  ...over,
});
const shareButtons = (p: Props) =>
  buttons(DecksView(p)).filter((b) => text(b).trim() === 'Share as CSV');

describe('Share as CSV on the Decks screen (plan step 4)', () => {
  // request.md:56 "Share as CSV" per deck
  it('shows a Share as CSV button for each deck', () => {
    expect(shareButtons(props())).toHaveLength(3);
    expect(renderToString(<DecksView {...props()} />)).toContain('Share as CSV');
  });

  // request.md:56 per deck: each button shares its own deck
  it("each button shares its row's deck", () => {
    const onShare = vi.fn();
    for (const button of shareButtons(props({ onShare }))) button.props.onClick?.();
    expect(onShare.mock.calls.map(([deck]) => deck).sort()).toEqual([
      'French',
      'My words',
      'Spanish',
    ]);
  });
});
