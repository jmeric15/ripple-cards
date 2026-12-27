import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Pip } from '../design/Pip';
import { Confetti } from '../design/Confetti';
import { Icon, type IconName } from '../design/Icon';
import { celebrateHaptic } from '../design/haptics';
import { ScreenTransition } from '../design/ScreenTransition';
import { TopBar } from '../design/TopBar';
import { CardFormScreen } from '../cards/CardForm';
import { openCardsOf, reverseKey, withReverses } from '../cards/reverse';
import { deckNames, isListedDeck } from '../decks/deck';
import { WordListScreen } from '../words/WordList';
import { WelcomeScreen } from '../welcome/Welcome';
import { JourneyScreen } from '../progress/JourneyScreen';
import { showCount } from '../pwa/badge';
import { coachShown, hideCoach } from '../pwa/installCoach';
import { StarterDecksCard } from '../decks/StarterDecksCard';
import type { StarterDeck } from '../decks/starterDecks';
import { addStarterDeck } from '../import/importActions';
import { count, ImportScreen, plural } from '../import/ImportScreen';
import { BackupScreen } from '../backup/BackupScreen';
import {
  BACKUP_REMINDER_DAYS,
  backupDue as isBackupDue,
  readLastBackupAt,
  savedAgo,
} from '../backup/lastBackup';
import {
  backupPrompt,
  dismissBackupPrompt,
  reminderSnoozed,
  type Milestone,
} from '../backup/backupPrompt';
import { localDayKey, nextLocalMidnight } from '../schedule/day';
import { trackWeekMastered } from '../stats/statsActions';
import {
  bestStreak,
  answeredCount,
  bestRun,
  GROWTH_VIEWBOX,
  growthPath,
  keyDate,
  metByWeek,
  bestWeek,
  rightAnswers,
  sinceMonday,
  startDay,
  weekBars,
} from '../progress/history';
import { stepsToday } from '../progress/journey';
import { StatTile } from '../design/StatTile';
import { DEFAULT_GOAL, queueFor, tomorrowCount, type Goal } from '../schedule/goal';
import { SECONDS, type OwnPace } from '../schedule/pace';
import { CATCH_UP_PER_DAY } from '../schedule/queue';
import { LEVEL_NAMES, levelCss, stepsOf, type Level } from '../schedule/stage';
import { readGoal, readSettings, saveSettings } from '../settings/settings';
import { SettingsScreen } from '../settings/SettingsScreen';
import { levelCounts, wordsMastered, wordsMet } from '../stats/stats';
import { DeckChips, deckShown } from '../decks/DeckChips';
import { StatsScreen } from '../stats/StatsScreen';
import type { DayRecord, StoredCard } from '../storage/db';
import { InstallCoach } from './InstallCoach';
import { MoreWordsScreen } from './MoreWords';
import { deckLow, leftLine, lowLine, newWordsOut, openDecks, outLine } from './moreWordsRules';
import { Round } from './Round';
import { TestFirst } from './TestFirstScreen';
import { readShown, testWords } from './testFirst';
import { keepReasks, liveCards, practiceStages, rekeyKept, type KeptReasks } from './session';
import { streakFreeze, type StreakFreeze } from './streak';
import {
  GAME_SHORT_NAMES,
  KIND_NAMES,
  AHEAD_SIZE,
  aheadCards,
  aheadRound,
  aheadRoundAt,
  extraRoundAt,
  keepGoingRounds,
  keepGoingOpen,
  badgeCount,
  cardsLeft,
  catchUpLeft,
  keepGoingPick,
  newWordsAnswered,
  openCards,
  openExtraRound,
  practiceAt,
  levelPracticeAt,
  weakCards,
  roundAt,
  NEW_WORDS_WAIT,
  newWordsWhy,
  ROUND_NAMES,
  type LevelRound,
  roundsComplete,
  LEARN_MORE_SIZE,
  PRACTICE_SIZE,
  estimateMinutes,
  levelRounds,
  nowRound,
  minutesLeft,
  roundMinutes,
  stageSeconds,
  mixUpRound,
  mixUpsAt,
  mixUpStages,
  type Game,
  todayRows,
  practiceWords,
  type ReviewLevel,
  type RoundLevel,
  type TodayRound,
  type TodayRow,
} from './rounds';
import type { MixUp } from './mixUps';
import {
  addExtraRound,
  loadToday,
  readMixUps,
  recordAheadAnswer,
  type TodayState,
} from './todayActions';

