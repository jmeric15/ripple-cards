import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren, VNode } from 'preact';
import { Pip } from '../design/Pip';
import { ProgressRing, ringArc } from '../design/ProgressRing';
import { Confetti } from '../design/Confetti';
import { Icon, type IconName } from '../design/Icon';
import { celebrateHaptic } from '../design/haptics';
import { ScreenTransition } from '../design/ScreenTransition';
import { TopBar } from '../design/TopBar';
import { CardFormScreen } from '../cards/CardForm';
import { WordListScreen } from '../words/WordList';
import { WelcomeScreen } from '../welcome/Welcome';
import { journey, stepCount, stepsToday, stopReached, type Stop } from '../progress/journey';
import { JourneyScreen } from '../progress/JourneyScreen';
import { StarterDecksCard } from '../decks/StarterDecksCard';
import type { StarterDeck } from '../decks/starterDecks';
import { addStarterDeck } from '../import/importActions';
import { ImportScreen } from '../import/ImportScreen';
import { BackupScreen } from '../backup/BackupScreen';
import {
  BACKUP_REMINDER_DAYS,
  backupDue as isBackupDue,
  readLastBackupAt,
} from '../backup/lastBackup';
import { nextLocalMidnight, todayDate } from '../schedule/day';
import { NEW_PER_DAY_DEFAULT } from '../schedule/queue';
import { LEVEL_NAMES, levelCss, stepsOf, type Level } from '../schedule/stage';
import { readSettings, saveSettings } from '../settings/settings';
import { SettingsScreen } from '../settings/SettingsScreen';
import { levelCounts } from '../stats/stats';
import { StatsScreen } from '../stats/StatsScreen';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import { keepReasks, rekeyKept, type KeptReasks } from './session';
import {
  GAME_NAMES,
  KIND_NAMES,
  extraRoundAt,
  keepGoingRounds,
  keepGoingOpen,
  keepGoingPick,
  newWordsAnswered,
  openExtraRound,
  practiceAt,
  weakCards,
  roundAt,
  roundsComplete,
  KEEP_GOING_SIZE,
  ESTIMATE_MIN_SECONDS,
  stageName,
  todayRounds,
  heroRound,
  minutesLeft,
  type Game,
  type TodayRound,
} from './rounds';
import { addExtraRound, loadToday, type TodayState } from './todayActions';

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
  /** Called with the index of the Keep going round to start. */
  onStartExtra?: (index: number) => void;
  /** Keep going's "Learn N new words": adds a round of new words and opens it. */
  onLearnMore?: () => void;
  /** Keep going's practice round, over up to KEEP_GOING_SIZE weak words. */
  onPractise?: () => void;
  /** Why the last "Learn N new words" failed, shown in the Keep going card. */
  learnError?: string;
  /** Opens the card form to add one word. */
  onAddWord?: () => void;
  /** Opens the Word list. */
  onWords?: () => void;
  /** Opens the Journey screen (the flag at the end of the path). */
  onJourney?: () => void;
  /** No cards yet: adds a starter deck (see StarterDecksCard). */
  onAddDeck?: (deck: StarterDeck) => void;
  /** A starter deck is being added: its buttons are disabled. */
  deckBusy?: boolean;
  /** Why the last starter deck couldn't be added, shown under the decks. */
  deckError?: string;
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
      <h1 class="visually-hidden" data-focus="screen" tabIndex={-1}>
        Today
      </h1>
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
  const { newPerDay = NEW_PER_DAY_DEFAULT } = props;
  const { onStartExtra = () => {}, onLearnMore = () => {}, onPractise = () => {} } = props;
  const { learnError, onAddDeck = () => {}, deckBusy, deckError, onAddWord = () => {} } = props;
  const { onWords = () => {}, onJourney = () => {} } = props;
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
          celebrate={props.celebrate === true}
          onStart={onStart}
          onStartExtra={onStartExtra}
          onLearnMore={onLearnMore}
          onPractise={onPractise}
          onJourney={onJourney}
          onImport={onImport}
          onAddDeck={onAddDeck}
          deckBusy={deckBusy}
          deckError={deckError}
          learnError={learnError}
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
          <Tile icon="plus" colour="add" label="Add a word" onClick={onAddWord} />
          {/* Also with every card archived: the list is the only way to bring them back. */}
          {state.cards.length > 0 && (
            <Tile icon="cards" colour="words" label="Word list" onClick={onWords} />
          )}
          {active > 0 && (
            <>
              <Tile icon="chart-bar" colour="stats" label="Stats" onClick={onStats} />
              <Tile icon="floppy-disk" colour="backup" label="Backup" onClick={onBackup} />
            </>
          )}
          {active === 0 && (
            <Tile icon="floppy-disk" colour="backup" label="Restore a backup" onClick={onBackup} />
          )}
          <Tile icon="upload-simple" colour="import" label="Import cards" onClick={onImport} />
          <Tile icon="gear-six" colour="settings" label="Settings" onClick={onSettings} />
        </div>
      </section>
    </div>
  );
}

