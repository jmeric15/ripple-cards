import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { showsWelcome } from './TodayScreen';
import type { TodayState } from './todayActions';

// Acceptance, plan step 4 ("Today wiring"). request.md:24 "First run"; request.md:57 "chosen up
// front"; request.md:60 "shown once". plan step 4: `showsWelcome(onScreen, welcomed)` is pure,
// true only when Today is ready with no cards at all and the user isn't welcomed; any card
// (archived included) or welcomed → false; loading (undefined) or an error → false.
// request.md:69 (Gate 1, answer 2): it lives in TodayScreen.

const card = (key: string, archived: boolean): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
});
const ready = (cards: StoredCard[]): TodayState => ({
  status: 'ready',
  day: undefined,
  cards,
  streak: 0,
});
const shows = (onScreen: TodayState | undefined, welcomed: boolean) =>
  showsWelcome(onScreen, welcomed);

describe('showsWelcome (plan step 4)', () => {
  it('shows the welcome on a ready Today with no cards for someone not yet welcomed', () => {
    expect(shows(ready([]), false)).toBe(true);
  });

  it('never shows it again once welcomed', () => {
    expect(shows(ready([]), true)).toBe(false);
  });

  it.each([
    ['an active card', [card('perro', false)]],
    ['only archived cards', [card('perro', true)]],
    ['active and archived cards', [card('perro', false), card('casa', true)]],
  ])('does not show it to someone with %s', (_, cards) => {
    expect(shows(ready(cards), false)).toBe(false);
  });

  it('does not show it while Today is loading', () => {
    expect(shows(undefined, false)).toBe(false);
  });

  it('does not show it over a load error', () => {
    expect(shows({ status: 'error', message: "Couldn't load today's cards." }, false)).toBe(false);
  });
});
