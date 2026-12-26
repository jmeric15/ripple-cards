import { CardPicture } from '../cards/CardPicture';
import type { LevelRise } from '../schedule/stage';
import { questionFront, questionLine } from './questionFront';
import type { StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { STAGE_LINES } from './rounds';
import { builtText, type Puzzle, type PuzzleSlot } from './unscramble';
import { wordDetails } from './wordDetails';

interface UnscrambleViewProps {
  card: StoredCard;
  puzzle: Puzzle;
  /** Tile indices in slot order: the answer built so far. */
  placed: number[];
  /** Set once Check is tapped: there is one check. */
  result?: 'right' | 'wrong';
  onPlace: (tile: number) => void;
  /** A filled tile slot tapped: its tile goes back to the tray. */
  onRemove: (slot: number) => void;
  onCheck: () => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  /** A miss on a stuck word, counting this miss (STUCK_LAPSES): its number, for the panel's note and Fix this word. */
  stuckMiss?: number;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
  /** The word's picture (an object URL): under the meaning to build from, not in the panel. */
  picture?: string;
}

/** A slot with its index among the tile slots (fixed text has none). */
type Numbered = { slot: PuzzleSlot; tile?: number };

/** The slots in words: a fixed space ends a word, so the row wraps only between words. */
function words(slots: PuzzleSlot[]): Numbered[][] {
  const groups: Numbered[][] = [[]];
  let tile = 0;
  for (const slot of slots) {
    if ('fixed' in slot && /^\s+$/u.test(slot.fixed)) groups.push([]);
    else groups[groups.length - 1].push({ slot, tile: 'tile' in slot ? tile++ : undefined });
  }
  return groups.filter((group) => group.length > 0);
}

/**
 * A Spell the word card: the meaning, the slots to fill with the word's letters, the tray of tiles,
 * Check, then the panel. For Sentence builder the tiles are the example's words, with the word and
 * then its meaning shown.
 */
export function UnscrambleView(props: UnscrambleViewProps) {
  const { card, puzzle, placed, result, onPlace, onRemove, onCheck } = props;
  const full = placed.length === puzzle.letters.length;
  const state = result ? ` unscramble__slots--${result}` : '';
  const shake = result === 'wrong' ? ' motion-shake' : '';
  const tileName = puzzle.words ? 'Word' : 'Letter';
  const slotView = ({ slot, tile }: Numbered, i: number) => {
    if ('fixed' in slot) {
      return (
        <span key={i} class="unscramble__fixed">
          {slot.fixed}
        </span>
      );
    }
    const letter = tile !== undefined && tile < placed.length ? puzzle.tiles[placed[tile]] : '';
    if (!letter) return <span key={i} class="unscramble__slot" aria-hidden="true" />;
    return (
      <button
        key={i}
        type="button"
        class="unscramble__slot unscramble__slot--filled motion-pop"
        aria-label={`Remove ${letter}`}
        // aria-disabled, not disabled: a disabled button drops VoiceOver focus.
        aria-disabled={result !== undefined}
        onClick={() => result === undefined && onRemove(tile!)}
      >
        {letter}
      </button>
    );
  };
  return (
    <>
      <div class={puzzle.words ? 'card unscramble unscramble--words' : 'card unscramble'}>
        {puzzle.words ? (
          <>
            {questionFront(card)}
            <p>{card.back}</p>
          </>
        ) : (
          questionLine(card.back)
        )}
        <CardPicture url={props.picture} meaning={card.back} />
        <p class="muted">{STAGE_LINES[puzzle.words ? 'sentence' : 'unscramble']}</p>
        <div class={`unscramble__slots${state}${shake}`}>
          {words(puzzle.slots).map((word, w) => (
            <span key={w} class="unscramble__word">
              {word.map(slotView)}
            </span>
          ))}
        </div>
        {/* Always present, so iOS announces the word as it grows. */}
        <p class="visually-hidden" role="status">
          {`Your answer so far: ${builtText(puzzle, placed)}`}
        </p>
        <div class="unscramble__tray">
          {puzzle.tiles.map((letter, tile) => {
            const used = placed.includes(tile);
            return (
              <button
                key={tile}
                type="button"
                class="unscramble__tile"
                // The round moves focus to the first tile left after each tap (or to Check), since
                // a tile placed is disabled and would drop VoiceOver's focus.
                data-focus={used ? undefined : 'tile'}
                aria-label={`${tileName} ${letter}`}
                aria-hidden={used || undefined}
                disabled={used}
                aria-disabled={result !== undefined}
                onClick={() => result === undefined && onPlace(tile)}
              >
                {letter}
              </button>
            );
          })}
        </div>
        {full && !result && (
          <button type="button" class="btn btn--block" data-focus="check" onClick={onCheck}>
            Check
          </button>
        )}
      </div>
      <AnswerPanel
        result={
          result && {
            tone: result,
            status: result === 'right' ? 'Correct!' : `Not quite — the answer is ${puzzle.answer}`,
          }
        }
        levelUp={props.levelUp}
        stuckMiss={props.stuckMiss}
        onNext={props.onNext}
        onHold={props.onHold}
        onEdit={props.onEdit}
      >
        {/* A sentence's miss already quotes the example. */}
        {wordDetails(card, undefined, !puzzle.words)}
      </AnswerPanel>
    </>
  );
}