/**
 * The whole deck's words by level (archived cards left out): a bar from Meet on the left to Master on
 * the right, and each level's count over its name. VoiceOver skips both and reads one phrase instead.
 */
function DeckProgress({ cards }: { cards: StoredCard[] }) {
  const counts = levelCounts(cards);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const levels = LEVEL_NAMES.map((name, i) => ({
    name,
    count: counts[i],
    css: levelCss((i + 1) as Level),
  }));
  // Each fill reaches from the left edge to the end of its level, Meet on top: one scaleX apiece.
  let reach = 0;
  const fills = levels.map(({ css, count }) => {
    reach += count;
    return (
      <span
        key={css}
        class={`deck-progress__fill deck-progress__fill--${css}`}
        style={{ transform: `scaleX(${reach / total})` }}
      />
    );
  });
  return (
    <section class="card deck-progress" aria-labelledby="deck-progress-title">
      <div class="deck-progress__head">
        <h2 id="deck-progress-title" class="deck-progress__title">
          Your words
        </h2>
        <span class="deck-progress__total">{`${total} ${total === 1 ? 'word' : 'words'}`}</span>
      </div>
      <div class="deck-progress__bar" aria-hidden="true">
        {fills.reverse()}
      </div>
      <div class="deck-progress__grid" aria-hidden="true">
        {levels.map(({ name, count, css }) => (
          <span key={css} class="deck-progress__level">
            <span class="deck-progress__count">
              <span class={`deck-progress__key deck-progress__key--${css}`} />
              {count}
            </span>
            <span class="deck-progress__name">{name}</span>
          </span>
        ))}
      </div>
      <p class="visually-hidden">
        {levels.map(({ name, count }) => `${count} ${name}`).join(', ')}
      </p>
    </section>
  );
}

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
  celebrate: boolean;
  onStart: (index: number) => void;
  onStartExtra: (index: number) => void;
  onLearnMore: () => void;
  onPractise: () => void;
  onJourney: () => void;
  onImport: () => void;
  onAddDeck: (deck: StarterDeck) => void;
  deckBusy: boolean | undefined;
  deckError: string | undefined;
  learnError: string | undefined;
}

