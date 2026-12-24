import { describe, expect, it } from 'vitest';
import { gapOf } from './gap';
import { isSingleAnswer } from './typing';

// Review round 1, finding 1: a front with alternatives would take half the blank as right.
describe('Fill the gap and fronts with alternatives', () => {
  it.each([
    ['sí, claro', 'Dijo sí, claro.'],
    ['él/ella', 'Lo dijo él/ella ayer.'],
    ['ir (a)', 'Voy a ir (a) casa.'],
  ])('%j never fits', (front, example) => {
    expect(gapOf({ front, example })).toBeUndefined();
  });

  it('a phrase without alternatives still fits', () => {
    expect(gapOf({ front: 'el perro', example: 'Veo el perro.' })).toEqual(['Veo ', '.']);
  });

  it.each([
    ['perro', true],
    ['el perro', true],
    ['sí, claro', false],
    ['él/ella', false],
    ['(to) run', false],
  ])('isSingleAnswer(%j) is %s', (text, single) => {
    expect(isSingleAnswer(text)).toBe(single);
  });
});
