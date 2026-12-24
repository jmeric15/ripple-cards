import { Icon } from '../design/Icon';
import {
  BUILD_DAYS,
  LEVEL_NAMES,
  MATURE_DAYS,
  TYPING_DAYS,
  stepsOf,
  type Level,
} from '../schedule/stage';
import { levelCounts } from '../stats/stats';
import type { DayRecord, StoredCard } from '../storage/db';
import { LevelChip } from './LevelChip';
import { journey, stepCount, stepsToday, stopAt, STOPS, type Stop } from './journey';

/** What each level means and plays: keyed by level, so a level without a note won't compile. */
const LEVEL_NOTES: Record<Level, string> = {
  1: 'Not answered yet · New-word intro, then matching pairs',
  2: `Gap under ${BUILD_DAYS} days · Multiple choice, Pick the word or Swipe true or false`,
  3: `${BUILD_DAYS} days or more · Spell the word`,
  4: `${TYPING_DAYS} days or more · Typing with a hint, Fill the gap or Sentence builder`,
  5: `${MATURE_DAYS} days or more · Typing`,
};

/**
 * The Journey screen: the steps so far and how far to the next stop, what each word level means
 * with how many words are at it, and every stop up to the next. Opened from the flag on Today's path.
 */
export function JourneyScreen(props: {
  cards: StoredCard[];
  day: DayRecord | undefined;
  onBack: () => void;
}) {
  const { cards, day, onBack } = props;
  const steps = stepsOf(cards);
  const { reached, next, toNext } = journey(steps);
  const counts = levelCounts(cards);
  const gained = stepsToday(day, cards);
  const from = reached?.steps ?? 0;
  const stops = Array.from({ length: Math.max(STOPS.length, next.number) }, (_, i) =>
    stopAt(i + 1),
  );
  return (
    <section class="journey">
      <h2 class="screen-title" data-focus="screen" tabIndex={-1}>
        Your journey
      </h2>
      <div class="card journey-steps">
        <p class="journey-steps__head">
          <span class="journey-steps__count">{stepCount(steps)}</span>
          {gained > 0 && <span class="today-steps">+{gained} today</span>}
        </p>
        <div class="journey-bar" aria-hidden="true">
          <span
            class="journey-bar__fill"
            style={{ transform: `scaleX(${(steps - from) / (next.steps - from)})` }}
          />
        </div>
        <p class="journey-bar__ends" aria-hidden="true">
          <span>{reached ? `${reached.name} · ${reached.steps}` : 'Start · 0'}</span>
          <span>{`${next.name} · ${next.steps}`}</span>
        </p>
        <p class="visually-hidden">{`${stepCount(toNext)} to ${next.name}`}</p>
        <p class="muted">
          A step is one of your words reaching a level for the first time. Steps never go back, even
          after a miss.
        </p>
      </div>
      <h2 class="journey-title">Word levels</h2>
      <p class="muted">Each word climbs as its gap to the next review grows</p>
      <ul class="card journey-levels">
        {LEVEL_NAMES.map((name, i) => (
          <li key={name} class="journey-level">
            <span class="journey-level__text">
              <LevelChip level={(i + 1) as Level} />
              <span class="journey-level__note">{LEVEL_NOTES[(i + 1) as Level]}</span>
            </span>
            <span class="journey-level__count">
              {counts[i]}
              <span class="visually-hidden">{counts[i] === 1 ? ' word' : ' words'}</span>
            </span>
          </li>
        ))}
      </ul>
      <h2 class="journey-title">Stops</h2>
      <ol class="journey-stops">{stops.map((stop) => stopItem(stop, steps, next))}</ol>
      <button type="button" class="btn btn--ghost btn--block" onClick={onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

/** One stop in the list: reached (gold ✓), the next (coral ring, steps to go), or ahead. */
function stopItem(stop: Stop, steps: number, next: Stop) {
  const kind = stop.steps <= steps ? 'reached' : stop.number === next.number ? 'next' : 'ahead';
  const note = {
    reached: `${stop.steps} steps · reached`,
    next: `${stop.steps} steps · ${next.steps - steps} to go`,
    ahead: `${stop.steps} steps`,
  }[kind];
  return (
    <li key={stop.number} class={`journey-stop journey-stop--${kind}`}>
      <span class="journey-stop__mark" aria-hidden="true">
        {kind === 'reached' ? '✓' : stop.number}
      </span>
      <span class="journey-stop__name">{stop.name}</span>
      <span class="visually-hidden">, </span>
      <span class="journey-stop__note">{note}</span>
    </li>
  );
}
