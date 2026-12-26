import { useEffect, useState } from 'preact/hooks';
import { count, plural } from '../import/ImportScreen';
import { DeckChips, deckShown } from '../decks/DeckChips';
import { Icon } from '../design/Icon';
import { StatTile } from '../design/StatTile';
import { nextLocalMidnight } from '../schedule/day';
import { MATURE_DAYS } from '../schedule/stage';
import { withReverses } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import {
  ACCURACY_DAYS,
  accuracy,
  cardStates,
  forecast,
  FORECAST_DAYS,
  heatmap,
  HEATMAP_WEEKS,
  LEARNT_POINTS,
  learntByDay,
  percentRight,
  weekRecap,
} from './stats';
import { SlippingWords } from './SlippingWords';
import { YourWeek } from './YourWeek';
import { loadStats, type StatsState } from './statsActions';

interface StatsViewProps {
  /** Undefined while loading. */
  state: StatsState | undefined;
  cards: StoredCard[];
  streak: number;
  /** The decks asked back to front too: their reverse reviews are forecast with the words. */
  reverseDecks?: string[];
  /** The paused decks: their words stay out of Words that keep slipping, as out of Practise. */
  paused?: string[];
  now: number;
  onBack: () => void;
  onRetry: () => void;
  /** The deck the Cards row and Words learnt show; undefined = All (see deckShown). */
  chosenDeck?: string;
  /** The deck picker: the deck's name, or undefined for All. */
  onChooseDeck?: (deck: string | undefined) => void;
}

/** The Stats screen for a given state; `StatsScreen` loads it. */
export function StatsView(props: StatsViewProps) {
  // The same first child in every branch, so focus lands on it while Stats is still loading.
  return (
    <section class="stats">
      <h2 class="screen-title" data-focus="screen" tabIndex={-1}>
        Stats
      </h2>
      <StatsContent {...props} />
    </section>
  );
}

function StatsContent(props: StatsViewProps) {
  const { state, cards, streak, now, onBack, onRetry, onChooseDeck = () => {} } = props;
  const { reverseDecks = [] } = props; // optional, so older StatsView fixtures need no change
  const back = (
    <button type="button" class="btn btn--ghost btn--block" onClick={onBack}>
      <Icon name="arrow-left" />
      Back
    </button>
  );
  if (!state) {
    return (
      <>
        <p class="muted" role="status">
          Loading…
        </p>
        {back}
      </>
    );
  }
  if (state.status === 'error') {
    return (
      <>
        <section class="card stats-card">
          <p class="inline-alert" role="alert">
            {state.message}
          </p>
          <button type="button" class="btn btn--block" onClick={onRetry}>
            Try again
          </button>
        </section>
        {back}
      </>
    );
  }
  // The picker filters by each card's deck now, so a moved word counts in its new deck all along.
  const { decks, chosen, shown } = deckShown(cards, props.chosenDeck);
  const ofDeck = (title: string) => (chosen === undefined ? title : `${title} · ${chosen}`);
  const states = cardStates(shown);
  return (
    <>
      {/* Your week leads (M12 Gate 0: "at the top of Stats"), then streak and accuracy. */}
      <YourWeek
        {...weekRecap(state.days, state.log, cards, state.todayKey)}
        todayKey={state.todayKey}
      />
      <section class="card stats-card">
        <ul class="stat-tiles">
          <StatTile label="Streak" value={plural(streak, 'day')} />
          <AccuracyTile {...accuracy(state.days, state.todayKey)} />
        </ul>
      </section>
      {decks.length > 1 && (
        <section class="card stats-card">
          <h3>Deck</h3>
          <DeckChips decks={decks} chosen={chosen} onChoose={onChooseDeck} />
        </section>
      )}
      <section class="card stats-card">
        <h3>{ofDeck('Cards')}</h3>
        <ul class="stat-tiles">
          <StatTile label="New" value={count(states.new)} />
          <StatTile label="Learning" value={count(states.learning)} />
          <StatTile label="Mature" value={count(states.learnt)} note={`${MATURE_DAYS}+ days`} />
        </ul>
      </section>
      <WordsLearnt
        title={ofDeck('Words learnt')}
        points={learntByDay(state.log, shown, state.todayKey)}
      />
      <SlippingWords
        title={ofDeck('Words that keep slipping')}
        cards={shown}
        paused={props.paused ?? []}
      />
      <section class="card stats-card">
        <h3>{`Next ${FORECAST_DAYS} days`}</h3>
        <Forecast counts={forecast(withReverses(cards, reverseDecks), now)} now={now} />
      </section>
      <section class="card stats-card">
        <h3>{`Last ${HEATMAP_WEEKS} weeks`}</h3>
        <Heatmap cells={heatmap(state.days, state.todayKey)} />
      </section>
      {back}
    </>
  );
}

