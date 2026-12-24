import { describe, expect, it } from 'vitest';
import { metByWeek } from '../progress/history';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { newWordsAnswered, openCards, weakCards } from './rounds';
import type { TodayState } from './todayActions';

// M11 9.1c-2: word counts leave reverse cards out; the open day's cards take them in.
const SCHEDULE = { due: 1, lastReview: 0, stability: 1, difficulty: 5, reps: 1, lapses: 0 };
const word = (id: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${id}`, id, front: `w${id}`, back: `b${id}`, tags: [], deck: 'Spanish' },
  ...{ archived: false, createdAt: 1 },
  ...extra,
});
const reverse = (id: string, stability: number): StoredCard =>
  word(id, { key: `rev:id:${id}`, schedule: { ...SCHEDULE, stability } as Schedule });

describe('newWordsAnswered', () => {
  it('counts new words met today, not new reverse cards', () => {
    const day: DayRecord = {
      ...{ day: '2026-12-24', reviews: [], newCards: ['id:1', 'rev:id:2'] },
      ...{
        extraRounds: [['id:3']],
        answered: { 'id:1': 'right', 'rev:id:2': 'right', 'id:3': 'wrong' },
      },
    };
    expect(newWordsAnswered(day)).toBe(2);
  });
});

describe('weakCards', () => {
  it('practises words only, even when a reverse card is weaker', () => {
    const cards = [
      word('1', { schedule: { ...SCHEDULE, stability: 5 } as Schedule }),
      reverse('1', 1),
    ];
    expect(weakCards(cards, 5).map((c) => c.key)).toEqual(['id:1']);
  });
});

describe('metByWeek', () => {
  it('counts a word once, never its reverse answers', () => {
    const rec = (day: string, answered: DayRecord['answered']): DayRecord => ({
      ...{ day, reviews: [], newCards: [] },
      answered,
    });
    const days = [
      rec('2026-03-01', { a: 'right', 'rev:a': 'right' }),
      rec('2026-03-09', { 'rev:b': 'right', b: 'right', 'rev:c': 'wrong' }),
      rec('2026-03-15', {}),
    ];
    expect(metByWeek(days, '2026-03-15')).toEqual([1, 2]);
  });
});

describe('openCards', () => {
  it("is the unpaused cards with the reverses of the state's listed decks", () => {
    const met = word('1', { schedule: SCHEDULE as Schedule });
    const state: TodayState = {
      ...{ status: 'ready', day: undefined, cards: [met], streak: 0 },
      reverseDecks: ['Spanish'],
    };
    expect(openCards(state).map((c) => c.key)).toEqual(['id:1', 'rev:id:1']);
    expect(openCards({ ...state, reverseDecks: undefined }).map((c) => c.key)).toEqual(['id:1']);
  });
});