// Checked in order, so the ring only ever sees a day with at least one live card.
function TodayBody(props: TodayBodyProps) {
  const { day, cards, active, streak, newPerDay, celebrate, onStart } = props;
  const { onStartExtra, onLearnMore, onPractise, onImport, learnError, onJourney } = props;
  if (cards.length === 0) {
    return (
      <>
        <Message pose="happy" text="Add some words to start" />
        <p class="muted">Paste a list of words, pick a starter deck, or import a card file.</p>
        {/* The Import screen holds the paste box, above the file picker's card. */}
        <button type="button" class="btn btn--block" onClick={onImport}>
          Paste a list
        </button>
        <StarterDecksCard busy={props.deckBusy} onAdd={props.onAddDeck} />
        {props.deckError && (
          <p class="inline-alert" role="alert">
            {props.deckError}
          </p>
        )}
      </>
    );
  }
  if (active === 0) {
    return (
      <Message
        pose="happy"
        text="All your cards are archived. Bring some back from the Word list, or paste a list or import a file."
      />
    );
  }
  const now = Date.now();
  const rounds = day ? todayRounds(day, cards) : [];
  if (rounds.length === 0) {
    return (
      <>
        <Band now={now} streak={streak}>
          <div class="today-hero">
            <Pip pose="sleepy" size={96} />
            <div class="today-hero__text">
              <p class="today-hero__title">Nothing due today</p>
              <p class="muted">{nothingDueNote(cards, newPerDay, now)}</p>
              <DayGains day={day} cards={cards} />
            </div>
          </div>
        </Band>
        {/* No rounds: the path is just the last stop reached and the next. */}
        <JourneyPath steps={stepsOf(cards)} rows={[]} onJourney={onJourney} />
      </>
    );
  }
  const done = rounds.reduce((sum, round) => sum + round.done, 0);
  const total = rounds.reduce((sum, round) => sum + round.total, 0);
  const complete = day !== undefined && roundsComplete(day, cards);
  const extras = day ? keepGoingRounds(day, cards) : [];
  const learntToday = day ? newWordsAnswered(day) : 0;
  // Offered once the day is done and no extra round is open; the same pick the button adds.
  const more = complete ? keepGoingPick(day, cards, KEEP_GOING_SIZE) : [];
  const weak = complete && keepGoingOpen(day, cards) ? weakCards(cards, KEEP_GOING_SIZE).length : 0;
  const hero = heroRound(rounds);
  const extraNow = heroRound(extras);
  const minutes = minutesLeft(rounds);
  return (
    <>
      <Band now={now} streak={streak} ticks={complete && celebrate}>
        <div class="today-hero">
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
            <ProgressRing value={done / total} size={112} stroke={12} label={`${done} of ${total}`}>
              {/* The ring's name already says the count; Pip is decoration here. */}
              <span aria-hidden="true">
                <Pip
                  pose={complete ? 'cheering' : 'happy'}
                  size={56}
                  animate={complete && celebrate}
                />
              </span>
            </ProgressRing>
          </div>
          <div class="today-hero__text">
            {complete ? (
              <>
                <h2 class="today-complete">Day complete!</h2>
                {learntToday > 0 && (
                  <p class="today-complete__note">
                    {`${learntToday} new ${learntToday === 1 ? 'word' : 'words'} learnt today`}
                  </p>
                )}
              </>
            ) : (
              <>
                {/* Read once already, as the ring's name. */}
                <p class="today-hero__count" aria-hidden="true">{`${done} of ${total}`}</p>
                <p class="today-hero__left">
                  {minutes > 0 ? `cards today · about ${minutes} min left` : 'cards today'}
                </p>
              </>
            )}
            <DayGains day={day} cards={cards} />
          </div>
        </div>
        {hero && (
          <button
            type="button"
            class="btn btn--block today-start"
            onClick={() => onStart(hero.index)}
          >
            {`${hero.action} Round ${hero.index + 1}`}
          </button>
        )}
      </Band>
      {/* Keyed by index, not place (a reached stop shifts places): names repeat. */}
      <JourneyPath
        steps={stepsOf(cards)}
        onJourney={onJourney}
        rows={[
          ...rounds.map(
            (round, index) => (place: number) =>
              roundRow({
                key: `round-${index}`,
                round,
                row: todayRow(round, index + 1),
                onStart: () => onStart(index),
                now: index === hero?.index,
                place,
              }),
          ),
          ...extras.map(
            (round, index) => (place: number) =>
              roundRow({
                key: `extra-${index}`,
                round,
                row: extraRow(round, index + 1),
                onStart: () => onStartExtra(index),
                now: hero === undefined && index === extraNow?.index,
                place,
              }),
          ),
        ]}
      />
      {(more.length > 0 || weak > 0) && (
        <KeepGoing
          words={more.length}
          weak={weak}
          error={learnError}
          onLearnMore={onLearnMore}
          onPractise={onPractise}
        />
      )}
    </>
  );
}

/** What a row shows: its name, what its node's button says it opens, and the line under the name. */
interface RowLook {
  name: string;
  which: string;
  /** An extra round's game, which colours its node; none for a round of the day. */
  game?: Game;
  mark: ComponentChildren;
  meta: ComponentChildren;
}

/** How much of a round is left: `fresh` before it starts, then "N of M left", then "done". */
function roundLeft(round: TodayRound, fresh: string): string {
  if (round.complete) return 'done';
  const left = round.total - round.done;
  return round.done > 0 ? `${left} of ${round.total} left` : fresh;
}

