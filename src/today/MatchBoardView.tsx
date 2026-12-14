import type { StoredCard } from '../storage/db';
import { boardDone, type MatchStep, type Tile } from './matching';

interface MatchBoardViewProps {
  fronts: StoredCard[];
  /** The same cards in the back column's (shuffled) order. */
  backs: StoredCard[];
  matched: string[];
  selected?: Tile;
  last?: MatchStep['last'];
  /** The two tiles of a miss, which shake. */
  missed?: Tile[];
  onTap: (tile: Tile) => void;
  onNext: () => void;
  /** "Next board", or "Continue" when no board follows. */
  nextLabel: string;
}

const STATUS = { match: 'Matched!', miss: 'Not a pair — try again' };

/** A matching board: fronts beside their shuffled backs, then `nextLabel` once every pair is found. */
export function MatchBoardView({
  fronts,
  backs,
  matched,
  selected,
  last,
  missed = [],
  onTap,
  onNext,
  nextLabel,
}: MatchBoardViewProps) {
  // By side and key: a card's key is in both columns, and only the two tiles tapped shake.
  const miss = (side: Tile['side'], key: string) =>
    missed.some((tile) => tile.side === side && tile.key === key);
  const mark = (side: Tile['side'], key: string) => {
    if (matched.includes(key)) return ' match__tile--done motion-pop';
    return miss(side, key) ? ' match__tile--miss motion-shake' : '';
  };
  const column = (side: Tile['side'], cards: StoredCard[]) => (
    <div class="match__column">
      {cards.map((card, row) => {
        const done = matched.includes(card.key);
        return (
          // The slot rises in, row by row; the tile inside is free to pop or shake.
          <div key={card.key} class="match__slot" style={{ '--i': row }}>
            <button
              type="button"
              class={`match__tile${mark(side, card.key)}`}
              aria-pressed={selected?.side === side && selected.key === card.key}
              // aria-disabled, not disabled: a disabled button drops keyboard and VoiceOver focus.
              aria-disabled={done}
              onClick={() => onTap({ side, key: card.key })}
            >
              {side === 'front' ? card.front : card.back}
              {done && <span aria-hidden="true"> ✓</span>}
              {done && <span class="visually-hidden"> (matched)</span>}
            </button>
          </div>
        );
      })}
    </div>
  );
  return (
    <>
      <div class="card match">
        <p class="muted" data-focus="board" tabIndex={-1}>
          Tap a word, then its match.
        </p>
        <div class="match__board">
          {column('front', fronts)}
          {column('back', backs)}
        </div>
        {/* Always present, so iOS announces the line when it changes. */}
        <p role="status">{last ? STATUS[last] : ''}</p>
      </div>
      {boardDone({ board: fronts.map((card) => card.key), matched }) && (
        <div class="round-actions">
          <button type="button" class="btn btn--block" data-focus="next" onClick={onNext}>
            {nextLabel}
          </button>
        </div>
      )}
    </>
  );
}
