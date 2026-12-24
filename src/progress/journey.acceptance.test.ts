import { describe, expect, it } from 'vitest';
import { simulateReviews, simulateSteps } from '../welcome/forecast';
import { journey, OCEAN_EVERY, stopAt, STOPS } from './journey';

// Acceptance, plan.md Step 1 (journey.ts; simulateSteps beside simulateReviews).
// request.md:64 "steps = Σ (best − 1)"; request.md:66–68 the water stops "Drop, Puddle, Stream,
// Brook, Pond, Lake, River, Bay, Sea, Ocean, then continuing", tuned "so that at 10/day the first
// stop lands on day 1–3 and a stop comes about every 3–7 days for the first three months".
// Thresholds, Ocean 2 / OCEAN_EVERY and the pace rule (first stop by day 3, gaps 2–7 to day 90 at
// 10/day, 1 in 10 wrong) are plan.md "Stops" and Step 1 (R1 F1, F2, F5, F7).
const NAMED: [string, number][] = [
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

describe('STOPS: ten named water stops (plan step 1)', () => {
  it('lists the ten names and thresholds in order, numbered from 1', () => {
    expect(STOPS.map((s) => [s.name, s.steps])).toEqual(NAMED);
    expect(STOPS.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('has strictly increasing thresholds, the first above 0', () => {
    expect(STOPS[0].steps).toBeGreaterThan(0);
    for (let i = 1; i < STOPS.length; i++)
      expect(STOPS[i].steps).toBeGreaterThan(STOPS[i - 1].steps);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(STOPS)).toBe(true);
    expect(STOPS.every((stop) => Object.isFrozen(stop))).toBe(true);
  });
});

describe('stopAt: named stops, then Ocean 2, 3, … every 150 steps (plan step 1)', () => {
  it('OCEAN_EVERY is 150', () => {
    expect(OCEAN_EVERY).toBe(150);
  });

  it.each(NAMED.map(([name, steps], i) => [i + 1, name, steps] as const))(
    'stop %i is %s at %i',
    (number, name, steps) => {
      expect(stopAt(number)).toEqual({ name, number, steps });
    },
  );

  it.each([
    [11, 'Ocean 2', 1200],
    [12, 'Ocean 3', 1350],
    [20, 'Ocean 11', 2550],
  ])('stop %i is %s at %i', (number, name, steps) => {
    expect(stopAt(number)).toEqual({ name, number, steps });
  });

  it('keeps going strictly upward past Ocean', () => {
    for (let n = 2; n <= 40; n++) expect(stopAt(n).steps).toBeGreaterThan(stopAt(n - 1).steps);
  });

  // plan.md Step 1 (R1 F7): throws on a number below 1
  it.each([0, -1])('throws for stop %i', (number) => {
    expect(() => stopAt(number)).toThrow();
  });
});

describe('journey: the stop reached and the next (plan step 1)', () => {
  const drop = { name: 'Drop', number: 1, steps: 20 };
  const puddle = { name: 'Puddle', number: 2, steps: 60 };

  it('0 steps: none reached, Drop next, 20 to go', () => {
    expect(journey(0)).toEqual({ steps: 0, reached: undefined, next: drop, toNext: 20 });
  });

  it('19 steps: none reached, 1 to Drop', () => {
    expect(journey(19)).toEqual({ steps: 19, reached: undefined, next: drop, toNext: 1 });
  });

  it('20 steps: Drop reached, Puddle next, 40 to go', () => {
    expect(journey(20)).toEqual({ steps: 20, reached: drop, next: puddle, toNext: 40 });
  });

  it('21 steps: Drop reached, 39 to Puddle', () => {
    expect(journey(21)).toEqual({ steps: 21, reached: drop, next: puddle, toNext: 39 });
  });

  it('1050 steps: Ocean reached, Ocean 2 (1200) next', () => {
    expect(journey(1050)).toEqual({
      ...{ steps: 1050, reached: { name: 'Ocean', number: 10, steps: 1050 } },
      ...{ next: { name: 'Ocean 2', number: 11, steps: 1200 }, toNext: 150 },
    });
  });

  it('1300 steps: Ocean 2 reached, Ocean 3 (1350) next, 50 to go', () => {
    expect(journey(1300)).toEqual({
      ...{ steps: 1300, reached: { name: 'Ocean 2', number: 11, steps: 1200 } },
      ...{ next: { name: 'Ocean 3', number: 12, steps: 1350 }, toNext: 50 },
    });
  });

  // By hand: (100000 − 1050) / 150 = 659.67 → stop 10 + 659 = 669 (Ocean 660) at 99 900; next 100 050.
  it('100 000 steps: Ocean 660 reached, Ocean 661 next, 50 to go', () => {
    expect(journey(100_000)).toEqual({
      ...{ steps: 100_000, reached: { name: 'Ocean 660', number: 669, steps: 99_900 } },
      ...{ next: { name: 'Ocean 661', number: 670, steps: 100_050 }, toNext: 50 },
    });
  });

  it('always has a next stop at least 1 step away, above the one reached', () => {
    for (let steps = 0; steps <= 2000; steps++) {
      const { reached, next, toNext } = journey(steps);
      expect(toNext).toBeGreaterThanOrEqual(1);
      expect(next.steps - steps).toBe(toNext);
      if (reached) {
        expect(reached.steps).toBeLessThanOrEqual(steps);
        expect(next.number).toBe(reached.number + 1);
      } else expect(next.number).toBe(1);
    }
  });
});

describe('simulateSteps: cumulative steps a day, beside simulateReviews (plan step 1, R1 F3)', () => {
  // By hand: day 1 at 10 new is 10 answers, each "recognised" (one step: Recognise) except the
  // 10th, wrong (a missed new word earns no step, request.md:80 C6 via bestLevel tests) → 9.
  it('day 1 at 10 a day with 1 in 10 wrong is 9 steps; with none wrong, 10', () => {
    expect(simulateSteps(10, 1, 10)).toEqual([9]);
    expect(simulateSteps(10, 1, 0)).toEqual([10]);
  });

  it('no new words: no steps', () => {
    expect(simulateSteps(0, 30, 10)).toEqual(Array(30).fill(0));
  });

  it('gives one total per day, never going down', () => {
    const steps = simulateSteps(10, 90, 10);
    expect(steps).toHaveLength(90);
    for (let d = 1; d < steps.length; d++) expect(steps[d]).toBeGreaterThanOrEqual(steps[d - 1]);
  });

  // A regression pin of simulateReviews(10, 30, 10). Re-captured in M13 13.1, which grades right
  // answers at Build and above Good (its planning simulation): days 12–30 are lighter than before.
  it('pins simulateReviews under 13.1 grades', () => {
    expect(simulateReviews(10, 30, 10)).toEqual([
      0, 1, 10, 12, 12, 13, 22, 25, 23, 25, 28, 27, 28, 30, 28, 33, 30, 33, 40, 40, 41, 42, 41, 43,
      43, 47, 43, 48, 46, 51,
    ]);
  });
});

describe('Pace: stops come at a steady rate (plan step 1, R1 F5)', () => {
  const RETUNE = 'retune STOPS / OCEAN_EVERY';
  /** The day (1-based) each stop is first reached within 90 days at 10 a day, 1 in 10 wrong. */
  const stopDays = () => {
    const days: number[] = [];
    simulateSteps(10, 90, 10).forEach((steps, i) => {
      const reached = journey(steps).reached?.number ?? 0;
      while (days.length < reached) days.push(i + 1);
    });
    return days;
  };

  it('reaches the first stop by day 3', () => {
    const [first] = stopDays();
    expect(first, `first stop on day ${first}: ${RETUNE}`).toBeLessThanOrEqual(3);
  });

  it('puts 2–7 days between stops reached by day 90', () => {
    const days = stopDays();
    // request.md:67–68 "a stop … about every 3–7 days for the first three months": none stalls.
    const last = days.at(-1) ?? 0;
    expect(90 - last, `last stop on day ${last} of 90: ${RETUNE}`).toBeLessThanOrEqual(7);
    for (let i = 1; i < days.length; i++) {
      const gap = days[i] - days[i - 1];
      const message = `stop ${i} day ${days[i - 1]} → stop ${i + 1} day ${days[i]}: ${RETUNE}`;
      expect(gap, message).toBeGreaterThanOrEqual(2);
      expect(gap, message).toBeLessThanOrEqual(7);
    }
  });
});
