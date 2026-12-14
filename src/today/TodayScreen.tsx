import { useEffect, useRef, useState } from 'preact/hooks';
import { Pip } from '../design/Pip';
import { ProgressRing } from '../design/ProgressRing';
import { Confetti } from '../design/Confetti';
import { Icon, type IconName } from '../design/Icon';
import { celebrateHaptic } from '../design/haptics';
import { ScreenTransition } from '../design/ScreenTransition';
import { ImportScreen } from '../import/ImportScreen';
import { BackupScreen } from '../backup/BackupScreen';
import {
  BACKUP_REMINDER_DAYS,
  backupDue as isBackupDue,
  readLastBackupAt,
} from '../backup/lastBackup';
import { nextLocalMidnight } from '../schedule/day';
import { NEW_PER_DAY_DEFAULT } from '../schedule/queue';
import { readSettings } from '../settings/settings';
import { SettingsScreen } from '../settings/SettingsScreen';
import { cardStates } from '../stats/stats';
import { StatsScreen } from '../stats/StatsScreen';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import {
  roundAt,
  roundsComplete,
  ROUND_SIZE_DEFAULT,
  todayRounds,
  type Game,
  type RoundKind,
} from './rounds';
import { loadToday, type TodayState } from './todayActions';

interface TodayViewProps {
  /** Undefined while loading. */
  state: TodayState | undefined;
  /** Called with the index of the round to start. */
  onStart: (index: number) => void;
  onImport: () => void;
  onStats: () => void;
  onRetry: () => void;
  /** No backup for BACKUP_REMINDER_DAYS: show the reminder. */
  backupDue: boolean;
  onBackup: () => void;
  onSettings: () => void;
  /** The new-cards-per-day setting, for the empty-day note. */
  newPerDay?: number;
  /** Cards per round: the rows are cut at this size, as is the round Start opens. */
  roundSize?: number;
  /** Just back from the round that completed the day: Pip bounces. */
  celebrate?: boolean;
  /** While state reloads: the last day shown, kept on screen (inert) so nothing flashes. */
  previous?: ReadyToday;
}

type ReadyToday = Extract<TodayState, { status: 'ready' }>;

/** How long a load may take before "Loading…" appears: a normal IndexedDB read is far quicker. */
export const LOADING_DELAY_MS = 500;

/** The loading status line: empty at first, "Loading…" only once loading has been slow. */
function LoadingStatus() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p class="muted" role="status">
      {slow ? 'Loading…' : ''}
    </p>
  );
}

/** The Today screen for a given state; `TodayScreen` supplies the state and actions. */
export function TodayView(props: TodayViewProps) {
  // The same first child in every branch, so Preact keeps the focused heading from loading to ready.
  return (
    <>
      <h2 class="visually-hidden" data-focus="screen" tabIndex={-1}>
        Today
      </h2>
      <TodayContent {...props} />
    </>
  );
}