/** A round of the day: "Round 2", "14 cards", a time on a heavy day, and its games. */
function todayRow(round: TodayRound, n: number): RowLook {
  const cards = `${round.total} ${round.total === 1 ? 'card' : 'cards'}`;
  const heavy = !round.complete && round.estimate >= ESTIMATE_MIN_SECONDS;
  const time = heavy ? ` · about ${Math.round(round.estimate / 60)} min` : '';
  const meta = (
    <>
      {roundLeft(round, cards) + time}
      <span class="round-row__games" aria-hidden="true">
        {round.stages.map((stage, i) => (
          <Icon key={i} name={stage.intro ? 'plus' : GAME_ICONS[stage.game]} />
        ))}
      </span>
      <span class="visually-hidden">, {round.stages.map(stageName).join(', ')}</span>
    </>
  );
  return { name: `Round ${n}`, which: `round ${n}`, mark: n, meta };
}

/** A Keep going round: "More new words", its game's badge, "5 left · Matching pairs". */
function extraRow(round: TodayRound, n: number): RowLook {
  const { game } = round.stages[0];
  const left = roundLeft(round, `${round.total} left`);
  return {
    name: KIND_NAMES.extra,
    which: `extra round ${n}`,
    game,
    mark: <Icon name={GAME_ICONS[game]} />,
    meta: `${left} · ${GAME_NAMES[game]}`,
  };
}

/** Where the path meets a node: the node centres at a quarter of the row in from either side. */
const PATH_X = { left: 25, right: 75 } as const;
const NOW_SIZE = 88;
const NOW_STROKE = 8;

/**
 * The winding path: the last stop reached (if any), then `rows` (each drawn at its place, so the
 * zig-zag counts the stops), then the next stop with its steps to go. A <ul> in reading order.
 */
function JourneyPath(props: {
  steps: number;
  rows: ((place: number) => VNode)[];
  onJourney: () => void;
}) {
  const { steps, rows, onJourney } = props;
  const { reached, next, toNext } = journey(steps);
  const first = reached ? 1 : 0;
  return (
    <>
      <h2 class="journey-title">Your journey</h2>
      <ul class="round-list">
        {reached && stopRow({ stop: reached, place: 0 })}
        {rows.map((row, index) => row(first + index))}
        {stopRow({ stop: next, toGo: toNext, place: first + rows.length, onJourney })}
      </ul>
    </>
  );
}

/**
 * A stop on the path: reached (a gold ✓), or with `toGo` the next one, whose flag is the button
 * that opens the Journey screen. Always first or last on the path, so it draws only the half that
 * joins it on.
 */
function stopRow(props: { stop: Stop; place: number; toGo?: number; onJourney?: () => void }) {
  const { stop, toGo, place, onJourney } = props;
  const next = toGo !== undefined;
  const meta = toGo === undefined ? 'reached' : `${stepCount(toGo)} to go`;
  const right = place % 2 === 1;
  const classes = ['path-stop', next ? 'path-stop--next' : 'path-stop--reached'];
  if (right) classes.push('round-row--right');
  return (
    <li key={`stop-${stop.number}`} class={classes.join(' ')}>
      <span class="round-row__text">
        <span class="round-row__name">{stop.name}</span>
        <span class="visually-hidden"> — </span>
        <span class="round-row__meta">{`Stop ${stop.number} · ${meta}`}</span>
      </span>
      {next ? (
        <button
          type="button"
          class="round-row__node path-stop__node"
          aria-label="Open your journey"
          onClick={onJourney}
        >
          <FlagMark />
        </button>
      ) : (
        <span class="round-row__node path-stop__node" aria-hidden="true">
          ✓
        </span>
      )}
      <PathLink right={right} first={place === 0} last={next} />
    </li>
  );
}

