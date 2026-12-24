import type { Outcome } from '../schedule/scheduler';
import type { Cue } from '../sound/sound';
import { backSide } from '../cards/reverse';
import type { CardSide, StoredCard, WrongPick } from '../storage/db';
import { sameKey, seededRandom, shuffle } from './choice';
import { answer, pendingReasks, type Session } from './session';

/** The most pairs on one board; the project plan asks for 4–5. */
export const BOARD_MAX = 5;
/** The fewest pairs on a board, and so the fewest cards a matching round needs. */
export const MATCH_MIN = 4;

export interface Tile {
  side: CardSide;
  key: string;
}

/** One board in play: its card keys, the cards matched so far, and the tile waiting for a partner. */
export interface MatchStep {
  board: string[];
  matched: string[];
  selected?: Tile;
  last?: 'match' | 'miss';
  /** The two tiles of the last attempt, if it missed: they shake once and stay red until the next tap. */
  missed?: Tile[];
}

/**
 * The tone for a tap, from what the tap itself did: a miss always makes a new `missed`, a new match
 * grows `matched`; a selection, or a tap on a matched tile that keeps an old miss, plays none.
 */
export function tapCue(before: MatchStep, after: MatchStep): Cue | undefined {
  if (after.missed !== undefined && after.missed !== before.missed) return 'wrong';
  if (after.matched.length > before.matched.length) return 'right';
  return undefined;
}

/** A tap's effect: the new step, plus a first try to save, or a card to ask at the end instead. */
export type TapResult =
  | { step: MatchStep }
  | { step: MatchStep; answer: { key: string; outcome: Outcome; picked?: WrongPick } }
  | { step: MatchStep; defer: string };

/** The runner's state while a matching round plays; `deferred` cards wait for the flip-card end. */
export interface RunnerState {
  session: Session;
  step: MatchStep;
  deferred: string[];
}

const firstPass = (session: Session, key: string) =>
  session.pending.some((item) => item.card.key === key && !item.reask);

/**
 * The next board: up to BOARD_MAX first-pass cards not deferred, topped up to MATCH_MIN with the
 * round's other cards (done ones, then ones awaiting a re-ask), which match but never score.
 * Empty when no such first-pass card is left.
 */
export function nextBoard(
  session: Session,
  roundCards: StoredCard[],
  deferred: string[],
): string[] {
  // A staged round's earlier stages aren't on the board; a one-stage round's items carry no game.
  const scoring = session.pending
    .filter((item) => !item.reask && (item.game ?? 'matching') === 'matching')
    .filter((item) => !deferred.includes(item.card.key))
    .map((item) => item.card.key)
    .slice(0, BOARD_MAX);
  if (scoring.length === 0 || scoring.length >= MATCH_MIN) return scoring;
  const pending = new Set(session.pending.map((item) => item.card.key));
  const reasked = new Set(pendingReasks(session));
  const keys = roundCards.map((card) => card.key);
  const done = keys.filter((key) => !pending.has(key));
  const awaiting = keys.filter((key) => reasked.has(key));
  return [...scoring, ...done, ...awaiting].slice(0, MATCH_MIN);
}

/** Another board follows this one (else the round's re-asks finish as flip cards). */
export function hasNextBoard(session: Session, roundCards: StoredCard[], deferred: string[]) {
  return nextBoard(session, roundCards, deferred).length > 0;
}

/** The back column's order: shuffled, but the same on every render of this board today. */
export function backOrder(board: string[], dayKey: string): string[] {
  return shuffle(board, seededRandom(`${dayKey}|${board.join(' ')}`));
}

/** Every pair on the board is matched. */
export const boardDone = ({ board, matched }: Pick<MatchStep, 'board' | 'matched'>) =>
  board.every((key) => matched.includes(key));

/**
 * Taps a tile. A tap on the other side from the selected tile is an attempt for the front's card:
 * its first try is saved at once (right or wrong), later tries don't count, and a match that
 * couldn't have failed is asked at the end as a flip card rather than scored free.
 */
export function tapTile(
  step: MatchStep,
  session: Session,
  cards: StoredCard[],
  tile: Tile,
): TapResult {
  if (step.matched.includes(tile.key)) return { step };
  const { selected } = step;
  if (!selected || selected.side === tile.side) {
    const again = selected?.key === tile.key;
    return { step: { ...step, selected: again ? undefined : tile, missed: undefined } };
  }
  const [front, back] = tile.side === 'front' ? [tile.key, selected.key] : [selected.key, tile.key];
  const shownBack = (key: string) => cards.find((card) => card.key === key)?.back ?? '';
  const backOf = (key: string) => sameKey(shownBack(key));
  const scores = firstPass(session, front);
  if (backOf(back) !== backOf(front)) {
    const missed: MatchStep = {
      ...step,
      selected: undefined,
      last: 'miss',
      missed: [selected, tile],
    };
    const picked = { side: backSide(back), text: shownBack(back) };
    return scores
      ? { step: missed, answer: { key: front, outcome: 'wrong', picked } }
      : { step: missed };
  }
  const open = step.board.filter((key) => !step.matched.includes(key));
  // Free: misses on fillers and missed cards cost nothing, so if every open scoring card's back
  // matches F's, F can be found by elimination.
  const forced = open
    .filter((key) => key === front || firstPass(session, key))
    .every((key) => backOf(key) === backOf(front));
  const matched: MatchStep = {
    ...step,
    selected: undefined,
    last: 'match',
    missed: undefined,
    matched: [...step.matched, front],
  };
  if (!scores) return { step: matched };
  return forced
    ? { step: matched, defer: front }
    : { step: matched, answer: { key: front, outcome: 'recognised' } };
}

/** The runner's state after a tap; an answer applies only once it has saved. */
export function applyTapResult(
  state: RunnerState,
  result: TapResult,
  saved?: boolean,
): RunnerState {
  if ('answer' in result) {
    if (!saved) return state;
    const { key, outcome } = result.answer;
    return { ...state, step: result.step, session: answer(state.session, outcome, key).session };
  }
  if ('defer' in result) {
    return { ...state, step: result.step, deferred: [...state.deferred, result.defer] };
  }
  return { ...state, step: result.step };
}
