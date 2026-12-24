import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/** How far the card is dragged, either way, to answer. */
export const SWIPE_PX = 80;

/** A drag of `dx` px: right far enough says True, left False, less says nothing. */
export function swipeSaid(dx: number): boolean | undefined {
  if (dx >= SWIPE_PX) return true;
  if (dx <= -SWIPE_PX) return false;
  return undefined;
}

/** A finger on the card: on which card (turn), which pointer, where it started, how far it moved. */
interface Drag {
  turn: string;
  pointerId: number;
  startX: number;
  dx: number;
}

type PointerLike = { pointerId: number; clientX: number };

/** A swipe card's gesture, from useSwipe, for SwipeCard to render. */
export interface Swipe {
  /**
   * The card asked now, never repeated by its host (a word asked again is a new turn): a new turn is
   * a new card element, and a drag started on another turn is ignored until its finger lifts.
   */
  turn: string;
  /** How far the finger has the card, in px (0 when none). */
  dx: number;
  dragging: boolean;
  /** Answers (a swipe or a button), ending the drag first, even if the host then ignores it. */
  answer: (said: boolean) => void;
  handlers: {
    onPointerDown: (e: PointerEvent) => void;
    onPointerMove: (e: PointerEvent) => void;
    onPointerUp: (e: PointerEvent) => void;
    onPointerCancel: (e: PointerEvent) => void;
    onLostPointerCapture: (e: PointerEvent) => void;
  };
}

/**
 * The swipe card's gesture for the card asked as `turn`: a finger drags it, and a swipe of SWIPE_PX
 * either way answers `onAnswer` (right true, left false). Only the finger that started a drag moves
 * or answers it, and a drag belongs to its turn, so the next card never inherits one. useState only:
 * UI tests render screens through a hooks shim that keeps nothing else, and only for the screen, so
 * the screen calls this and SwipeCard holds no state.
 */
export function useSwipe(turn: string, onAnswer: (said: boolean) => void): Swipe {
  const [held, setDrag] = useState<Drag | undefined>(undefined);
  const drag = held?.turn === turn ? held : undefined;
  const mine = (e: PointerLike) => drag !== undefined && e.pointerId === drag.pointerId;
  // The held finger, on any turn: lifting it lets go even of a drag begun on an earlier card.
  const holding = (e: PointerLike) => held !== undefined && e.pointerId === held.pointerId;
  const release = (e: PointerLike) => {
    if (holding(e)) setDrag(undefined);
  };
  const answer = (said: boolean) => {
    setDrag(undefined);
    onAnswer(said);
  };
  return {
    ...{ turn, dx: drag?.dx ?? 0, dragging: drag !== undefined, answer },
    handlers: {
      onPointerDown: (e) => {
        if (drag) return;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        setDrag({ turn, pointerId: e.pointerId, startX: e.clientX, dx: 0 });
      },
      onPointerMove: (e) => {
        if (mine(e)) setDrag({ ...drag!, dx: e.clientX - drag!.startX });
      },
      onPointerUp: (e) => {
        if (!holding(e)) return;
        setDrag(undefined);
        // Only a drag of this card answers; one begun on an earlier card just ends.
        const said = drag && swipeSaid(e.clientX - drag.startX);
        if (said !== undefined) answer(said);
      },
      // The browser took the gesture (a scroll, a long press): nothing is answered.
      onPointerCancel: release,
      onLostPointerCapture: release,
    },
  };
}

/**
 * A true-or-false card: `children` (the statement) on a card that follows the finger, the swipe hint,
 * then True and False buttons. Keyed by turn, so each card slides in; only the card, so a pressed
 * button keeps focus.
 */
export function SwipeCard({ swipe, children }: { swipe: Swipe; children: ComponentChildren }) {
  return (
    <>
      <div
        key={swipe.turn}
        class={`card stage-card swipe-card question-enter${swipe.dragging ? ' swipe-card--dragging' : ''}`}
        style={{ '--drag': String(swipe.dx) }}
        {...swipe.handlers}
      >
        {children}
      </div>
      <p class="swipe-card__hint muted" aria-hidden="true">
        ← False · True →
      </p>
      <div class="round-actions">
        <button type="button" class="btn" onClick={() => swipe.answer(true)}>
          True
        </button>
        <button type="button" class="btn" onClick={() => swipe.answer(false)}>
          False
        </button>
      </div>
    </>
  );
}
