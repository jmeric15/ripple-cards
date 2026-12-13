import type { StoredCard } from '../storage/db';
import { boardDone, type MatchStep, type Tile } from './matching';

interface MatchBoardViewProps {
  fronts: StoredCard[];
  /** The same cards in the back column's (shuffled) order. */
  backs: StoredCard[];
  matched: string[];
  selected?: Tile;
  last?: MatchStep['last'];
  /** Another board follows (else the button continues to the flip-card end). */
  more?: boolean;
  onTap: (tile: Tile) => void;
  onNext: () => void;
}

const STATUS = { match: 'Matched!', miss: 'Not a pair — try again' };

/** A matching board: fronts beside their shuffled backs, then Next board once every pair is found. */
export function MatchBoardView({
  fronts,
  backs,
  matched,
  selected,
  last,
  more = true,
  onTap,
  onNext,
}: MatchBoardViewProps) {
  const column = (side: Tile['side'], cards: StoredCard[]) => (
    <div class="match__column">
      {cards.map((card) => {
        const done = matched.includes(card.key);
        return (
          <button
            key={card.key}
            type="button"
            class={`match__tile${done ? ' match__tile--done' : ''}`}
            aria-pressed={selected?.side === side && selected.key === card.key}
            // aria-disabled, not disabled: a disabled button drops keyboard and VoiceOver focus.
            aria-disabled={done}
            onClick={() => onTap({ side, key: card.key })}
          >
            {side === 'front' ? card.front : card.back}
            {done && (
              <>
                {' '}
                <span aria-hidden="true">✓</span>
                <span class="visually-hidden"> (matched)</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
  return (
    <div class="card match">
      <p class="muted">Tap a word, then its match.</p>
      <div class="match__board">
        {column('front', fronts)}
        {column('back', backs)}
      </div>
      {/* Always present, so iOS announces the line when it changes. */}
      <p role="status">{last ? STATUS[last] : ''}</p>
      {boardDone({ board: fronts.map((card) => card.key), matched }) && (
        <button type="button" class="btn" onClick={onNext}>
          {more ? 'Next board' : 'Continue'}
        </button>
      )}
    </div>
  );
}
