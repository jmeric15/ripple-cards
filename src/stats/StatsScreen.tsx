import { useEffect, useState } from 'preact/hooks';
import { plural } from '../import/ImportScreen';
import { Icon } from '../design/Icon';
import { nextLocalMidnight } from '../schedule/day';
import type { StoredCard } from '../storage/db';
import {
  ACCURACY_DAYS,
  accuracy,
  cardStates,
  forecast,
  FORECAST_DAYS,
  heatmap,
  HEATMAP_WEEKS,
  MATURE_DAYS,
} from './stats';
import { loadStats, type StatsState } from './statsActions';

interface StatsViewProps {
  /** Undefined while loading. */
  state: StatsState | undefined;
  cards: StoredCard[];
  streak: number;
  now: number;
  onBack: () => void;
  onRetry: () => void;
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

function StatsContent({ state, cards, streak, now, onBack, onRetry }: StatsViewProps) {
  const back = (
    <button type="button" class="btn btn--ghost" onClick={onBack}>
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
      <div class="card" role="alert">
        <p>{state.message}</p>
        <button type="button" class="btn" onClick={onRetry}>
          Try again
        </button>
        {back}
      </div>
    );
  }
  const states = cardStates(cards);
  return (
    <>
      <div class="stat-tiles">
        <Tile label="Streak" value={plural(streak, 'day')} />
        <AccuracyTile {...accuracy(state.days, state.todayKey)} />
      </div>
      <h3>Cards</h3>
      <div class="stat-tiles">
        <Tile label="New" value={String(states.new)} />
        <Tile label="Learning" value={String(states.learning)} />
        <Tile label="Mature" value={String(states.mature)} note={`${MATURE_DAYS}+ days`} />
      </div>
      <h3>{`Next ${FORECAST_DAYS} days`}</h3>
      <Forecast counts={forecast(cards, now)} now={now} />
      <h3>{`Last ${HEATMAP_WEEKS} weeks`}</h3>
      <Heatmap cells={heatmap(state.days, state.todayKey)} />
      {back}
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div class="stat-tile">
      <span class="stat-tile__value">{value}</span>
      <span class="stat-tile__label">{label}</span>
      {note && <span class="muted">{note}</span>}
    </div>
  );
}

function AccuracyTile({ answered, right }: { answered: number; right: number }) {
  if (answered === 0) return <Tile label="Accuracy" value="—" note="No answers yet" />;
  const note = `of ${plural(answered, 'answer')}, last ${ACCURACY_DAYS} days`;
  // Rounded, but never 100% while a wrong answer is in the window (199 of 200 is 99%).
  const percent = Math.min(Math.round((100 * right) / answered), right < answered ? 99 : 100);
  return <Tile label="Accuracy" value={`${percent}%`} note={note} />;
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
      <div class="heatmap" role="img" aria-label={summary}>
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
export function StatsScreen(props: { cards: StoredCard[]; streak: number; onBack: () => void }) {
  const [state, setState] = useState<StatsState>();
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
      onRetry={() => {
        setState(undefined);
        setAttempt((n) => n + 1);
      }}
    />
  );
}
