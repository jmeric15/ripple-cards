import { stepsOf } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';

/** A named point on the journey, reached at a number of steps (see stepsOf in schedule/stage). */
export interface Stop {
  readonly name: string;
  /** Its place on the journey, from 1. */
  readonly number: number;
  readonly steps: number;
}

// Tuned with simulateSteps (welcome/forecast): at 10 new words a day, 1 answer in 10 wrong, the
// first stop comes on day 3 and the next every 2–6 days for three months (journey tests pin it).
const NAMED: readonly [string, number][] = [
  ['Drop', 20],
  ['Puddle', 60],
  ['Stream', 120],
  ['Brook', 200],
  ['Pond', 300],
  ['Lake', 420],
  ['River', 560],
  ['Bay', 720],
  ['Sea', 880],
  ['Ocean', 1050],
];

/** The ten named stops, in order. */
export const STOPS: readonly Stop[] = Object.freeze(
  NAMED.map(([name, steps], index) => Object.freeze({ name, number: index + 1, steps })),
);

/** Steps between stops past the last named one: Ocean 2, Ocean 3, … without end. */
export const OCEAN_EVERY = 150;

const OCEAN = STOPS[STOPS.length - 1];

/** The stop number reached at `steps` (0: none yet). */
const reachedNumber = (steps: number) =>
  steps < OCEAN.steps
    ? STOPS.filter((stop) => stop.steps <= steps).length
    : OCEAN.number + Math.floor((steps - OCEAN.steps) / OCEAN_EVERY);

/** Stop `number` (from 1): a named one, or past Ocean, "Ocean 2" and on. Throws below 1. */
export function stopAt(number: number): Stop {
  if (!Number.isInteger(number) || number < 1) {
    throw new RangeError(`Stop number ${number}: expected a whole number from 1`);
  }
  if (number <= STOPS.length) return STOPS[number - 1];
  const past = number - OCEAN.number;
  return { name: `${OCEAN.name} ${past + 1}`, number, steps: OCEAN.steps + past * OCEAN_EVERY };
}

/** Where `steps` puts the learner: the last stop reached (if any), the next, and steps to it. */
export function journey(steps: number) {
  const number = reachedNumber(steps);
  const reached = number === 0 ? undefined : stopAt(number);
  const next = stopAt(number + 1);
  return { steps, reached, next, toNext: next.steps - steps };
}

/**
 * The highest stop reached going from `from` steps to `to` (from < stop ≤ to), or undefined: Round
 * done's moment (round start → now) and Today's line (day start → now) both ask this.
 */
export function stopReached(from: number, to: number): Stop | undefined {
  const number = reachedNumber(to);
  return number > reachedNumber(from) ? stopAt(number) : undefined;
}

/** "1 step", "N steps". */
export const stepCount = (n: number) => `${n} ${n === 1 ? 'step' : 'steps'}`;

/**
 * Today's journey line: "Stream reached · 21 steps to Brook · +14 today". `today` is the steps
 * gained today (undefined when the day has no starting count); "+N today" only when it is above 0.
 */
export function journeyLine(steps: number, today: number | undefined): string {
  const { reached, next, toNext } = journey(steps);
  const parts = [`${stepCount(toNext)} to ${next.name}`];
  if (reached) parts.unshift(`${reached.name} reached`);
  if (today !== undefined && today > 0) parts.push(`+${today} today`);
  return parts.join(' · ');
}

/** Steps gained since the day began (none before its starting count is stored, or below it). */
export function stepsToday(day: DayRecord | undefined, cards: StoredCard[]): number {
  if (day?.stepsAtStart === undefined) return 0;
  return Math.max(0, stepsOf(cards) - day.stepsAtStart);
}
