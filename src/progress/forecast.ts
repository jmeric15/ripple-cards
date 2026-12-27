import { DAY_MS } from '../schedule/day';
import { newWordsFor, REVIEW_SECONDS, type Goal } from '../schedule/goal';
import { nextSchedule, type Outcome } from '../schedule/scheduler';
import {
  bestFrom,
  levelOf,
  reviewGame,
  stepsOf,
  type Level,
  type LevelFields,
} from '../schedule/stage';

// Any fixed instant: plain day arithmetic from it keeps the result the same in every time zone.
const START = Date.UTC(2027, 0, 4, 9);
// Build: from this level up a right answer is recalled (spelled, typed or filled in), so Good.
const RECALLED_FROM: Level = 3;

/** One simulated day: its reviews, the new words it added and the total steps at its end. */
interface SimulatedDay {
  reviews: number;
  newWords: number;
  steps: number;
}

/**
 * Each day of a learner who starts with no words and adds `newWords(reviewSeconds)` a day, the
 * day's reviews timed by their level's game (REVIEW_SECONDS), answered as Ripple grades them: new
 * words (matched) and Recognise reviews (picked) known but hard, reviews at Build and above recalled
 * (known), and every `wrongEvery`-th answer wrong (0: none).
 */
function simulate(
  newWords: (reviewSeconds: number) => number,
  days: number,
  wrongEvery: number,
): SimulatedDay[] {
  let answers = 0;
  const answer = (card: LevelFields, now: number): LevelFields => {
    answers += 1;
    let outcome: Outcome = card.schedule && levelOf(card) >= RECALLED_FROM ? 'right' : 'recognised';
    if (wrongEvery > 0 && answers % wrongEvery === 0) outcome = 'wrong';
    const schedule = nextSchedule(card.schedule, outcome, now);
    return { schedule, best: bestFrom(card, outcome, schedule) };
  };
  let cards: LevelFields[] = [];
  const perDay: SimulatedDay[] = [];
  for (let day = 0; day < days; day++) {
    const now = START + day * DAY_MS;
    const endOfDay = now + DAY_MS / 2;
    let reviews = 0;
    let reviewSeconds = 0;
    cards = cards.map((card) => {
      if (card.schedule && card.schedule.due >= endOfDay) return card;
      reviews += 1;
      reviewSeconds += REVIEW_SECONDS[reviewGame(card)];
      return answer(card, now);
    });
    const fresh = newWords(reviewSeconds);
    for (let i = 0; i < fresh; i++) cards.push(answer({}, now));
    perDay.push({ reviews, newWords: fresh, steps: stepsOf(cards) });
  }
  return perDay;
}

/** Reviews on each day of `simulate`'s learner adding `newPerDay` a day. */
export const simulateReviews = (newPerDay: number, days: number, wrongEvery: number): number[] =>
  simulate(() => newPerDay, days, wrongEvery).map((day) => day.reviews);

/** Total steps at the end of each day of `simulate`'s learner (STOPS are tuned against it). */
export const simulateSteps = (newPerDay: number, days: number, wrongEvery: number): number[] =>
  simulate(() => newPerDay, days, wrongEvery).map((day) => day.steps);

/**
 * Each day's reviews and new words for `simulate`'s learner on `goal`: new words fill what the
 * reviews leave of it (newWordsFor). The goal levels' estimates (GOAL_LEVELS) come from this.
 */
export const simulateGoal = (
  goal: Goal,
  days: number,
  wrongEvery: number,
): { reviews: number; newWords: number }[] =>
  simulate((seconds) => newWordsFor(seconds, goal), days, wrongEvery).map(
    ({ reviews, newWords }) => ({ reviews, newWords }),
  );