function AccuracyTile({ answered, right }: { answered: number; right: number }) {
  if (answered === 0) return <StatTile label="Accuracy" value="—" note="No answers yet" />;
  const note = `of ${plural(answered, 'answer')}, last ${ACCURACY_DAYS} days`;
  return <StatTile label="Accuracy" value={`${percentRight(answered, right)}%`} note={note} />;
}

const LEARNT_SPAN = `${LEARNT_POINTS - 1} days`;

/** How the count moved over the chart: "+3 in 30 days", "−1 in 30 days" or no change. */
function learntChange(change: number): string {
  if (change > 0) return `+${change} in ${LEARNT_SPAN}`;
  if (change < 0) return `\u2212${-change} in ${LEARNT_SPAN}`;
  return `No change in ${LEARNT_SPAN}`;
}

/** Words learnt at the end of each day, oldest on the left; flat with a note until one is. */
function WordsLearnt(props: { title: string; points: ReturnType<typeof learntByDay> }) {
  const { title, points } = props;
  const counts = points.map((point) => point.learnt);
  const [first, last, max] = [counts[0], counts[counts.length - 1], Math.max(...counts)];
  const label = `Words learnt over the last ${LEARNT_SPAN}: ${max === 0 ? 'none yet' : `from ${first} to ${last}`}`;
  const note =
    max === 0
      ? `A word counts as learnt once its gap reaches ${MATURE_DAYS} days, so this starts flat.`
      : learntChange(last - first);
  return (
    <section class="card stats-card">
      <h3>{title}</h3>
      {/* An image of the counts: the label reads them, so VoiceOver skips 31 bars. */}
      <div class="learnt-chart" role="img" aria-label={label} style={{ '--points': LEARNT_POINTS }}>
        {points.map((point) => (
          <span
            key={point.day}
            class="learnt-chart__bar"
            style={{ '--share': max === 0 ? 0 : point.learnt / max }}
          />
        ))}
      </div>
      <p class="learnt-chart__axis muted" aria-hidden="true">
        <span>{`${LEARNT_SPAN} ago`}</span>
        <span>Today</span>
      </p>
      <p class="muted">{note}</p>
    </section>
  );
}

/** One column per day, today first: the count above a bar scaled to the busiest day. */
function Forecast({ counts, now }: { counts: number[]; now: number }) {
  const max = Math.max(...counts);
  let dayStart = now;
  const names = counts.map((_, i) => {
    if (i === 0) return 'Today';
    dayStart = nextLocalMidnight(dayStart);
    return new Date(dayStart).toLocaleDateString('en', { weekday: 'short' });
  });
  return (
    <ol class="forecast">
      {counts.map((count, i) => (
        <li key={names[i]} role="img" aria-label={`${names[i]}: ${plural(count, 'review')} due`}>
          <span aria-hidden="true">{count}</span>
          <span
            class="forecast__bar"
            aria-hidden="true"
            style={{ '--share': max === 0 ? 0 : count / max }}
          />
          <span aria-hidden="true">{names[i]}</span>
        </li>
      ))}
    </ol>
  );
}

type HeatCell = ReturnType<typeof heatmap>[number];

/** Weekday rows (Monday first) by week columns, one cell per day, shaded by answers. */
function Heatmap({ cells }: { cells: HeatCell[] }) {
  const practised = cells.filter((cell) => cell.answers > 0).length;
  const total = cells.reduce((sum, cell) => sum + cell.answers, 0);
  const summary = `Practised on ${practised} of the last ${cells.length} days, ${plural(total, 'answer')}`;
  return (
    <>
      <div class="heatmap" role="img" aria-label={summary} style={{ '--weeks': HEATMAP_WEEKS }}>
        {cells.map((cell) => (
          <span
            key={cell.day}
            class={`heat heat--${cell.level}`}
            title={`${cell.day}: ${plural(cell.answers, 'answer')}`}
          />
        ))}
      </div>
      <p class="heatmap__legend muted" aria-hidden="true">
        Less{' '}
        {[0, 1, 2, 3].map((level) => (
          <span key={level} class={`heat heat--${level}`} />
        ))}{' '}
        More
      </p>
    </>
  );
}

/** The Stats screen wired to the database; `cards` and `streak` come from Today's state. */
export function StatsScreen(props: {
  cards: StoredCard[];
  streak: number;
  reverseDecks: string[];
  paused: string[];
  onBack: () => void;
}) {
  const [state, setState] = useState<StatsState>();
  const [chosenDeck, setChosenDeck] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [now] = useState(Date.now);
  useEffect(() => {
    let current = true;
    void loadStats(now).then((loaded) => {
      if (current) setState(loaded);
    });
    return () => {
      current = false;
    };
  }, [now, attempt]);
  return (
    <StatsView
      {...props}
      state={state}
      now={now}
      chosenDeck={chosenDeck}
      onChooseDeck={setChosenDeck}
      onRetry={() => {
        setState(undefined);
        setAttempt((n) => n + 1);
      }}
    />
  );
}
