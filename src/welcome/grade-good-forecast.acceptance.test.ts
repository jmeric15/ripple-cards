import { describe, expect, it } from 'vitest';
import { forecastLine, reviewRatios } from './forecast';

// Acceptance, 13.1 plan step 2 ("The forecast simulates the new grades": a review at Build or
// above answers `right`). Expected figures come from the plan's scratch simulation (an independent
// source): plan Facts "three-month ratio 9.61 → 7.83, month 4.89 → 4.59; forecastLine(15) "about
// 75 … 145" → "about 70 … 115"; forecastLine(1) unchanged ("About 5 … 10"); forecastLine(50)
// 245/480 → 230/390"; plan step 2 "three-month ratio [9, 11] → [7, 9] and forecastLine(15)'s
// three-month figure [130, 170] → [100, 130]"; milestone plan 13.1 "3-month reviews per new word
// 9.7 → 7.8; "15 a day" 145 → 115".
const numbers = (line: string) => [...line.matchAll(/\d+/g)].map(([n]) => Number(n));

describe('reviewRatios with Build and above graded Good (plan step 2)', () => {
  // plan step 2 "three-month ratio [9, 11] → [7, 9]" (simulated 7.83)
  it('after three months: about 7 to 9 reviews a day per new word a day', () => {
    const { threeMonths } = reviewRatios();
    expect(threeMonths).toBeGreaterThanOrEqual(7);
    expect(threeMonths).toBeLessThanOrEqual(9);
  });

  // plan Facts "month 4.89 → 4.59": still inside forecast.acceptance's [4, 6] (guard)
  it('after a month: still about 4 to 6', () => {
    const { month } = reviewRatios();
    expect(month).toBeGreaterThanOrEqual(4);
    expect(month).toBeLessThanOrEqual(6);
  });
});

describe('forecastLine with Build and above graded Good (plan step 2)', () => {
  // plan step 2 "forecastLine(15)'s three-month figure [130, 170] → [100, 130]" (simulated 115)
  it('15 a day: about 100-130 reviews after three months', () => {
    const [, threeMonths, ...rest] = numbers(forecastLine(15));
    expect(rest).toEqual([]);
    expect(threeMonths).toBeGreaterThanOrEqual(100);
    expect(threeMonths).toBeLessThanOrEqual(130);
  });

  // plan Facts "forecastLine(50) 245/480 → 230/390": 50 × the [7, 9] ratio band = [350, 450]
  it('50 a day: about 350-450 reviews after three months', () => {
    const [, threeMonths] = numbers(forecastLine(50));
    expect(threeMonths).toBeGreaterThanOrEqual(350);
    expect(threeMonths).toBeLessThanOrEqual(450);
  });

  // plan Facts "forecastLine(1) unchanged ("About 5 … 10")" (guard)
  it('1 a day: still about 5 after a month and about 10 after three months', () => {
    expect(forecastLine(1)).toMatch(
      /^About 5 reviews a day after a month, and about 10 after three months\b/,
    );
  });
});
