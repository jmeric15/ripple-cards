import { nextSchedule, type Outcome, type Schedule } from '../schedule/scheduler';
import { backlogged } from '../schedule/queue';
import { isTypedReview } from '../schedule/stage';

const DAY_MS = 86_400_000;
// Any fixed instant: plain day arithmetic from it keeps the result the same in every time zone.
const START = Date.UTC(2027, 0, 4, 9);
const SAMPLE_NEW_PER_DAY = 10;
// About 9 in 10 right, the scheduler's target retention.
const WRONG_EVERY = 10;
const MONTH_DAYS = [24, 30] as const;
const THREE_MONTH_DAYS = [84, 90] as const;
const ROUND_TO = 5;

/**
 * Reviews on each of `days` days for a learner who starts with no words and adds `newPerDay` a
 * day, answered as Ripple grades them: new words and reviews under the typing gap are picked
 * (known but hard), later ones typed (known), and every `wrongEvery`-th answer is wrong (0: none).
 * As in the daily queue, a day with a review backlog adds no new words.
 */
export function simulateReviews(newPerDay: number, days: number, wrongEvery: number): number[] {
  let answers = 0;
  const answer = (schedule: Schedule | undefined, now: number) => {
    answers += 1;
    let outcome: Outcome = schedule && isTypedReview(schedule) ? 'right' : 'recognised';
    if (wrongEvery > 0 && answers % wrongEvery === 0) outcome = 'wrong';
    return nextSchedule(schedule, outcome, now);
  };
  let cards: Schedule[] = [];
  const perDay: number[] = [];
  for (let day = 0; day < days; day++) {
    const now = START + day * DAY_MS;
    const endOfDay = now + DAY_MS / 2;
    let reviews = 0;
    cards = cards.map((schedule) => {
      if (schedule.due >= endOfDay) return schedule;
      reviews += 1;
      return answer(schedule, now);
    });
    const added = backlogged(reviews, newPerDay) ? 0 : newPerDay;
    for (let i = 0; i < added; i++) cards.push(answer(undefined, now));
    perDay.push(reviews);
  }
  return perDay;
}

let ratios: { month: number; threeMonths: number } | undefined;

/** Reviews a day per daily new word, after a month and after three (memoised: ~6.5k answers). */
export function reviewRatios(): { month: number; threeMonths: number } {
  if (ratios) return ratios;
  const perDay = simulateReviews(SAMPLE_NEW_PER_DAY, THREE_MONTH_DAYS[1], WRONG_EVERY);
  const perWord = ([first, last]: readonly [number, number]) => {
    const window = perDay.slice(first - 1, last);
    return window.reduce((sum, n) => sum + n, 0) / window.length / SAMPLE_NEW_PER_DAY;
  };
  ratios = { month: perWord(MONTH_DAYS), threeMonths: perWord(THREE_MONTH_DAYS) };
  return ratios;
}

const rough = (n: number) => Math.max(ROUND_TO, Math.round(n / ROUND_TO) * ROUND_TO);

/** The first run's forecast under the daily goal: a rough guide, worked out by the scheduler. */
export function forecastLine(newPerDay: number): string {
  if (newPerDay === 0) return "No new words: you'll only review words you already have.";
  const { month, threeMonths } = reviewRatios();
  return (
    `About ${rough(newPerDay * month)} reviews a day after a month, ` +
    `and about ${rough(newPerDay * threeMonths)} after three months. A rough guide.`
  );
}
