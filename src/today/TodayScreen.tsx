import { useEffect, useState } from 'preact/hooks';
import { Pip } from '../design/Pip';
import { ProgressRing } from '../design/ProgressRing';
import { ScreenTransition } from '../design/ScreenTransition';
import { ImportScreen, plural } from '../import/ImportScreen';
import { nextLocalMidnight } from '../schedule/day';
import { queueKeys, type DayRecord, type StoredCard } from '../storage/db';
import { FlipRound } from './FlipRound';
import { liveCards, todayProgress } from './session';
import { loadToday, type TodayState } from './todayActions';

interface TodayViewProps {
  /** Undefined while loading. */
  state: TodayState | undefined;
  onStart: () => void;
  onImport: () => void;
  onRetry: () => void;
}

/** The Today screen for a given state; `TodayScreen` supplies the state and actions. */
export function TodayView({ state, onStart, onImport, onRetry }: TodayViewProps) {
  if (!state) {
    return (
      <p class="muted" role="status">
        Loading…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <div class="card" role="alert">
        <p>{state.message}</p>
        <button type="button" class="btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  const active = state.cards.filter((card) => !card.archived).length;
  return (
    <section class="today">
      <TodayBody day={state.day} cards={state.cards} active={active} onStart={onStart} />
      <p class="today-count">{plural(active, 'card')}</p>
      <button type="button" class="btn btn--secondary" onClick={onImport}>
        Import cards
      </button>
    </section>
  );
}

interface TodayBodyProps {
  day: DayRecord | undefined;
  cards: StoredCard[];
  active: number;
  onStart: () => void;
}

// Checked in order, so the ring only ever sees a queue with at least one live card.
function TodayBody({ day, cards, active, onStart }: TodayBodyProps) {
  if (active === 0) return <Message pose="happy" text="Import a card file to start" />;
  const live = day ? liveCards(queueKeys(day), cards) : [];
  if (!day || live.length === 0) return <Message pose="sleepy" text="Nothing due today" />;
  const { done, total, complete } = todayProgress(day, live);
  return (
    <>
      <Pip pose={complete ? 'cheering' : 'happy'} size={96} />
      {complete && <h2>Day complete!</h2>}
      <ProgressRing value={done / total} size={120} stroke={12} label={`${done} of ${total}`} />
      <ul class="checklist">
        {complete ? (
          <li class="checklist__item">
            <span aria-hidden="true">✓</span> Flip cards — done
          </li>
        ) : (
          <li class="checklist__item">
            {`Flip cards — ${total - done} left`}
            <button type="button" class="btn" onClick={onStart}>
              Start
            </button>
          </li>
        )}
      </ul>
    </>
  );
}

function Message({ pose, text }: { pose: 'happy' | 'sleepy'; text: string }) {
  return (
    <>
      <Pip pose={pose} size={96} />
      <p>{text}</p>
    </>
  );
}

/**
 * Calls `onReload` at each local midnight while the app stays open, and whenever it comes back to
 * the foreground (iOS pauses timers in the background). Returns a function that stops both.
 */
export function watchToday(onReload: () => void, { doc = document }: { doc?: Document } = {}) {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    const now = Date.now();
    timer = setTimeout(
      () => {
        onReload();
        arm();
      },
      nextLocalMidnight(now) - now,
    );
  };
  const onVisible = () => {
    if (doc.visibilityState === 'visible') onReload();
  };
  arm();
  doc.addEventListener('visibilitychange', onVisible);
  return () => {
    clearTimeout(timer);
    doc.removeEventListener('visibilitychange', onVisible);
  };
}

/**
 * Loads today's state now and whenever `watchToday` fires, passing each result to `onState`.
 * Returns a stop function; a load that finishes after it is ignored, so a late result can't
 * change the day under a round already started.
 */
export function trackToday(
  onState: (state: TodayState) => void,
  { load = loadToday, doc }: { load?: typeof loadToday; doc?: Document } = {},
) {
  let current = true;
  const reload = () =>
    void load(Date.now()).then((state) => {
      if (current) onState(state);
    });
  reload();
  const stopWatching = watchToday(reload, { doc });
  return () => {
    current = false;
    stopWatching();
  };
}

type Mode = 'today' | 'round' | 'import';

/** Today's checklist, its flip-card round and the import screen, wired to the database. */
export function TodayScreen() {
  const [mode, setMode] = useState<Mode>('today');
  const [state, setState] = useState<TodayState>();
  const [attempt, setAttempt] = useState(0);
  // Only on the checklist: a round in progress keeps the day it started with.
  useEffect(() => (mode === 'today' ? trackToday(setState) : undefined), [mode, attempt]);
  // Cleared so a Start tapped before the reload lands can't reuse answers from before the round.
  const backToToday = () => {
    setState(undefined);
    setMode('today');
  };

  let screen;
  if (mode === 'import') screen = <ImportScreen onDone={backToToday} />;
  else if (mode === 'round' && state?.status === 'ready' && state.day) {
    screen = (
      <FlipRound
        day={state.day}
        live={liveCards(queueKeys(state.day), state.cards)}
        onExit={backToToday}
      />
    );
  } else {
    screen = (
      <TodayView
        state={state}
        onStart={() => setMode('round')}
        onImport={() => setMode('import')}
        onRetry={() => {
          setState(undefined);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  return <ScreenTransition screenKey={mode}>{screen}</ScreenTransition>;
}
