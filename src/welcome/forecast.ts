import { DAY_MS } from '../schedule/day';
import { nextSchedule, type Outcome } from '../schedule/scheduler';
import { bestFrom, levelOf, stepsOf, type Level, type LevelFields } from '../schedule/stage';

// Any fixed instant: plain day arithmetic from it keeps the result the same in every time zone.
const START = Date.UTC(2027, 0, 4, 9);
// Build: from this level up a right answer is recalled (spelled, typed or filled in), so Good.
const RECALLED_FROM: Level = 3;

/**
 * Each day's reviews and total steps for a learner who starts with no words and adds `newPerDay` a
 * day, answered as Ripple grades them: new words (matched) and Recognise reviews (picked) known but
 * hard, reviews at Build and above recalled (known), and every `wrongEvery`-th answer wrong (0:
 * none).
 */
function simulate(newPerDay: number, days: number, wrongEvery: number) {
  let answers = 0;
  const answer = (card: LevelFields, now: number): LevelFields => {
    answers += 1;
    let outcome: Outcome = card.schedule && levelOf(card) >= RECALLED_FROM ? 'right' : 'recognised';
    if (wrongEvery > 0 && answers % wrongEvery === 0) outcome = 'wrong';
    const schedule = nextSchedule(card.schedule, outcome, now);
    return { schedule, best: bestFrom(card, outcome, schedule) };
  };
  let cards: LevelFields[] = [];
  const perDay: { reviews: number; steps: number }[] = [];
  for (let day = 0; day < days; day++) {
    const now = START + day * DAY_MS;
    const endOfDay = now + DAY_MS / 2;
    let reviews = 0;
    cards = cards.map((card) => {
      if (card.schedule && card.schedule.due >= endOfDay) return card;
      reviews += 1;
      return answer(card, now);
    });
    for (let i = 0; i < newPerDay; i++) cards.push(answer({}, now));
    perDay.push({ reviews, steps: stepsOf(cards) });
  }
  return perDay;
}

/** Reviews on each day of `simulate`'s learner. */
export const simulateReviews = (newPerDay: number, days: number, wrongEvery: number): number[] =>
  simulate(newPerDay, days, wrongEvery).map((day) => day.reviews);

/** Total steps at the end of each day of `simulate`'s learner (STOPS are tuned against it). */
export const simulateSteps = (newPerDay: number, days: number, wrongEvery: number): number[] =>
  simulate(newPerDay, days, wrongEvery).map((day) => day.steps);