/** The next stop's flag: the mockup's own stroke drawing (Icon.tsx holds only Phosphor paths). */
function FlagMark() {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M6 21V4m0 0h11l-2 4 2 4H6"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

/** A row's stretch of the line: in from the row above to the node, and out to the row below. */
function PathLink({ right, first, last }: { right: boolean; first: boolean; last: boolean }) {
  const x = right ? PATH_X.right : PATH_X.left;
  return (
    <svg
      class="round-row__link"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {!first && (
        <path
          class="round-row__in"
          d={`M50 0 C50 25 ${x} 25 ${x} 50`}
          vector-effect="non-scaling-stroke"
        />
      )}
      {!last && (
        <path
          class="round-row__out"
          d={`M${x} 50 C${x} 75 50 75 50 100`}
          vector-effect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

/**
 * A round on the path: the row's text, then its node (the button that opens the round; a ✓ once
 * done), over its stretch of the winding line. Never last: the next stop follows. A plain function,
 * not a component, so the list holds its keyed <li> directly.
 */
function roundRow(props: {
  key: string;
  round: TodayRound;
  row: RowLook;
  onStart: () => void;
  /** The round to do now: coral, ringed with its progress. */
  now: boolean;
  place: number;
}) {
  const { key, round, row, onStart, now, place } = props;
  const right = place % 2 === 1;
  // Part-done: some cards answered, so the round picks up where it was left.
  const action = !round.complete && round.done > 0 ? 'Continue' : 'Start';
  const classes = ['round-row', round.complete && 'round-row--done', right && 'round-row--right'];
  return (
    <li key={key} class={classes.filter(Boolean).join(' ')}>
      {/* Two lines on screen; the hidden dash keeps "Round 1 — 14 cards, …" as one phrase for
          VoiceOver, before the node's "Start round 1". */}
      <span class="round-row__text">
        <span class="round-row__name">{row.name}</span>
        <span class="visually-hidden"> — </span>
        <span class="round-row__meta">{row.meta}</span>
      </span>
      {round.complete ? (
        <span class="round-row__node round-row__node--done" aria-hidden="true">
          ✓
        </span>
      ) : (
        <button
          type="button"
          class={nodeClass(now, row.game)}
          aria-label={`${action} ${row.which}`}
          onClick={onStart}
        >
          {now && <NowArc value={round.done / round.total} />}
          <span class="round-row__disc" aria-hidden="true">
            {row.mark}
          </span>
        </button>
      )}
      <PathLink right={right} first={place === 0} last={false} />
    </li>
  );
}

/** An open node's look: the one to do now, else waiting; an extra's disc takes its game colour. */
function nodeClass(now: boolean, game: Game | undefined): string {
  const kind = now ? 'round-row__node--now' : 'round-row__node--open';
  return ['round-row__node', kind, game && `round-row__node--${game}`].filter(Boolean).join(' ');
}

/** The now node's ring: how much of the round is answered, drawn like the day's ring. */
function NowArc({ value }: { value: number }) {
  const { radius, circumference, offset, centre } = ringArc(value, NOW_SIZE, NOW_STROKE);
  return (
    <svg
      class="round-row__arc"
      width={NOW_SIZE}
      height={NOW_SIZE}
      viewBox={`0 0 ${NOW_SIZE} ${NOW_SIZE}`}
      aria-hidden="true"
    >
      <circle
        class="round-row__arc-track"
        cx={centre}
        cy={centre}
        r={radius}
        stroke-width={NOW_STROKE}
      />
      <circle
        class="round-row__arc-fill"
        cx={centre}
        cy={centre}
        r={radius}
        stroke-width={NOW_STROKE}
        stroke-dasharray={circumference}
        stroke-dashoffset={offset}
        transform={`rotate(-90 ${centre} ${centre})`}
      />
    </svg>
  );
}

const PRACTISE_NOTE = 'the words you find hardest; nothing is saved.';

/**
 * After Day complete: a round of new words beyond the daily cap, and a practice round of the
 * weakest words, each offered when it has words; the day stays done.
 */
function KeepGoing(props: {
  words: number;
  weak: number;
  error: string | undefined;
  onLearnMore: () => void;
  onPractise: () => void;
}) {
  const { words, weak, error, onLearnMore, onPractise } = props;
  const noun = words === 1 ? 'word' : 'words';
  const learnNote = `Learn ${words} more new ${noun}, scheduled like any others.`;
  let note = `Practise ${PRACTISE_NOTE}`;
  if (words > 0) note = weak > 0 ? `${learnNote} Or practise ${PRACTISE_NOTE}` : learnNote;
  return (
    <section class="card keep-going" aria-labelledby="keep-going-title">
      <h3 id="keep-going-title" class="keep-going__title">
        Keep going
      </h3>
      <p class="keep-going__note">{`Today stays done. ${note}`}</p>
      {error && (
        <p class="inline-alert" role="alert">
          {error}
        </p>
      )}
      {words > 0 && (
        <button type="button" class="btn btn--block" onClick={onLearnMore}>
          <Icon name="plus" />
          {`Learn ${words} new ${noun}`}
        </button>
      )}
      {weak > 0 && (
        <button type="button" class="btn btn--secondary btn--block" onClick={onPractise}>
          <Icon name="cards" />
          {`Practise ${weak} weak ${weak === 1 ? 'word' : 'words'}`}
        </button>
      )}
    </section>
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

/** The tile colours, each a `tile*` token in both themes (tokens.ts). */
type TileColour = 'add' | 'words' | 'stats' | 'backup' | 'import' | 'settings';

/** A Today tile: its icon white on a square of its own colour, the label under it. */
function Tile(props: { icon: IconName; colour: TileColour; label: string; onClick: () => void }) {
  return (
    <button type="button" class="btn btn--tile" onClick={props.onClick}>
      <span
        class="today-tile__icon"
        style={{ '--tile-colour': `var(--color-tile-${props.colour})` }}
        aria-hidden="true"
      >
        <Icon name={props.icon} />
      </span>
      {props.label}
    </button>
  );
}

/** Today's teal band: the date, "Today" and the streak, over the day's card (`children`). */
function Band(props: {
  now: number;
  streak: number;
  ticks?: boolean;
  children: ComponentChildren;
}) {
  return (
    <div class="today-band">
      <div class="today-band__top">
        <div>
          <p class="today-band__date">{todayDate(props.now)}</p>
          {/* The hidden h1 above is the heading VoiceOver lands on. */}
          <p class="today-band__title" aria-hidden="true">
            Today
          </p>
        </div>
        <Streak days={props.streak} ticks={props.ticks} />
      </div>
      {props.children}
    </div>
  );
}

/**
 * The steps gained today, and the highest stop they passed, from the steps the day started with;
 * nothing before any.
 */
function DayGains({ day, cards }: { day: DayRecord | undefined; cards: StoredCard[] }) {
  const gained = stepsToday(day, cards);
  if (gained === 0 || day?.stepsAtStart === undefined) return null;
  const stop = stopReached(day.stepsAtStart, day.stepsAtStart + gained);
  return (
    <>
      <p class="today-steps">+{stepCount(gained)} today</p>
      {stop && <p class="today-stop">You reached {stop.name} today</p>}
    </>
  );
}

/** When cards come next on a day with none: new cards waiting, or the next review's date. */
function nothingDueNote(cards: StoredCard[], newPerDay: number, now: number): string {
  const active = cards.filter((card) => !card.archived);
  if (active.some((card) => !card.schedule)) {
    return newPerDay === 0
      ? 'New cards per day is 0. Change it in Settings. Raising it adds new words today.'
      : "New cards join tomorrow's queue.";
  }
  const due = Math.min(...active.map((card) => card.schedule?.due ?? Infinity));
  // A card due today but not in today's queue (fixed at the day's first open) only joins tomorrow's.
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
  | { screen: 'add' }
  | { screen: 'words' }
  | { screen: 'stats' }
  | { screen: 'journey' }
  | { screen: 'backup' }
  | { screen: 'settings' }
  | { screen: 'round'; index: number }
  // A Keep going round, by its place among the extra rounds (their own index space).
  | { screen: 'extra'; index: number }
  // Keep going's practice, over the weakest words.
  | { screen: 'practice' };

/**
 * What to show for `mode`. A round that no longer exists (a reload landed in the same render as
 * Start and left fewer rounds), or Stats or Backup without a loaded day, shows the checklist.
 */
export function screenFor(mode: Mode, state: TodayState | undefined) {
  if (mode.screen === 'import') return { name: 'import' } as const;
  if (mode.screen === 'add') return { name: 'add' } as const;
  if (mode.screen === 'settings') return { name: 'settings' } as const;
  if (mode.screen === 'stats' && state?.status === 'ready') {
    return { name: 'stats', cards: state.cards, streak: state.streak } as const;
  }
  if (mode.screen === 'backup' && state?.status === 'ready') return { name: 'backup' } as const;
  if (mode.screen === 'journey' && state?.status === 'ready') {
    return { name: 'journey', cards: state.cards, day: state.day } as const;
  }
  if (mode.screen === 'words' && state?.status === 'ready') {
    return { name: 'words', cards: state.cards, day: state.day } as const;
  }
  if (mode.screen === 'round' || mode.screen === 'extra') {
    const running =
      mode.screen === 'round' ? roundAt(state, mode.index) : extraRoundAt(state, mode.index);
    if (running) return { name: `${mode.screen}-${mode.index}`, running } as const;
  }
  if (mode.screen === 'practice') {
    const practice = practiceAt(state, KEEP_GOING_SIZE);
    if (practice) return { name: 'practice', practice } as const;
  }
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

/** The loaded day replaced by `day` (Keep going's result); any other state stays as it is. */
export const withDay = (state: TodayState | undefined, day: DayRecord): TodayState | undefined =>
  state?.status === 'ready' ? { ...state, day } : state;

/**
 * Where Keep going's result leads from `mode`, the screen shown when it lands: from Today into the
 * open extra round at `index` (-1: none). Anywhere else the user went meanwhile, they stay.
 */
export const learnMoreMode = (mode: Mode, index: number): Mode =>
  mode.screen === 'today' && index >= 0 ? { screen: 'extra', index } : mode;

/**
 * The kept re-asks after a card in a round moved key `from` → `to`. The running round's own keys
 * are left alone: its re-asks come back on exit under the new key, and keepReasks drops the old
 * one; re-keying it here too would keep a re-ask already answered.
 */
export const keptAfterEdit = (
  kept: KeptReasks,
  roundKeys: string[],
  from: string,
  to: string,
): KeptReasks => (roundKeys.includes(from) ? kept : rekeyKept(kept, from, to));

/** The first run's welcome replaces the empty Today: no cards at all, not yet welcomed. */
export const showsWelcome = (onScreen: TodayState | undefined, welcomed: boolean): boolean =>
  !welcomed && onScreen?.status === 'ready' && onScreen.cards.length === 0;

/** Today's checklist, its rounds and the other screens, wired to the database. */
export function TodayScreen() {
  const [mode, setMode] = useState<Mode>({ screen: 'today' });
  const [state, setState] = useState<TodayState>();
  const [attempt, setAttempt] = useState(0);
  const [learnError, setLearnError] = useState<string>();
  const [deckBusy, setDeckBusy] = useState(false);
  const [deckError, setDeckError] = useState<string>();
  // Misses whose re-ask was pending when a round was left; asked when it's continued (memory only).
  const [kept, setKept] = useState<KeptReasks>({ day: '', keys: [] });
  // Bumped when Keep going's card goes away under the finger (no word left), so focus has a home.
  const [focusHeading, setFocusHeading] = useState(0);
  const [welcomed, setWelcomed] = useState(() => readSettings().welcomed);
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
    setLearnError(undefined);
    setMode({ screen: 'today' });
  };
  // A card edited in a round moved key: its kept re-ask follows it (see keptAfterEdit).
  const editedInRound = (from: string, to: string) => {
    const roundKeys = running?.round.cards.map((card) => card.key) ?? [];
    setKept((current) => keptAfterEdit(current, roundKeys, from, to));
  };
  // Not a backToToday parameter: Import, Settings and Backup pass it the click event. A Keep going
  // round comes back without the flag: the day was already complete and celebrated.
  const exitRound = (reasks: string[] = []) => {
    if (running) {
      const roundKeys = running.round.cards.map((card) => card.key);
      setKept((current) => keepReasks(current, running.day.day, roundKeys, reasks));
    }
    if (mode.screen === 'extra' || mode.screen === 'practice') return backToToday();
    setState(undefined);
    setMode({ screen: 'today', celebrate: true });
  };
  // An error is about the tap that caused it: leaving Today (Stats, a round) drops it.
  useEffect(() => {
    if (mode.screen !== 'today') setLearnError(undefined);
  }, [mode.screen]);
  useEffect(() => {
    if (focusHeading > 0) document.querySelector<HTMLElement>('[data-focus="screen"]')?.focus();
  }, [focusHeading]);
  // Adds Keep going's round, then opens it. Applied to the state and mode current when the write
  // lands, not this render's, so a screen opened meanwhile (Stats) is kept.
  const learnMore = async (day: DayRecord) => {
    setLearnError(undefined);
    const result = await addExtraRound(day.day, Date.now());
    if (!result.ok) return setLearnError(result.message);
    const index = openExtraRound(result.day, state?.status === 'ready' ? state.cards : []);
    setState((current) => withDay(current, result.day));
    setMode((current) => learnMoreMode(current, index));
    if (index < 0) setFocusHeading((n) => n + 1);
  };
  // A starter deck on an empty Today, then a reload as Retry does, so its first round shows. The
  // storage request's answer has nowhere to go here: the 14-day backup reminder covers a denial.
  const addDeck = async (deck: StarterDeck) => {
    setDeckBusy(true);
    setDeckError(undefined);
    const { state: added } = await addStarterDeck(deck, Date.now(), false);
    setDeckBusy(false);
    if (added.status === 'error') return setDeckError(added.message);
    setState(undefined);
    setAttempt((n) => n + 1);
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
        stages={running.round.stages}
        pool={running.pool}
        reasks={kept.day === running.day.day ? kept.keys : []}
        steps={state?.status === 'ready' ? stepsOf(state.cards) : undefined}
        onExit={exitRound}
        onEdited={editedInRound}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
        autoAdvance={settings.autoAdvance}
      />
    );
  } else if (shown.name === 'practice') {
    const settings = readSettings();
    screen = (
      <Round
        day={shown.practice.day}
        live={shown.practice.cards}
        pool={shown.practice.pool}
        game="choice"
        practice
        onExit={exitRound}
        onEdited={editedInRound}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
        autoAdvance={settings.autoAdvance}
      />
    );
  } else if (shown.name === 'words') {
    screen = (
      <WordListScreen
        cards={shown.cards}
        day={shown.day}
        now={Date.now()}
        onBack={backToToday}
        onEdited={editedInRound}
      />
    );
  } else if (shown.name === 'add') {
    screen = <CardFormScreen onSaved={backToToday} onCancel={backToToday} />;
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
  } else if (shown.name === 'journey') {
    screen = (
      <JourneyScreen
        cards={shown.cards}
        day={shown.day}
        onBack={() => setMode({ screen: 'today' })}
      />
    );
  } else if (showsWelcome(onScreen, welcomed)) {
    // Inside the today screen key, so the welcome doesn't slide in on launch or out on Skip.
    screen = (
      <WelcomeScreen
        onDone={() => {
          saveSettings({ ...readSettings(), welcomed: true });
          setWelcomed(true);
          setFocusHeading((n) => n + 1);
        }}
      />
    );
  } else {
    const day = state?.status === 'ready' ? state.day : undefined;
    screen = (
      <TodayView
        state={state}
        celebrate={celebrate}
        newPerDay={readSettings().newPerDay}
        onStart={(index) => setMode({ screen: 'round', index })}
        onStartExtra={(index) => setMode({ screen: 'extra', index })}
        onLearnMore={() => day && void learnMore(day)}
        onPractise={() => setMode({ screen: 'practice' })}
        learnError={learnError}
        onAddDeck={(deck) => void addDeck(deck)}
        onAddWord={() => setMode({ screen: 'add' })}
        onWords={() => setMode({ screen: 'words' })}
        deckBusy={deckBusy}
        deckError={deckError}
        onImport={() => setMode({ screen: 'import' })}
        onStats={() => setMode({ screen: 'stats' })}
        onJourney={() => setMode({ screen: 'journey' })}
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
  return <ScreenFrame name={shown.name}>{screen}</ScreenFrame>;
}

/**
 * The sliding layer for the screen called `name`. Today (and Welcome, shown under its name) sits at
 * depth 0 with no app bar; every other screen is one deeper and carries the bar inside its layer, so
 * the bar slides with it rather than popping in or out.
 */
export function ScreenFrame({ name, children }: { name: string; children: ComponentChildren }) {
  const today = name === 'today';
  return (
    <ScreenTransition screenKey={name} depth={today ? 0 : 1}>
      {today ? (
        children
      ) : (
        <>
          <TopBar />
          {children}
        </>
      )}
    </ScreenTransition>
  );
}