function TodayContent(props: TodayViewProps) {
  const { state, onRetry, previous } = props;
  if (!state) {
    if (!previous) return <LoadingStatus />;
    return (
      <>
        <ReadyDay {...props} state={previous} reloading />
        <LoadingStatus />
      </>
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
  return <ReadyDay {...props} state={state} />;
}

interface ReadyDayProps extends Omit<TodayViewProps, 'state' | 'onRetry' | 'previous'> {
  state: ReadyToday;
  /** Showing the previous day while the fresh one loads: nothing in it can be used. */
  reloading?: boolean;
}

function ReadyDay(props: ReadyDayProps) {
  const { state, onStart, onImport, onStats, backupDue, onBackup, onSettings, reloading } = props;
  const { newPerDay = NEW_PER_DAY_DEFAULT, roundSize = ROUND_SIZE_DEFAULT } = props;
  const active = state.cards.filter((card) => !card.archived).length;
  return (
    // The same wrapper loaded or reloading, so the ring animates to fresh values, never remounts.
    <div class="today-body" inert={reloading} aria-busy={reloading ? 'true' : undefined}>
      <section class="today">
        <TodayBody
          day={state.day}
          cards={state.cards}
          active={active}
          streak={state.streak}
          newPerDay={newPerDay}
          roundSize={roundSize}
          celebrate={props.celebrate === true}
          onStart={onStart}
        />
        {backupDue && (
          <div class="card" role="note">
            <p>{`No backup in ${BACKUP_REMINDER_DAYS} days. iOS can clear app data, so save a copy.`}</p>
            <button type="button" class="btn" onClick={onBackup}>
              <Icon name="floppy-disk" />
              Back up now
            </button>
          </div>
        )}
        {active > 0 && <DeckProgress cards={state.cards} />}
        <div class="today-nav">
          {active > 0 && (
            <>
              <button type="button" class="btn btn--secondary btn--tile" onClick={onStats}>
                <Icon name="chart-bar" />
                Stats
              </button>
              <button type="button" class="btn btn--secondary btn--tile" onClick={onBackup}>
                <Icon name="floppy-disk" />
                Backup
              </button>
            </>
          )}
          {active === 0 && (
            <button type="button" class="btn btn--secondary btn--tile" onClick={onBackup}>
              <Icon name="floppy-disk" />
              Restore a backup
            </button>
          )}
          <button type="button" class="btn btn--secondary btn--tile" onClick={onImport}>
            <Icon name="upload-simple" />
            Import cards
          </button>
          <button type="button" class="btn btn--ghost btn--tile" onClick={onSettings}>
            <Icon name="gear-six" />
            Settings
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * The whole deck's progress: a bar and "N learnt · N in progress · N to learn" (archived cards left
 * out). The bar repeats the line, so VoiceOver skips it.
 */
function DeckProgress({ cards }: { cards: StoredCard[] }) {
  const { new: toLearn, learning, learnt } = cardStates(cards);
  const total = toLearn + learning + learnt;
  // Two fills from the left edge, in progress under learnt: each moves by one scaleX.
  const fill = (stage: 'learning' | 'learnt', count: number) => (
    <span
      class={`deck-progress__fill deck-progress__fill--${stage}`}
      style={{ transform: `scaleX(${count / total})` }}
    />
  );
  // Each count with its legend dot, kept on one line together.
  const count = (stage: string, text: string) => (
    <span class="deck-progress__count">
      <span class={`deck-progress__key deck-progress__key--${stage}`} aria-hidden="true" />
      {text}
    </span>
  );
  return (
    <div class="deck-progress">
      <div class="deck-progress__bar" aria-hidden="true">
        {fill('learning', learnt + learning)}
        {fill('learnt', learnt)}
      </div>
      <p class="deck-progress__counts">
        {count('learnt', `${learnt} learnt`)}
        {' · '}
        {count('learning', `${learning} in progress`)}
        {' · '}
        {count('new', `${toLearn} to learn`)}
      </p>
    </div>
  );
}

const GAME_NAMES: Record<Game, string> = {
  choice: 'Multiple choice',
  flip: 'Flip cards',
  typing: 'Typing',
  matching: 'Matching pairs',
};

const KIND_NAMES: Record<RoundKind, string> = { review: 'Review', new: 'New words' };

const GAME_ICONS: Record<Game, IconName> = {
  choice: 'list-checks',
  flip: 'cards',
  typing: 'keyboard',
  matching: 'link-simple',
};

interface TodayBodyProps {
  day: DayRecord | undefined;
  cards: StoredCard[];
  active: number;
  streak: number;
  newPerDay: number;
  roundSize: number;
  celebrate: boolean;
  onStart: (index: number) => void;
}

// Checked in order, so the ring only ever sees a day with at least one live card.
function TodayBody(props: TodayBodyProps) {
  const { day, cards, active, streak, newPerDay, roundSize, celebrate, onStart } = props;
  if (cards.length === 0) {
    return (
      <>
        <Message pose="happy" text="Import a card file to start" />
        <p class="muted">A .csv, .tsv or .txt file with front and back columns.</p>
      </>
    );
  }
  if (active === 0) {
    return <Message pose="happy" text="All your cards are archived. Import a file to add more." />;
  }
  const rounds = day ? todayRounds(day, cards, roundSize) : [];
  if (rounds.length === 0) {
    return (
      <>
        <Message pose="sleepy" text="Nothing due today" />
        <p class="muted">{nothingDueNote(cards, newPerDay, Date.now())}</p>
        <Streak days={streak} />
      </>
    );
  }
  const done = rounds.reduce((sum, round) => sum + round.done, 0);
  const total = rounds.reduce((sum, round) => sum + round.total, 0);
  const complete = day !== undefined && roundsComplete(day, cards);
  return (
    <>
      {complete && <h2 class="today-complete">Day complete!</h2>}
      <div class="today-hero">
        <Pip pose={complete ? 'cheering' : 'happy'} size={96} animate={complete && celebrate} />
        {/* Always here, so the ring never remounts and its arc eases to the new value. */}
        <div class="today-hero__ring">
          {complete && (
            <span
              class={celebrate ? 'today-hero__glow today-hero__glow--in' : 'today-hero__glow'}
              aria-hidden="true"
            />
          )}
          {/* Behind the ring, so the pieces fly out from under its edge. */}
          {complete && celebrate && <Confetti />}
          <ProgressRing value={done / total} size={120} stroke={12} label={`${done} of ${total}`} />
        </div>
      </div>
      <Streak days={streak} ticks={complete && celebrate} />
      <ul class="round-list">
        {rounds.map((round, index) => {
          const name = KIND_NAMES[round.kind];
          const meta = round.complete
            ? `done · ${GAME_NAMES[round.game]}`
            : `${round.total - round.done} left · ${GAME_NAMES[round.game]}`;
          return (
            // Keyed by place: names repeat ("Review", "Review").
            <li
              key={`round-${index}`}
              class={round.complete ? 'round-row round-row--done' : 'round-row'}
            >
              <span class={`round-row__badge round-row__badge--${round.game}`} aria-hidden="true">
                {round.complete ? '✓' : <Icon name={GAME_ICONS[round.game]} />}
              </span>
              {/* Two lines on screen; the hidden dash keeps "Review — 5 left · …" as one phrase
                  for VoiceOver. */}
              <span class="round-row__text">
                <span class="round-row__name">{name}</span>
                <span class="visually-hidden"> — </span>
                <span class="round-row__meta">{meta}</span>
              </span>
              {!round.complete && (
                <button
                  type="button"
                  class="btn btn--compact"
                  aria-label={`Start round ${index + 1}`}
                  onClick={() => onStart(index)}
                >
                  Start
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The streak line; nothing before the first complete day. `ticks`: the number pops in. */
function Streak({ days, ticks = false }: { days: number; ticks?: boolean }) {
  if (days === 0) return null;
  return (
    <p class="today-streak">
      <span aria-hidden="true">🔥</span>{' '}
      {ticks ? <span class="today-streak__count motion-pop">{days}</span> : days}-day streak
    </p>
  );
}

/** When cards come next on a day with none: new cards waiting, or the next review's date. */
function nothingDueNote(cards: StoredCard[], newPerDay: number, now: number): string {
  const active = cards.filter((card) => !card.archived);
  if (active.some((card) => !card.schedule)) {
    return newPerDay === 0
      ? 'New cards per day is 0. Change it in Settings. A change applies from tomorrow.'
      : "New cards join tomorrow's queue.";
  }
  const due = Math.min(...active.map((card) => card.schedule?.due ?? Infinity));
  // A card due today but missing from today's queue (re-keyed, say) only joins tomorrow's.
  const next = new Date(Math.max(due, nextLocalMidnight(now)));
  const date = next.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  // Some engines put a comma after the weekday.
  return `Next review: ${date.replace(',', '')}`;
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

type Mode =
  // `celebrate`: just back from a round, so a complete day gets the celebration.
  | { screen: 'today'; celebrate?: true }
  | { screen: 'import' }
  | { screen: 'stats' }
  | { screen: 'backup' }
  | { screen: 'settings' }
  // `size`: the round size the rows were cut at when Start was tapped, so a change elsewhere (another
  // tab's Settings) can't regroup a running round.
  | { screen: 'round'; index: number; size: number };

/**
 * What to show for `mode`. A round that no longer exists (a reload landed in the same render as
 * Start and left fewer rounds), or Stats or Backup without a loaded day, shows the checklist.
 */
export function screenFor(mode: Mode, state: TodayState | undefined) {
  if (mode.screen === 'import') return { name: 'import' } as const;
  if (mode.screen === 'settings') return { name: 'settings' } as const;
  if (mode.screen === 'stats' && state?.status === 'ready') {
    return { name: 'stats', cards: state.cards, streak: state.streak } as const;
  }
  if (mode.screen === 'backup' && state?.status === 'ready') return { name: 'backup' } as const;
  const running = mode.screen === 'round' ? roundAt(state, mode.index, mode.size) : undefined;
  if (mode.screen === 'round' && running) return { name: `round-${mode.index}`, running } as const;
  const celebrate =
    mode.screen === 'today' &&
    mode.celebrate === true &&
    state?.status === 'ready' &&
    state.day !== undefined &&
    roundsComplete(state.day, state.cards);
  return { name: 'today', celebrate } as const;
}

/**
 * The round left the day incomplete: the flag should go, so a day finished elsewhere (another
 * tab) doesn't celebrate here on a later reload.
 */
export function celebrateFlagStale(mode: Mode, state: TodayState | undefined): boolean {
  if (mode.screen !== 'today' || !mode.celebrate || state?.status !== 'ready') return false;
  return !screenFor(mode, state).celebrate;
}

/** Today's checklist, its rounds and the other screens, wired to the database. */
export function TodayScreen() {
  const [mode, setMode] = useState<Mode>({ screen: 'today' });
  const [state, setState] = useState<TodayState>();
  const [attempt, setAttempt] = useState(0);
  const shown = screenFor(mode, state);
  // Display only: decisions below still read `state`, which is cleared on every return so a Start
  // can't act on the day from before a round. An error clears it, so Retry shows no old day.
  const lastReady = useRef<ReadyToday | undefined>(undefined);
  if (state) lastReady.current = state.status === 'ready' ? state : undefined;
  const onScreen = state ?? lastReady.current;
  const running = 'running' in shown ? shown.running : undefined;
  // Drop a round, Stats or Backup request that fell back to the checklist, so a later reload can't open
  // it unasked.
  useEffect(() => {
    if (mode.screen !== 'today' && shown.name === 'today') setMode({ screen: 'today' });
  }, [mode, shown.name]);
  // Only on the checklist: a round in progress keeps the day it started with.
  useEffect(
    () => (shown.name === 'today' ? trackToday(setState) : undefined),
    [shown.name, attempt],
  );
  // Cleared so a Start tapped before the reload lands can't reuse answers from before the round.
  const backToToday = () => {
    setState(undefined);
    setMode({ screen: 'today' });
  };
  // Not a backToToday parameter: Import, Settings and Backup pass it the click event.
  const exitRound = () => {
    setState(undefined);
    setMode({ screen: 'today', celebrate: true });
  };
  const celebrate = 'celebrate' in shown && shown.celebrate;
  const staleFlag = celebrateFlagStale(mode, state);
  useEffect(() => {
    if (staleFlag) setMode({ screen: 'today' });
  }, [staleFlag]);
  useEffect(() => {
    if (celebrate) {
      celebrateHaptic(navigator, matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
  }, [celebrate]);

  let screen;
  if (running) {
    const settings = readSettings();
    screen = (
      <Round
        day={running.day}
        live={running.round.cards}
        pool={running.pool}
        game={running.round.game}
        intro={running.round.kind === 'new'}
        onExit={exitRound}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
      />
    );
  } else if (shown.name === 'import') {
    screen = <ImportScreen onDone={backToToday} />;
  } else if (shown.name === 'settings') {
    screen = <SettingsScreen onBack={backToToday} />;
  } else if (shown.name === 'backup') {
    screen = <BackupScreen onBack={backToToday} />;
  } else if (shown.name === 'stats') {
    screen = (
      <StatsScreen
        cards={shown.cards}
        streak={shown.streak}
        onBack={() => setMode({ screen: 'today' })}
      />
    );
  } else {
    // One read for the rows and for Start, so the round opened is the row tapped.
    const roundSize = readSettings().roundSize;
    screen = (
      <TodayView
        state={state}
        celebrate={celebrate}
        newPerDay={readSettings().newPerDay}
        roundSize={roundSize}
        onStart={(index) => setMode({ screen: 'round', index, size: roundSize })}
        onImport={() => setMode({ screen: 'import' })}
        onStats={() => setMode({ screen: 'stats' })}
        onBackup={() => setMode({ screen: 'backup' })}
        onSettings={() => setMode({ screen: 'settings' })}
        previous={lastReady.current}
        // Read on every render, so coming back from a saved backup clears the reminder.
        backupDue={
          onScreen?.status === 'ready' &&
          isBackupDue(readLastBackupAt(), onScreen.cards, Date.now())
        }
        onRetry={() => {
          setState(undefined);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  return (
    <ScreenTransition screenKey={shown.name} depth={shown.name === 'today' ? 0 : 1}>
      {screen}
    </ScreenTransition>
  );
}