interface TodayViewProps {
  /** Undefined while loading. */
  state: TodayState | undefined;
  /** Called with the index of the round to start. */
  onStart: (index: number) => void;
  onImport: () => void;
  onStats: () => void;
  onRetry: () => void;
  /** No backup for BACKUP_REMINDER_DAYS: show the reminder (unless a milestone prompt shows). */
  backupDue: boolean;
  /** Milestones reached and not yet seen: one card asks for a backup, in the reminder's place. */
  backupPrompt?: Milestone[];
  /** The milestone card's Save a backup. */
  onPromptBackup?: () => void;
  /** The milestone card's Not now. */
  onPromptNotNow?: () => void;
  /** Present in a browser tab on iPhone or iPad: the Add to Home Screen card, above the rounds. */
  installCoach?: { onNotNow: () => void };
  /** When this phone last saved a backup (epoch ms), for the Backup tile's sub-line. */
  lastBackupAt?: number;
  onBackup: () => void;
  onSettings: () => void;
  /** The daily goal, for Tomorrow's count and the empty day's note; default DEFAULT_GOAL. */
  goal?: Goal;
  /** Called with the index of the Keep going round to start. */
  onStartExtra?: (index: number) => void;
  /** Keep going's "Learn N more words": adds a round of new words and opens it. */
  onLearnMore?: () => void;
  /** Keep going's practice round, over up to PRACTICE_SIZE weak words. */
  onPractise?: () => void;
  /** A level row's Practise: opens that level's practice round. */
  onPractiseLevel?: (level: ReviewLevel) => void;
  /** Keep going's Review ahead: opens its round over the keys its tile picked. */
  onReviewAhead?: (keys: string[]) => void;
  /** The pairs of words the user mixes up (readMixUps), once read: Keep going's last tile. */
  mixUps?: MixUp[];
  /** Keep going's Words you mix up: opens its round over the pairs as read. */
  onMixUps?: (pairs: MixUp[]) => void;
  /** The running-low or out notice's Add words: opens the Add words screen with the notice's line. */
  onMoreWords?: (line: string) => void;
  /** Why the last "Learn N more words" failed, shown in the Keep going card. */
  learnError?: string;
  /** Opens the card form to add one word. */
  onAddWord?: () => void;
  /** Opens the Word list. */
  onWords?: () => void;
  /** Opens the Decks screen (the paused-decks line). */
  onDecks?: () => void;
  /** Opens the Journey screen (the Your journey button on the Your words card). */
  onJourney?: () => void;
  /** The deck Your words shows; undefined = All (see deckShown). */
  chosenDeck?: string;
  /** A deck chip on Your words: the deck's name, or undefined for All. */
  onChooseDeck?: (deck: string | undefined) => void;
  /** No cards yet: adds a starter deck (see StarterDecksCard). */
  onAddDeck?: (deck: StarterDeck) => void;
  /** A starter deck is being added: its buttons are disabled. */
  deckBusy?: boolean;
  /** Why the last starter deck couldn't be added, shown under the decks. */
  deckError?: string;
  /** Just back from the round that completed the day: the confetti bursts. */
  celebrate?: boolean;
  /** While state reloads: the last day shown, kept on screen (inert) so nothing flashes. */
  previous?: ReadyToday;
  /** Words mastered this week, as Stats counts them, once the log is read (trackWeekMastered). */
  weekMastered?: number;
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

const MILESTONE_LINES: Record<Milestone, string> = {
  words50: '50 words met',
  streak7: 'a 7-day streak',
};

/** One card for every milestone reached and not yet seen; it names the threshold, not a count. */
function BackupPrompt(props: {
  milestones: Milestone[];
  onBackup?: () => void;
  onNotNow?: () => void;
}) {
  const { milestones } = props;
  const label = milestones.length > 1 ? 'Milestones' : 'Milestone';
  return (
    <div class="card backup-prompt" role="note">
      <p>{`${label}: ${milestones.map((m) => MILESTONE_LINES[m]).join(' and ')}.`}</p>
      <p>iOS can clear app data, so save a backup now and then.</p>
      <button type="button" class="btn btn--block" onClick={props.onBackup}>
        <Icon name="floppy-disk" />
        Save a backup
      </button>
      <button type="button" class="btn btn--ghost btn--block" onClick={props.onNotNow}>
        Not now
      </button>
    </div>
  );
}

function ReadyDay(props: ReadyDayProps) {
  const { state, onStart, onImport, onStats, backupDue, onBackup, onSettings, reloading } = props;
  const prompt = props.backupPrompt ?? [];
  const { goal = DEFAULT_GOAL } = props;
  const { onStartExtra = () => {}, onLearnMore = () => {}, onPractise = () => {} } = props;
  const { onPractiseLevel = () => {} } = props;
  const { onReviewAhead = () => {}, onMixUps = () => {}, onMoreWords = () => {} } = props;
  const { learnError, onAddDeck = () => {}, deckBusy, deckError, onAddWord = () => {} } = props;
  const { onWords = () => {}, onJourney = () => {}, onDecks = () => {} } = props;
  const { chosenDeck, onChooseDeck = () => {} } = props;
  const active = state.cards.filter((card) => !card.archived).length;
  return (
    // The same wrapper loaded or reloading, so nothing remounts while fresh values arrive.
    <div class="today-body" inert={reloading} aria-busy={reloading ? 'true' : undefined}>
      <section class="today">
        {props.installCoach && (
          <InstallCoach
            hasWords={state.cards.length > 0}
            onBackup={onBackup}
            onNotNow={props.installCoach.onNotNow}
          />
        )}
        <TodayBody
          day={state.day}
          cards={state.cards}
          weekMastered={props.weekMastered}
          paused={state.paused}
          reverseDecks={state.reverseDecks}
          active={active}
          streak={state.streak}
          days={state.days ?? []}
          goal={goal}
          pace={state.pace ?? {}}
          celebrate={props.celebrate === true}
          onStart={onStart}
          onStartExtra={onStartExtra}
          onLearnMore={onLearnMore}
          onPractise={onPractise}
          onPractiseLevel={onPractiseLevel}
          onReviewAhead={onReviewAhead}
          mixUps={props.mixUps ?? []}
          onMixUps={onMixUps}
          onMoreWords={onMoreWords}
          onImport={onImport}
          onAddDeck={onAddDeck}
          deckBusy={deckBusy}
          deckError={deckError}
          learnError={learnError}
          onWords={onWords}
          onDecks={onDecks}
          onAddWord={onAddWord}
          onStats={onStats}
        />
        {prompt.length > 0 ? (
          <BackupPrompt
            milestones={prompt}
            onBackup={props.onPromptBackup}
            onNotNow={props.onPromptNotNow}
          />
        ) : (
          backupDue && (
            <div class="card" role="note">
              <p>{`No backup in ${BACKUP_REMINDER_DAYS} days. iOS can clear app data, so save a copy.`}</p>
              <button type="button" class="btn" onClick={onBackup}>
                <Icon name="floppy-disk" />
                Back up now
              </button>
            </div>
          )
        )}
        {active > 0 && (
          <DeckProgress
            cards={state.cards}
            chosen={chosenDeck}
            onChoose={onChooseDeck}
            onJourney={onJourney}
          />
        )}
        <nav class="today-nav" aria-label="More">
          {active === 0 && <Tile label="Add a word" onClick={onAddWord} />}
          {/* Also with every card archived: the list is the only way to bring them back. */}
          {active === 0 && state.cards.length > 0 && <Tile label="Word list" onClick={onWords} />}
          {active > 0 ? (
            <Tile
              label="Backup"
              sub={savedAgo(props.lastBackupAt, Date.now())}
              onClick={onBackup}
            />
          ) : (
            <Tile label="Restore a backup" onClick={onBackup} />
          )}
          <Tile label="Import cards" onClick={onImport} />
          <Tile label="Settings" onClick={onSettings} />
        </nav>
      </section>
    </div>
  );
}

/**
 * The words by level (archived cards left out), of every deck or the one chosen by the deck chips
 * (shown with 2+ decks): five tiles from Meet to Master, each the level's count on its colour over
 * its name. VoiceOver skips the tiles and reads one phrase instead. Last, after that phrase, the
 * button that opens the Journey screen.
 */
function DeckProgress(props: {
  cards: StoredCard[];
  chosen: string | undefined;
  onChoose: (deck: string | undefined) => void;
  onJourney: () => void;
}) {
  const { decks, chosen, shown } = deckShown(props.cards, props.chosen);
  const counts = levelCounts(shown);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const levels = LEVEL_NAMES.map((name, i) => ({
    name,
    count: counts[i],
    css: levelCss((i + 1) as Level),
  }));
  return (
    <section class="card deck-progress" aria-labelledby="deck-progress-title">
      <div class="deck-progress__head">
        <h2 id="deck-progress-title" class="deck-progress__title">
          Your words
        </h2>
        <span class="deck-progress__total">{`${total} ${total === 1 ? 'word' : 'words'}`}</span>
      </div>
      <DeckChips decks={decks} chosen={chosen} onChoose={props.onChoose} />
      <div class="deck-progress__tiles" aria-hidden="true">
        {levels.map(({ name, count, css }) => (
          <span key={css} class="level-tile">
            <span class={`level-tile__count level-tile__count--${css}`}>{count}</span>
            <span class="level-tile__name">{name}</span>
          </span>
        ))}
      </div>
      <p class="visually-hidden">
        {levels.map(({ name, count }) => `${count} ${name}`).join(', ')}
      </p>
      <button
        type="button"
        class="btn btn--ghost btn--block deck-progress__journey"
        onClick={props.onJourney}
      >
        Your journey
      </button>
    </section>
  );
}

const GAME_ICONS: Record<Game, IconName> = {
  choice: 'list-checks',
  pick: 'list-checks',
  swipe: 'list-checks',
  flip: 'cards',
  unscramble: 'tiles',
  sentence: 'tiles',
  hint: 'keyboard',
  gap: 'keyboard',
  typing: 'keyboard',
  matching: 'link-simple',
};

interface TodayBodyProps {
  day: DayRecord | undefined;
  cards: StoredCard[];
  /** Decks left out of the open day: its rounds, counts and Keep going read the other cards. */
  paused: string[] | undefined;
  /** Decks whose met words the open day and the streak also ask back to front. */
  reverseDecks: string[] | undefined;
  active: number;
  streak: number;
  /** Every day record up to today, oldest first: the streak, Since you started and This week. */
  days: DayRecord[];
  goal: Goal;
  /**
   * The user's own pace for today: the rows, the Today line, the goal's new words, Tomorrow, Keep
   * going's Practise minutes and the empty day's note read it.
   */
  pace: OwnPace;
  celebrate: boolean;
  onStart: (index: number) => void;
  onStartExtra: (index: number) => void;
  onLearnMore: () => void;
  onPractise: () => void;
  onPractiseLevel: (level: ReviewLevel) => void;
  onReviewAhead: (keys: string[]) => void;
  mixUps: MixUp[];
  onMixUps: (pairs: MixUp[]) => void;
  onMoreWords: (line: string) => void;
  onImport: () => void;
  onAddDeck: (deck: StarterDeck) => void;
  deckBusy: boolean | undefined;
  deckError: string | undefined;
  learnError: string | undefined;
  onWords: () => void;
  onAddWord: () => void;
  onStats: () => void;
  onDecks: () => void;
  weekMastered: number | undefined;
}

// Checked in order, so the count only ever sees a day with at least one live card.
function TodayBody(props: TodayBodyProps) {
  const { day, cards, active, streak, days, goal, pace, celebrate, onStart } = props;
  // The open day reads unpaused cards with their reverses; the streak every card with its reverses;
  // steps, words met and Your words the stored words.
  const reverseDecks = props.reverseDecks ?? [];
  const open = openCardsOf(cards, props.paused ?? [], reverseDecks);
  const streakCards = withReverses(cards, reverseDecks);
  const { onStartExtra, onLearnMore, onPractise, onReviewAhead, onImport, learnError } = props;
  const { mixUps, onMixUps } = props;
  const shortcuts = (page: boolean) => (
    <Shortcuts
      page={page}
      onWords={props.onWords}
      onAddWord={props.onAddWord}
      onStats={props.onStats}
    />
  );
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
  // The loaded day, as the pill's streak is: after midnight both wait for the reload.
  const freeze = streakFreeze(days, streakCards, day?.day ?? localDayKey(now));
  const rounds = day ? levelRounds(day, open, pace) : [];
  const why = day ? newWordsWhy(day, open, goal, pace) : undefined;
  // No running low while catching up or while reviews fill the goal: no new words come then, so
  // "in 2 days" wouldn't hold.
  const low =
    day && catchUpLeft(day, open) === 0 && why !== 'reviewsFill'
      ? deckLow(day, open, reverseDecks, goal)
      : undefined;
  const outText = newWordsOut(day, open, reverseDecks)
    ? outLine(openDecks(cards, props.paused ?? []))
    : undefined;
  const noteLine = low ? lowLine(low) : outText && { text: outText };
  const moreWordsNote = noteLine && <MoreWordsNote {...noteLine} onMoreWords={props.onMoreWords} />;
  // Every review level in order, whatever is queued: its round, or its words to practise.
  const rows = day ? todayRows(day, rounds, open) : [];
  const offersPractice = rows.some((row) => practiceWords(row).length > 0);
  const practiceNote = offersPractice && <p class="round-list__note">{PRACTICE_NOTE}</p>;
  if (rounds.length === 0) {
    return (
      <>
        <WordsMastered cards={cards} week={props.weekMastered} />
        <TodaySection streak={streak} freeze={freeze}>
          <div class="today-hero">
            <Pip pose="sleepy" size={96} />
            <div class="today-hero__text">
              <p class="today-hero__title">Nothing due today</p>
              <p class="muted">{nothingDueNote(open, now, goal, pace)}</p>
            </div>
          </div>
          {/* Every level can still be practised; a card of grey rows alone isn't shown. */}
          {offersPractice && (
            <div class="card today-job__card">
              <ul class="round-list">
                {rows.flatMap((row) =>
                  row.kind === 'round' ? [] : [levelRow(row, props.onPractiseLevel)],
                )}
              </ul>
              {practiceNote}
            </div>
          )}
        </TodaySection>
        {moreWordsNote}
        <PausedLine cards={cards} paused={props.paused} onDecks={props.onDecks} />
        <SinceStarted days={days} cards={cards} streakCards={streakCards} now={now} />
        {shortcuts(true)}
      </>
    );
  }
  const done = rounds.reduce((sum, round) => sum + round.done, 0);
  const total = rounds.reduce((sum, round) => sum + round.total, 0);
  const complete = day !== undefined && roundsComplete(day, open);
  const extras = day ? keepGoingRounds(day, open) : [];
  const metToday = day ? newWordsAnswered(day) : 0;
  // Offered once the day is done and no extra round is open; the same pick the button adds.
  const more = complete ? keepGoingPick(day, open, LEARN_MORE_SIZE) : [];
  const catchUp = day ? catchUpLeft(day, open) : 0;
  // The New words row's line: what's left while the decks run low, else why the words fit.
  const newWordsReason = low
    ? leftLine(low)
    : why === 'fits'
      ? `Fits your ${goal.minutes}-min goal`
      : undefined;
  const going = complete && keepGoingOpen(day, open);
  const weak = going ? weakCards(open, PRACTICE_SIZE) : [];
  // Review ahead's pick: the cards its tile counts and times, and its tap opens (in memory).
  const ahead = going
    ? aheadCards(day, open)
        .slice(0, AHEAD_SIZE)
        .map((card) => card.key)
    : [];
  // Words you mix up's words, as its tap would ask them (only pairs it can ask count).
  const mixed = going ? mixUpRound(mixUps, open) : undefined;
  const offers = keepGoingOffers([
    going &&
      ahead.length > 0 && {
        key: 'ahead',
        icon: 'list-checks',
        name: `Review ${plural(ahead.length, 'card')} ahead`,
        what: "Tomorrow's cards now; tomorrow has fewer reviews",
        minutes: roundMinutes(aheadRound(day, open, ahead, pace)),
        onClick: () => onReviewAhead(ahead),
      },
    more.length > 0 && {
      key: 'learn',
      icon: 'plus',
      name: `Learn ${plural(more.length, 'more word')}`,
      what: 'Saved and scheduled like any new words',
      // A new word's guess, as the New words rows (own pace never times intros; Test it first
      // isn't counted).
      minutes: estimateMinutes(more.length * SECONDS.new),
      onClick: onLearnMore,
    },
    weak.length > 0 && {
      key: 'practise',
      icon: 'cards',
      name: `Practise ${plural(weak.length, 'weak word')}`,
      what: 'Your hardest words; nothing is saved',
      minutes: estimateMinutes(stageSeconds(practiceStages(weak), pace)),
      onClick: onPractise,
    },
    mixed !== undefined &&
      mixed.pairs.length > 0 && {
        key: 'mixUps',
        icon: 'two-arrows',
        name: MIX_UPS,
        what: `${plural(mixed.pairs.length, 'pair')} you confuse; nothing is saved`,
        minutes: estimateMinutes(stageSeconds(mixUpStages(mixed.cards), pace)),
        onClick: () => onMixUps(mixUps),
      },
  ]);
  // A review level's done round (Sort's too) reads "Done · R of T right"; with words, it practises.
  const doneLook = (row: Extract<TodayRow, { kind: 'round' }>) => {
    const round = rounds[row.index];
    if (!round.complete || round.level === 'new') return undefined;
    const level = row.practise?.level;
    const practise = level && practiceWords(row).length > 0;
    return { onPractise: practise ? () => props.onPractiseLevel(level) : undefined };
  };
  // The round to do now (its circle ringed coral); a Keep going one only once the day is done.
  const nowAt = nowRound(rounds);
  const extraNowAt = nowRound(extras);
  const minutes = minutesLeft(rounds);
  // Today's answers in the order given (keys are never integer-like, so the object keeps it).
  const run = day ? bestRun(Object.values(day.answered)) : 0;
  return (
    <>
      <WordsMastered cards={cards} week={props.weekMastered} />
      <TodaySection
        streak={streak}
        freeze={freeze}
        ticks={complete && celebrate}
        count={
          done < total
            ? `${plural(cardsLeft(rounds), 'card')} left · ${minutes} min`
            : `${plural(total, 'card')} done`
        }
      >
        {complete && (
          <div class="today-hero">
            {/* Behind the text, so the pieces fly out from the middle of the card. */}
            {celebrate && <Confetti />}
            <div class="today-hero__text">
              <h2 class="today-complete">Day complete!</h2>
              {metToday > 0 && (
                <p class="today-complete__note">
                  {`${metToday} new ${metToday === 1 ? 'word' : 'words'} met today`}
                </p>
              )}
            </div>
          </div>
        )}
        <div class="card today-job__card">
          {catchUp > 0 && (
            <CatchUp today={day ? liveCards(day.reviews, open).length : 0} left={catchUp} />
          )}
          {/* Keyed by index: names repeat. */}
          <ul class="round-list">
            {why === 'reviewsFill' && whyRow(`Reviews fill your ${goal.minutes}-min goal`)}
            {why === 'catchingUp' && whyRow(NEW_WORDS_WAIT)}
            {rows.map((row) =>
              row.kind === 'round'
                ? roundRow({
                    key: `round-${row.index}`,
                    round: rounds[row.index],
                    row: todayRow(rounds[row.index], newWordsReason),
                    onStart: () => onStart(row.index),
                    now: row.index === nowAt,
                    done: doneLook(row),
                  })
                : levelRow(row, props.onPractiseLevel),
            )}
            {extras.map((round, index) =>
              roundRow({
                key: `extra-${index}`,
                round,
                row: extraRow(round),
                onStart: () => onStartExtra(index),
                now: nowAt === undefined && index === extraNowAt,
              }),
            )}
          </ul>
          {practiceNote}
          {run > 0 && <p class="today-job__run">{`Best run so far: ${run}`}</p>}
          {shortcuts(false)}
        </div>
      </TodaySection>
      {moreWordsNote}
      <PausedLine cards={cards} paused={props.paused} onDecks={props.onDecks} />
      {(offers.length > 0 || (complete && catchUp > 0 && keepGoingOpen(day, open))) && (
        <KeepGoing offers={offers} catchingUp={catchUp > 0} error={learnError} />
      )}
      <SinceStarted days={days} cards={cards} streakCards={streakCards} now={now} />
      {day && answeredCount(day) > 0 && <TodaySoFar day={day} cards={cards} run={run} />}
      {day && <ThisWeek days={days} todayKey={day.day} />}
      {complete && <Tomorrow count={tomorrowCount(open, now, goal, pace)} />}
    </>
  );
}

/** Today's own numbers, once the day has an answer: cards, right answers, steps, best run. */
function TodaySoFar({ day, cards, run }: { day: DayRecord; cards: StoredCard[]; run: number }) {
  const count = answeredCount(day);
  return (
    <section class="card today-so-far" aria-labelledby="today-so-far-title">
      <div class="card-head">
        <h2 id="today-so-far-title" class="card-head__title">
          Today so far
        </h2>
        <span class="card-head__count">{plural(count, 'card')}</span>
      </div>
      <ul class="stat-tiles">
        <StatTile value={String(rightAnswers([day]))} label="right answers" />
        {/* Journey's "+N today": levels gained, since words levelled up isn't stored per day. */}
        <StatTile value={String(stepsToday(day, cards))} label="steps today" />
        <StatTile value={String(run)} label="best run" tone="run" />
      </ul>
    </section>
  );
}

/** Cards per day for the last 7 days, and the best-week record (calendar weeks) once there is one. */
function ThisWeek({ days, todayKey }: { days: DayRecord[]; todayKey: string }) {
  const bars = weekBars(days, todayKey);
  const largest = Math.max(...bars.map((bar) => bar.count));
  const total = bars.reduce((sum, bar) => sum + bar.count, 0);
  const dayName = (key: string) =>
    key === todayKey ? 'Today' : keyDate(key, { weekday: 'short' });
  const label = bars.map((bar) => `${dayName(bar.key)} ${bar.count}`).join(', ');
  return (
    <section class="card week" aria-labelledby="week-title">
      <div class="card-head">
        <h2 id="week-title" class="card-head__title">
          This week
        </h2>
        <span class="card-head__count">{`${plural(total, 'card')} in the last 7 days`}</span>
      </div>
      <div class="week__bars" role="img" aria-label={`Cards per day, last 7 days: ${label}`}>
        {bars.map((bar) => (
          <div key={bar.key} class="week__bar" aria-hidden="true">
            <span class="week__track">
              <span class="week__count">{bar.count}</span>
              <span
                class={bar.key === todayKey ? 'week__fill week__fill--today' : 'week__fill'}
                style={{ '--h': largest === 0 ? 0 : bar.count / largest }}
              />
            </span>
            <span class="week__day">{dayName(bar.key)}</span>
          </div>
        ))}
      </div>
      <WeekRecord days={days} todayKey={todayKey} />
    </section>
  );
}

/** The best-week line: cards since Monday against the best complete calendar week so far. */
function WeekRecord({ days, todayKey }: { days: DayRecord[]; todayKey: string }) {
  const record = bestWeek(days, todayKey);
  if (record === undefined) return null;
  const sofar = sinceMonday(days, todayKey);
  const toGo = record - sofar + 1;
  const line =
    sofar > record
      ? `Best week yet: ${count(sofar)} cards since Monday.`
      : `${plural(sofar, 'card')} since Monday; ${count(toGo)} more for your best week yet (record: ${count(record)}).`;
  return (
    <p class="week__record">
      <Icon name="trophy" />
      <span>{line}</span>
    </p>
  );
}

/** Day complete's look ahead: how many cards tomorrow's queue would hold now. */
function Tomorrow({ count }: { count: number }) {
  const line =
    count === 0 ? 'Nothing due tomorrow' : `About ${count} ${count === 1 ? 'card' : 'cards'}`;
  return (
    <section class="card today-tomorrow" aria-labelledby="today-tomorrow-title">
      <h2 id="today-tomorrow-title" class="today-tomorrow__title">
        Tomorrow
      </h2>
      <p>{line}</p>
    </section>
  );
}

/** Each level's mark in its circle: its place on the learning path, Sort's ⇄. */
const LEVEL_MARKS: Record<RoundLevel, string> = {
  new: '1',
  recognise: '2',
  sort: '⇄',
  build: '3',
  recall: '4',
  master: '5',
};

/** What a row shows: its name, its circle's level colour and mark, its games, and its status. */
interface RowLook {
  name: string;
  /** Whose colour fills its circle: a Keep going round is new words, so New words'. */
  level: RoundLevel;
  mark: ComponentChildren;
  /** Its games' short names: "Choice · Pick the word · Swipe". */
  games: string;
  /** What's left while open ("10 · 2 min"); on the right, only heard on the round to do now. */
  left: ComponentChildren;
}

/** How much of an open round is left: `fresh` before it starts, then "N of M left". */
function roundLeft(round: TodayRound, fresh: ComponentChildren): ComponentChildren {
  const left = round.total - round.done;
  return round.done > 0 ? `${left} of ${round.total} left` : fresh;
}

/**
 * A round of the day: its level ("Recognise"), its games, and "10 · 2 min" or "3 of 8 left · 1 min".
 * New words is named by its count ("5 new words"), and its `reason`, when given, takes its games'
 * place.
 */
function todayRow(round: LevelRound, reason?: string): RowLook {
  const isNew = round.level === 'new';
  const name = isNew ? plural(round.total, 'new word') : ROUND_NAMES[round.level];
  // The eye reads "10 · 2 min"; VoiceOver, with the hidden word, "10 cards · 2 min".
  const cards = (
    <>
      {round.total}
      <span class="visually-hidden">{round.total === 1 ? ' card' : ' cards'}</span>
    </>
  );
  return {
    name,
    level: round.level,
    mark: LEVEL_MARKS[round.level],
    games:
      (isNew && reason) || round.stages.map((stage) => GAME_SHORT_NAMES[stage.game]).join(' · '),
    left: (
      <>
        {roundLeft(round, cards)}
        {/* Non-breaking, so a wrapped status never leaves "· 12 min" alone or "min" apart. */}
        {`\u00a0· ${roundMinutes(round)}\u00a0min`}
      </>
    ),
  };
}

/**
 * The inactive first row when words wait to be learnt but the day has none: "No new words today"
 * over `reason`. Not a round: not a button, not counted, never the one to do now.
 */
const whyRow = (reason: string) => offRow('why', LEVEL_MARKS.new, 'No new words today', reason);

/** A grey row that isn't a button: its mark in a grey circle, its name over why it's off. */
function offRow(key: string, mark: string, name: string, reason: string) {
  return (
    <li key={key} class="round-row round-row--off">
      <span class="round-row__circle" aria-hidden="true">
        {mark}
      </span>
      <span class="round-row__text">
        <span class="round-row__name">{name}</span>
        <span class="visually-hidden"> — </span>
        <span class="round-row__meta">{reason}</span>
      </span>
    </li>
  );
}

/** Under the rows while any level offers Practise (the mockup's note). */
const PRACTICE_NOTE =
  'A level with nothing due still opens: Practise plays its words in its own games. ' +
  'Practice saves nothing, so your schedule, streak and Stats stay as they are.';

/** What a level row says is due: "Nothing due", "2 due in Build", "Done in Build". */
function levelDue({ joined, words }: Extract<TodayRow, { kind: 'practise' }>): string {
  if (joined) {
    const into = ROUND_NAMES[joined.into];
    return joined.left > 0 ? `${joined.left} due in ${into}` : `Done in ${into}`;
  }
  // Every word has a card waiting in today's rounds (either direction): nothing to play yet.
  return words.length > 0 ? 'Nothing due' : "Words in today's rounds";
}

/**
 * A review level's row when it has no round of its own. With words to practise, one button
 * ("Practise Recall — nothing due, 9 words"), never ringed and with no minutes, as practice counts
 * for nothing; with none (its due cards joined another round, or its words wait in today's
 * rounds), the same row, not a button; with no open words, grey "No words here yet".
 */
function levelRow(
  row: Exclude<TodayRow, { kind: 'round' }>,
  onPractise: (level: ReviewLevel) => void,
) {
  const key = `level-${row.level}`;
  const name = ROUND_NAMES[row.level];
  if (row.kind === 'empty') return offRow(key, LEVEL_MARKS[row.level], name, 'No words here yet');
  const due = levelDue(row);
  const words = practiceWords(row);
  const count = words.length > 0 ? plural(words.length, 'word') : undefined;
  return levelLookRow({
    key,
    name,
    circle: (
      <span class={`round-row__circle round-row__circle--${row.level}`} aria-hidden="true">
        {LEVEL_MARKS[row.level]}
      </span>
    ),
    // The eye reads "Nothing due · 9 words"; VoiceOver "nothing due, 9 words", after the name.
    seen: count ? `${due} · ${count}` : due,
    heard: due.charAt(0).toLowerCase() + due.slice(1) + (count ? `, ${count}` : ''),
    onPractise: count ? () => onPractise(row.level) : undefined,
  });
}

/**
 * A row that opens a level's practice when given `onPractise`: its circle, its name over a meta
 * the eye reads as `seen` and VoiceOver as `heard`, then "Practise ›" ("Practise Recall — nothing
 * due, 9 words"); without it, the same row, not a button. `done`: a done round's green meta.
 */
function levelLookRow(props: {
  key: string;
  name: string;
  circle: ComponentChildren;
  seen: string;
  heard: string;
  done?: boolean;
  onPractise?: () => void;
}) {
  const { key, name, circle, done, onPractise } = props;
  const text = (
    <span class="round-row__text">
      <span class="round-row__name">{name}</span>
      <span class="visually-hidden"> — </span>
      <span class={done ? 'round-row__meta round-row__meta--done' : 'round-row__meta'}>
        <span aria-hidden="true">{props.seen}</span>
        <span class="visually-hidden">{props.heard}</span>
      </span>
    </span>
  );
  const li = done ? 'round-row round-row--done' : 'round-row';
  if (!onPractise) {
    return (
      <li key={key} class={li}>
        {circle}
        {text}
      </li>
    );
  }
  return (
    <li key={key} class={li}>
      <button type="button" class="round-row__button" onClick={onPractise}>
        {circle}
        <span class="visually-hidden">Practise </span>
        {text}
        <span class="round-row__status round-row__status--practise" aria-hidden="true">
          Practise ›
        </span>
      </button>
    </li>
  );
}

/** A Keep going round: "More new words", its game's icon and name, "5 left". */
function extraRow(round: TodayRound): RowLook {
  const { game } = round.stages[0];
  return {
    name: KIND_NAMES.extra,
    level: 'new',
    mark: <Icon name={GAME_ICONS[game]} />,
    games: GAME_SHORT_NAMES[game],
    left: roundLeft(round, `${round.total} left`),
  };
}

/**
 * A round's row: one button that opens it, holding its circle, its name over its games, and what's
 * left ("Start ›" on the round to do now); once done, a green ✓ and "9 of 11 right", not a button,
 * or, given `done` (a review level's done round, or Sort's), "Done · 9 of 11 right" in its games' place,
 * opening its level's practice when `done.onPractise` is given. A plain function, not a component,
 * so the list holds its keyed <li> directly.
 */
function roundRow(props: {
  key: string;
  round: TodayRound;
  row: RowLook;
  onStart: () => void;
  /** The round to do now: a coral ring, and "Start ›" for its status. */
  now: boolean;
  done?: { onPractise?: () => void };
}) {
  const { key, round, row, onStart, now, done } = props;
  const right = `${round.right} of ${round.total} right`;
  if (done) {
    return levelLookRow({
      key,
      name: row.name,
      circle: (
        <span class="round-row__circle round-row__circle--done" aria-hidden="true">
          ✓
        </span>
      ),
      seen: `Done · ${right}`,
      heard: `done, ${right}`,
      done: true,
      onPractise: done.onPractise,
    });
  }
  // The hidden lead, dash and comma make an open row one phrase for VoiceOver: "Start Recognise —
  // Choice · Pick the word, 11 cards · 2 min".
  const text = (
    <span class="round-row__text">
      <span class="round-row__name">{row.name}</span>
      <span class="visually-hidden"> — </span>
      <span class="round-row__meta">{row.games}</span>
      <span class="visually-hidden">,</span>
    </span>
  );
  if (round.complete) {
    return (
      <li key={key} class="round-row round-row--done">
        <span class="round-row__circle round-row__circle--done" aria-hidden="true">
          ✓
        </span>
        {text}
        <span class="round-row__status round-row__status--done">
          <span class="visually-hidden">done, </span>
          {right}
        </span>
      </li>
    );
  }
  // Part-done: some cards answered, so the round picks up where it was left.
  const action = round.done > 0 ? 'Continue' : 'Start';
  return (
    <li key={key} class="round-row">
      <button
        type="button"
        class={now ? 'round-row__button round-row__button--now' : 'round-row__button'}
        onClick={onStart}
      >
        <span class={`round-row__circle round-row__circle--${row.level}`} aria-hidden="true">
          {row.mark}
        </span>
        <span class="visually-hidden">{`${action} `}</span>
        {text}
        {now ? (
          <span class="round-row__status">
            <span aria-hidden="true">{`${action} ›`}</span>
            <span class="visually-hidden">{row.left}, up next</span>
          </span>
        ) : (
          <span class="round-row__status">{row.left}</span>
        )}
      </button>
    </li>
  );
}

/** Keep going's last tile, and the round it opens (its line and Round done). */
const MIX_UPS = 'Words you mix up';

/** One Keep going tile: its key stays with the offer, so a tile going never moves focus to another. */
type KeepGoingOffer = Parameters<typeof KeepGoingTile>[0] & {
  key: 'ahead' | 'learn' | 'practise' | 'mixUps';
};

/** The offers there are, in the design's order (each slot false when it has nothing to offer). */
const keepGoingOffers = (slots: (KeepGoingOffer | false)[]): KeepGoingOffer[] =>
  slots.filter((slot): slot is KeepGoingOffer => slot !== false);

/**
 * After Day complete: a tile per offer, each with what it does and its minutes: tomorrow's cards
 * now (they count), new words beyond the daily cap (they count), practice over the weakest words
 * and the words you mix up (both save nothing). The day stays done.
 */
function KeepGoing(props: {
  offers: KeepGoingOffer[];
  error: string | undefined;
  /** Overdue cards still wait for a catch-up share, so no new words are offered. */
  catchingUp: boolean;
}) {
  const { offers, error, catchingUp } = props;
  return (
    <section class="card keep-going" aria-labelledby="keep-going-title">
      <h3 id="keep-going-title" class="keep-going__title">
        Keep going
      </h3>
      <p class="keep-going__note">
        {catchingUp ? `Today stays done. ${NEW_WORDS_WAIT}.` : 'Today stays done.'}
      </p>
      {error && (
        <p class="inline-alert" role="alert">
          {error}
        </p>
      )}
      {offers.map(({ key, ...tile }) => (
        <KeepGoingTile key={key} {...tile} />
      ))}
    </section>
  );
}

/** One Keep going offer as a button VoiceOver reads as one phrase: "name — what it does, N min". */
function KeepGoingTile(props: {
  icon: IconName;
  name: string;
  what: string;
  minutes: number;
  onClick: () => void;
}) {
  return (
    <button type="button" class="keep-going__tile" onClick={props.onClick}>
      <Icon name={props.icon} />
      <span class="keep-going__tile-text">
        <span class="keep-going__tile-name">{props.name}</span>
        <span class="visually-hidden"> — </span>
        <span class="keep-going__tile-what">{props.what}</span>
        <span class="visually-hidden">,</span>
      </span>
      <span class="keep-going__tile-time">{`${props.minutes} min`}</span>
    </button>
  );
}

/**
 * The open decks run low or have no new words left: says which (`deck`, the start of `text`, in
 * bold), and opens Add words with the line.
 */
function MoreWordsNote(props: {
  text: string;
  deck?: string;
  onMoreWords: (line: string) => void;
}) {
  const { text, deck } = props;
  return (
    <div class="card more-words-note" role="note">
      <p>
        {deck ? (
          <>
            <strong>{deck}</strong>
            {text.slice(deck.length)}
          </>
        ) : (
          text
        )}
      </p>
      <button
        type="button"
        class="btn btn--ghost btn--block"
        onClick={() => props.onMoreWords(text)}
      >
        Add words
      </button>
    </div>
  );
}

/** "2 decks paused", a link to the Decks screen; nothing while no deck with words is paused. */
function PausedLine(props: { cards: StoredCard[]; paused?: string[]; onDecks: () => void }) {
  const decks = deckNames(props.cards);
  const count = decks.filter((deck) => isListedDeck(props.paused ?? [], deck)).length;
  if (count === 0) return null;
  const line =
    count === decks.length
      ? 'All your decks are paused'
      : `${count} ${count === 1 ? 'deck' : 'decks'} paused`;
  return (
    <button type="button" class="btn btn--ghost today-paused" onClick={props.onDecks}>
      {line}
    </button>
  );
}

/** After time away: today's catch-up share and how many more days the rest takes. */
function CatchUp({ today, left }: { today: number; left: number }) {
  const days = Math.ceil(left / CATCH_UP_PER_DAY);
  const over = days === 1 ? 'the next day' : `the next ${days} days`;
  return <p class="today-job__catch-up">{`Catching up: ${today} today, the rest over ${over}`}</p>;
}

/** The streak pill. `ticks`: the number pops in. */
function Streak({ days, ticks = false }: { days: number; ticks?: boolean }) {
  return (
    <p class="today-streak">
      <span aria-hidden="true">🔥</span>{' '}
      {ticks ? <span class="today-streak__count motion-pop">{days}</span> : days}-day streak
    </p>
  );
}

/** Why a streak survived a missed day; nothing when none was missed. */
function Forgiven({ forgiven, pending }: StreakFreeze) {
  const line = pending
    ? "Finish today and yesterday's miss is forgiven"
    : forgiven > 0 && `${forgiven} missed ${forgiven === 1 ? 'day' : 'days'} forgiven`;
  return line ? <p class="today-job__forgiven">{line}</p> : null;
}

/** The shortcut buttons, each an icon in its colour (`--{css}` modifier) over its label. */
const SHORTCUTS = [
  { label: 'Words', icon: 'cards', css: 'words', action: 'onWords' },
  { label: 'Add', icon: 'plus', css: 'add', action: 'onAddWord' },
  { label: 'Stats', icon: 'chart-bar', css: 'stats', action: 'onStats' },
] as const;

/**
 * Words, Add and Stats under the rows. `page`: the row sits on the page rather than in the job card,
 * so each chip takes the card colour and an edge to stand off it.
 */
function Shortcuts(props: {
  page: boolean;
  onWords: () => void;
  onAddWord: () => void;
  onStats: () => void;
}) {
  return (
    <nav
      class={`today-shortcuts${props.page ? ' today-shortcuts--page' : ''}`}
      aria-label="Shortcuts"
    >
      {SHORTCUTS.map(({ label, icon, css, action }) => (
        <button
          key={css}
          type="button"
          class={`btn btn--shortcut btn--shortcut--${css}`}
          onClick={props[action]}
        >
          <span class="btn--shortcut__icon" aria-hidden="true">
            <Icon name={icon} />
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}

/** A tile in Today's bottom grid: its label, and a muted sub-line VoiceOver reads after a comma. */
function Tile(props: { label: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" class="btn btn--tile" onClick={props.onClick}>
      {props.label}
      {props.sub && (
        <>
          <span class="visually-hidden">, </span>
          <span class="today-tile__sub">{props.sub}</span>
        </>
      )}
    </button>
  );
}

/**
 * Words mastered, at the top of Today: how many of the active words (every deck; archived left out)
 * are at Master, over a gold bar, and "+N this week" once the log is read and N is 1 or more. The
 * bar is hidden from VoiceOver: the count says the same.
 */
function WordsMastered({ cards, week }: { cards: StoredCard[]; week: number | undefined }) {
  const total = levelCounts(cards).reduce((sum, n) => sum + n, 0);
  const mastered = wordsMastered(cards);
  return (
    <section class="card mastered" aria-labelledby="mastered-title">
      <div class="card-head">
        <h2 id="mastered-title" class="mastered__title">
          Words mastered
        </h2>
        {week !== undefined && week > 0 && (
          <span class="mastered__week">{`+${count(week)} this week`}</span>
        )}
      </div>
      <p class="mastered__count">
        <span class="mastered__number">{count(mastered)}</span>
        {` of ${count(total)} ${total === 1 ? 'word' : 'words'}`}
      </p>
      <div class="mastered__track" aria-hidden="true">
        <span class="mastered__fill" style={{ '--mastered': mastered / total }} />
      </div>
    </section>
  );
}

/**
 * Since you started: words met, a growth line by week once two full weeks exist, then right
 * answers, mastered and best streak. Nothing before the first day record or the first word met.
 */
function SinceStarted({
  days,
  cards,
  streakCards,
  now,
}: {
  days: DayRecord[];
  cards: StoredCard[];
  /** `cards` with the reverses the streak judges days by (TodayBody). */
  streakCards: StoredCard[];
  now: number;
}) {
  const start = startDay(days);
  const met = wordsMet(cards);
  if (!start || met === 0) return null;
  const todayKey = localDayKey(now);
  const weeks = metByWeek(days, todayKey);
  return (
    <section class="card since" aria-labelledby="since-title">
      <h2 id="since-title" class="since__kicker">
        {`Since you started · ${keyDate(start, { day: 'numeric', month: 'short' })}`}
      </h2>
      <div class="since__head">
        <p class="since__met">
          <span class="since__count motion-pop">{count(met)}</span> words met
        </p>
        {weeks.length > 0 && <GrowthLine weeks={weeks} start={start} />}
      </div>
      <ul class="stat-tiles since__tiles">
        <StatTile value={count(rightAnswers(days))} label="right answers" />
        <StatTile value={count(wordsMastered(cards))} label="mastered" />
        <StatTile value={count(bestStreak(days, streakCards, todayKey))} label="best streak" />
      </ul>
    </section>
  );
}

/** Words met at the end of each full week, as a line VoiceOver reads as one sentence. */
function GrowthLine({ weeks, start }: { weeks: number[]; start: string }) {
  const { line, area } = growthPath(weeks);
  const label =
    `Words met by week since ${keyDate(start, { day: 'numeric', month: 'long' })}: ` +
    `${count(weeks[0])} in week 1, ${count(weeks.at(-1)!)} in week ${weeks.length}`;
  return (
    <svg class="since__line" role="img" aria-label={label} viewBox={GROWTH_VIEWBOX}>
      <path class="since__area" d={area} />
      <path class="since__stroke" d={line} />
    </svg>
  );
}

/**
 * Today's section: the Today line, as the mock-up's (a large "Today", which VoiceOver hears as the
 * heading "Today's job" so the hidden h1 stays the screen's one Today heading, with the day's
 * count); then, from the first complete day, the streak pill and why a missed day didn't break it,
 * on a row of their own so the pill keeps one place; then the cards it holds.
 */
function TodaySection(props: {
  streak: number;
  freeze: StreakFreeze;
  count?: string;
  ticks?: boolean;
  children: ComponentChildren;
}) {
  return (
    <section class="today-job" aria-labelledby="today-job-title">
      <div class="today-job__head">
        <h2 id="today-job-title" class="today-job__title">
          <span aria-hidden="true">Today</span>
          <span class="visually-hidden">Today's job</span>
        </h2>
        {props.count && <span class="today-job__count">{props.count}</span>}
      </div>
      {props.streak > 0 && (
        <div class="today-job__streak">
          <Streak days={props.streak} ticks={props.ticks} />
          <Forgiven {...props.freeze} />
        </div>
      )}
      {props.children}
    </section>
  );
}

/**
 * When cards come next on a day with none, from the open cards and the daily goal at `pace`: new cards in
 * tomorrow's queue, the next review's date, or none open at all.
 */
function nothingDueNote(cards: StoredCard[], now: number, goal: Goal, pace: OwnPace): string {
  const active = cards.filter((card) => !card.archived);
  // Cards there are, but none open: they're archived or in a paused deck.
  if (active.length === 0) return 'Nothing to study while your decks are paused.';
  // Tomorrow's reviews can fill the goal (or be a catch-up), leaving new cards waiting longer.
  if (queueFor(active, nextLocalMidnight(now), goal, pace).newCards.length > 0) {
    return "New cards join tomorrow's queue.";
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
  // `decks`: opened on the Decks screen (Today's paused-decks line).
  | { screen: 'words'; decks?: true }
  | { screen: 'stats' }
  | { screen: 'journey' }
  | { screen: 'backup' }
  | { screen: 'settings' }
  | RoundMode
  // Test it first, before the New words or Keep going round `then`.
  | { screen: 'test'; then: RoundMode }
  // Keep going's practice, over the weakest words.
  | { screen: 'practice' }
  // A level's practice, from its row on Today (saves nothing).
  | { screen: 'levelPractice'; level: ReviewLevel }
  // Keep going's Review ahead, over the cards its tile picked (in memory, so Stop or a reload
  // leaves it).
  | { screen: 'ahead'; keys: string[] }
  // Keep going's Words you mix up, over the pairs its tile was given (in memory, as Review ahead).
  | { screen: 'mixUps'; pairs: MixUp[] }
  // Add words, from the notice when the open decks run low or out; `line` is the notice's.
  | { screen: 'moreWords'; line?: string };

type RoundMode =
  | { screen: 'round'; index: number }
  // A Keep going round, by its place among the extra rounds (their own index space).
  | { screen: 'extra'; index: number };

/** The round a round mode opens, from the day as it is now. */
const runningAt = (state: TodayState | undefined, mode: RoundMode) =>
  mode.screen === 'round' ? roundAt(state, mode.index) : extraRoundAt(state, mode.index);

/**
 * A round's start, through Test it first when the round has new words to ask. Storage that can't
 * be read opens the round as before: a reload couldn't tell which words were shown, and would test
 * a just-seen word. Any other mode is returned as it is.
 */
export function throughTest(state: TodayState | undefined, mode: Mode): Mode {
  if (mode.screen !== 'round' && mode.screen !== 'extra') return mode;
  const running = runningAt(state, mode);
  const shown = running && readShown(running.day.day);
  const toTest = running && shown ? testWords(running.round, running.day, shown) : [];
  return toTest.length > 0 ? { screen: 'test', then: mode } : mode;
}

/**
 * What to show for `mode`. A round that no longer exists (a reload landed in the same render as
 * Start and left fewer rounds), or Stats or Backup without a loaded day, shows the checklist.
 */
export function screenFor(mode: Mode, state: TodayState | undefined) {
  if (mode.screen === 'import') return { name: 'import' } as const;
  if (mode.screen === 'add') return { name: 'add' } as const;
  if (mode.screen === 'settings') return { name: 'settings' } as const;
  if (mode.screen === 'stats' && state?.status === 'ready') {
    const { cards, streak, reverseDecks = [], paused = [] } = state;
    return { name: 'stats', cards, streak, reverseDecks, paused } as const;
  }
  if (mode.screen === 'backup' && state?.status === 'ready') return { name: 'backup' } as const;
  if (mode.screen === 'moreWords' && state?.status === 'ready') {
    const { cards, reverseDecks = [], paused = [] } = state;
    return { name: 'moreWords', cards, paused, reverseDecks, line: mode.line } as const;
  }
  if (mode.screen === 'journey' && state?.status === 'ready') {
    return { name: 'journey', cards: state.cards, day: state.day } as const;
  }
  if (mode.screen === 'words' && state?.status === 'ready') {
    const { cards, day } = state;
    return { name: 'words', cards, day, ...(mode.decks && { decks: true as const }) } as const;
  }
  if (mode.screen === 'test') {
    const test = runningAt(state, mode.then);
    if (test) return { name: 'test', test } as const;
  }
  if (mode.screen === 'round' || mode.screen === 'extra') {
    const running = runningAt(state, mode);
    if (running) return { name: `${mode.screen}-${mode.index}`, running } as const;
  }
  if (mode.screen === 'ahead') {
    const running = aheadRoundAt(state, mode.keys);
    if (running) return { name: 'ahead', running, save: recordAheadAnswer } as const;
  }
  if (mode.screen === 'practice') {
    const practice = practiceAt(state, PRACTICE_SIZE);
    if (practice) return { name: 'practice', practice } as const;
  }
  // Not `running`: practice keeps no re-asks for the day and comes back without celebrating.
  if (mode.screen === 'levelPractice') {
    const practice = levelPracticeAt(state, mode.level);
    if (practice) return { name: 'levelPractice', practice } as const;
  }
  if (mode.screen === 'mixUps') {
    const mixUps = mixUpsAt(state, mode.pairs);
    if (mixUps) return { name: 'mixUps', mixUps } as const;
  }
  const celebrate =
    mode.screen === 'today' &&
    mode.celebrate === true &&
    state?.status === 'ready' &&
    state.day !== undefined &&
    roundsComplete(state.day, openCards(state));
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
 * The kept re-asks after a word edited in a round moved key `from` → `to`, both directions (its
 * reverse card's too). The running round's own keys are left alone: its re-asks come back on exit
 * under the new key, and keepReasks drops the old one; re-keying it here too would keep a re-ask
 * already answered.
 */
export const keptAfterEdit = (
  kept: KeptReasks,
  roundKeys: string[],
  from: string,
  to: string,
): KeptReasks =>
  [
    [from, to],
    [reverseKey(from), reverseKey(to)],
  ].reduce(
    (current, [old, moved]) => (roundKeys.includes(old) ? current : rekeyKept(current, old, moved)),
    kept,
  );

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
  // The backup prompt's flags live in localStorage: a dismissal bumps this to show it at once.
  const [, setPromptDismissals] = useState(0);
  // Not now hides the coach at once, even when storage refuses to remember it.
  const [coachHidden, setCoachHidden] = useState(false);
  const [welcomed, setWelcomed] = useState(() => readSettings().welcomed);
  // Your words' deck chip: kept while Today stays mounted, so a trip to Stats or a round keeps it.
  const [progressDeck, setProgressDeck] = useState<string>();
  const [weekMastered, setWeekMastered] = useState<number>();
  const [mixUps, setMixUps] = useState<MixUp[]>();
  const shown = screenFor(mode, state);
  // Display only: decisions below still read `state`, which is cleared on every return so a Start
  // can't act on the day from before a round. An error clears it, so Retry shows no old day.
  const lastReady = useRef<ReadyToday | undefined>(undefined);
  if (state) lastReady.current = state.status === 'ready' ? state : undefined;
  const onScreen = state ?? lastReady.current;
  // The newest day Test it first saved, so its exit reads that day even when onExit comes before
  // Today re-renders (the acceptance tests call onDay and onExit from one set of props).
  const latest = useRef(state);
  latest.current = state;
  const running = 'running' in shown ? shown.running : undefined;
  // Drop a round, Stats or Backup request that fell back to the checklist, so a later reload can't open
  // it unasked.
  useEffect(() => {
    if (mode.screen !== 'today' && shown.name === 'today') setMode({ screen: 'today' });
  }, [mode, shown.name]);
  // Only on the checklist and Add words (which writes cards): a round keeps the day it started with.
  useEffect(
    () => (shown.name === 'today' || shown.name === 'moreWords' ? trackToday(setState) : undefined),
    [shown.name, attempt],
  );
  // Count on the app icon: the Today line's cards left, set on each load (0 clears it). Returning
  // from Settings, Word list or a round reloads Today, so their changes show here.
  const readyState = state?.status === 'ready' ? state : undefined;
  useEffect(() => {
    if (!readyState || !readSettings().appBadge) return;
    showCount(badgeCount(readyState.day, openCards(readyState)));
  }, [readyState]);
  // After Today shows: the log for "+N this week", re-read on each reload; the last number stays meanwhile.
  // Keyed on the cards and the day, not the state: each Test it first answer changes the state.
  const readyCards = state?.status === 'ready' ? state.cards : undefined;
  const readyDay = state?.status === 'ready' ? state.day?.day : undefined;
  useEffect(() => {
    if (!readyCards) return undefined;
    return trackWeekMastered(readyCards, readyDay ?? localDayKey(Date.now()), setWeekMastered);
  }, [readyCards, readyDay]);
  // The pairs for Words you mix up, read the same way: a round's end reloads, so its picks count on
  // return. A read landing after a later reload is dropped; a failed one leaves no tile.
  useEffect(() => {
    if (state?.status !== 'ready' || !readyDay) return undefined;
    let current = true;
    void readMixUps(readyDay, openCards(state)).then(
      (pairs) => current && setMixUps(pairs),
      () => current && setMixUps(undefined),
    );
    return () => {
      current = false;
    };
  }, [readyCards, readyDay]);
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
    leaveRound(mode.screen);
  };
  // A day round comes back with the celebrate flag; Keep going's rounds and practice without.
  const leaveRound = (screen: Mode['screen']) => {
    if (screen !== 'round') return backToToday();
    setState(undefined);
    setMode({ screen: 'today', celebrate: true });
  };
  // Test it first's day after each save, so the next word (a replacement too) comes from it.
  const testedDay = (day: DayRecord) => {
    latest.current = withDay(latest.current, day);
    setState(latest.current);
  };
  // Stop goes back to Today, as in a round. A finished test opens the round over the words left,
  // without asking storage (which may refuse writes); with none left, it leaves as the round would.
  const leaveTest = (then: RoundMode, finished: boolean) => {
    if (!finished) return backToToday();
    const running = runningAt(latest.current, then);
    if (running && !running.round.complete) return setMode(then);
    leaveRound(then.screen);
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
    const index = openExtraRound(result.day, state?.status === 'ready' ? openCards(state) : []);
    setState((current) => withDay(current, result.day));
    setMode((current) => throughTest(withDay(state, result.day), learnMoreMode(current, index)));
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

  // For the Deck fields (Add, Edit word in a round, Paste): the last loaded day's decks.
  const decks = onScreen?.status === 'ready' ? deckNames(onScreen.cards) : [];
  let screen;
  if (shown.name === 'test' && mode.screen === 'test') {
    const settings = readSettings();
    const { then } = mode;
    screen = (
      <TestFirst
        round={shown.test.round}
        day={shown.test.day}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
        autoAdvance={settings.autoAdvance}
        onDay={testedDay}
        onExit={(finished) => leaveTest(then, finished)}
      />
    );
  } else if (running) {
    const settings = readSettings();
    screen = (
      <Round
        day={running.day}
        stages={running.round.stages}
        pool={running.pool}
        fronts={running.fronts}
        words={running.words}
        reasks={kept.day === running.day.day ? kept.keys : []}
        title={running.title}
        steps={state?.status === 'ready' ? stepsOf(state.cards) : undefined}
        save={'save' in shown ? shown.save : undefined}
        onExit={exitRound}
        onEdited={editedInRound}
        decks={decks}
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
        fronts={shown.practice.fronts}
        game="choice"
        practice
        onExit={exitRound}
        onEdited={editedInRound}
        decks={decks}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
        autoAdvance={settings.autoAdvance}
      />
    );
  } else if (shown.name === 'levelPractice') {
    const settings = readSettings();
    // Only its stages: the round's own done/right count today's answers (practice plays them anew).
    screen = (
      <Round
        day={shown.practice.day}
        stages={shown.practice.round.stages}
        pool={shown.practice.pool}
        fronts={shown.practice.fronts}
        words={shown.practice.words}
        title={shown.practice.title}
        practice
        onExit={exitRound}
        onEdited={editedInRound}
        decks={decks}
        accentsMustMatch={settings.accentsMustMatch}
        sound={settings.sound}
        autoAdvance={settings.autoAdvance}
      />
    );
  } else if (shown.name === 'mixUps') {
    const settings = readSettings();
    screen = (
      <Round
        day={shown.mixUps.day}
        stages={mixUpStages(shown.mixUps.cards)}
        pool={shown.mixUps.pool}
        fronts={shown.mixUps.fronts}
        partners={shown.mixUps.partners}
        title={MIX_UPS}
        practice
        onExit={exitRound}
        onEdited={editedInRound}
        decks={decks}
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
        startOnDecks={shown.decks}
      />
    );
  } else if (shown.name === 'add') {
    screen = <CardFormScreen decks={decks} onSaved={backToToday} onCancel={backToToday} />;
  } else if (shown.name === 'import') {
    screen = <ImportScreen decks={decks} onDone={backToToday} />;
  } else if (shown.name === 'settings') {
    screen = <SettingsScreen onBack={backToToday} />;
  } else if (shown.name === 'backup') {
    screen = <BackupScreen onBack={backToToday} />;
  } else if (shown.name === 'stats') {
    screen = (
      <StatsScreen
        cards={shown.cards}
        streak={shown.streak}
        reverseDecks={shown.reverseDecks}
        paused={shown.paused}
        onBack={() => setMode({ screen: 'today' })}
      />
    );
  } else if (shown.name === 'moreWords') {
    screen = (
      <MoreWordsScreen
        cards={shown.cards}
        paused={shown.paused}
        reverseDecks={shown.reverseDecks}
        line={shown.line}
        onBack={() => setMode({ screen: 'today' })}
        onDone={backToToday}
        onAdded={() => setAttempt((n) => n + 1)}
        onDecks={() => setMode({ screen: 'words', decks: true })}
        onImport={() => setMode({ screen: 'import' })}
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
    // From what's on screen, as the reminder is, so neither flickers while the day reloads.
    const ready = onScreen?.status === 'ready' ? onScreen : undefined;
    const now = Date.now();
    // Read on every render, so coming back from a saved backup clears the reminder and the prompt.
    const lastBackupAt = readLastBackupAt();
    // The loaded day, as the streak pill uses: after midnight it waits for the reload.
    const shownDay = ready?.day?.day ?? localDayKey(now);
    const prompt = ready ? backupPrompt({ ...ready, lastBackupAt, now }) : [];
    const dismissPrompt = (snooze: boolean) => {
      dismissBackupPrompt(prompt, shownDay, { snooze });
      setPromptDismissals((n) => n + 1);
    };
    screen = (
      <TodayView
        state={state}
        weekMastered={weekMastered}
        celebrate={celebrate}
        goal={readGoal()}
        onStart={(index) => setMode(throughTest(state, { screen: 'round', index }))}
        onStartExtra={(index) => setMode(throughTest(state, { screen: 'extra', index }))}
        onLearnMore={() => day && void learnMore(day)}
        onPractise={() => setMode({ screen: 'practice' })}
        onPractiseLevel={(level) => setMode({ screen: 'levelPractice', level })}
        onReviewAhead={(keys) => setMode({ screen: 'ahead', keys })}
        mixUps={mixUps}
        onMixUps={(pairs) => setMode({ screen: 'mixUps', pairs })}
        onMoreWords={(line) => setMode({ screen: 'moreWords', line })}
        learnError={learnError}
        onAddDeck={(deck) => void addDeck(deck)}
        onAddWord={() => setMode({ screen: 'add' })}
        onWords={() => setMode({ screen: 'words' })}
        onDecks={() => setMode({ screen: 'words', decks: true })}
        deckBusy={deckBusy}
        deckError={deckError}
        onImport={() => setMode({ screen: 'import' })}
        onStats={() => setMode({ screen: 'stats' })}
        onJourney={() => setMode({ screen: 'journey' })}
        chosenDeck={progressDeck}
        onChooseDeck={setProgressDeck}
        onBackup={() => setMode({ screen: 'backup' })}
        onSettings={() => setMode({ screen: 'settings' })}
        previous={lastReady.current}
        lastBackupAt={lastBackupAt}
        backupDue={
          ready !== undefined &&
          !reminderSnoozed(shownDay) &&
          isBackupDue(lastBackupAt, ready.cards, now)
        }
        backupPrompt={prompt}
        onPromptBackup={() => {
          dismissPrompt(false);
          setMode({ screen: 'backup' });
        }}
        onPromptNotNow={() => dismissPrompt(true)}
        installCoach={
          !coachHidden && coachShown(globalThis.window, now)
            ? {
                onNotNow: () => {
                  hideCoach(now);
                  setCoachHidden(true);
                  setFocusHeading((n) => n + 1); // the focused Not now goes with the card
                },
              }
            : undefined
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
