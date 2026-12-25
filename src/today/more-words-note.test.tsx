import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { props } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// A word still to meet in a deck with Back to front on brings a back-to-front card once it's met,
// so its deck isn't out yet: "no new words left" would otherwise show, then vanish as that card
// arrived. (16.8: with that one card to come the deck runs low instead.)
const DAY = '2026-03-10';
const LATER = Date.UTC(2026, 3, 20, 9);
const MET: Schedule = {
  ...{ due: LATER, lastReview: LATER - 30 * 86_400_000, stability: 30, difficulty: 5 },
  ...{ reps: 3, lapses: 0 },
};
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${key}`, front: key, back: `${key} back`, tags: [], archived: false },
  ...{ createdAt: 1, deck: 'Spanish', schedule: MET, ...extra },
});
const UNO = card('uno', { reverse: { schedule: MET } });
const DOS = card('dos', { schedule: undefined, createdAt: 2 });
const day: DayRecord = { day: DAY, reviews: [], newCards: [DOS.key], answered: {} };
const saysOut = (reverseDecks: string[]) => {
  const state: TodayState = { status: 'ready', day, cards: [UNO, DOS], streak: 0, reverseDecks };
  return renderToString(<TodayView {...props(state)} />).includes('no new words left');
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 2, 10, 12), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Today's no-new-words notice and Back to front", () => {
  it("waits while today's last new word will bring a back-to-front card", () => {
    expect([saysOut(['Spanish']), saysOut([])]).toEqual([false, true]);
  });
});
