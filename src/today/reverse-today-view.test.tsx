import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// M11 9.1c-2: Today's day, its "met today" count and its streak readers take in reverse cards.
type Ready = Extract<TodayState, { status: 'ready' }>;
const NOW = new Date(2026, 2, 10, 12).getTime();
const TODAY = '2026-03-10';
const LISTED = ['My words'];
const SCHEDULE: Schedule = {
  ...{ due: NOW + 9e8, lastReview: NOW - 9e8, stability: 9, difficulty: 5, reps: 2, lapses: 0 },
};
const card = (key: string, met = true): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(met && { schedule: SCHEDULE }),
});
const CARDS = [card('k0'), card('k1', false)];
const day = (
  rec: Omit<Partial<DayRecord>, 'answered'> & { answered: string[] },
  key = TODAY,
): DayRecord => ({
  ...{ day: key, reviews: [], newCards: [] },
  ...rec,
  answered: Object.fromEntries(rec.answered.map((k) => [k, 'right' as const])),
});
const state = (today: DayRecord, reverseDecks?: string[], days: DayRecord[] = [today]): Ready => ({
  // A streak above 0, so the Today line can show its forgiven line (which reads the freeze, not this).
  ...{ status: 'ready', day: today, cards: CARDS, streak: 1, days },
  ...(reverseDecks && { reverseDecks }),
});
const page = (s: Ready) => shown(renderToString(<TodayView {...props(s)} />));

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('Day complete with back-to-front cards', () => {
  const forwardOnly = day({ reviews: ['k0', 'rev:k0'], answered: ['k0'] });

  it('waits for the reverse review of a listed deck', () => {
    expect(page(state(forwardOnly, LISTED))).not.toContain('Day complete!');
  });

  it('comes once both directions are answered', () => {
    const both = day({ reviews: ['k0', 'rev:k0'], answered: ['k0', 'rev:k0'] });
    expect(page(state(both, LISTED))).toContain('Day complete!');
  });

  it('ignores a rev: key of a deck no longer listed', () => {
    expect(page(state(forwardOnly))).toContain('Day complete!');
  });

  it('counts new words met today, not new reverse cards', () => {
    const met = day({ newCards: ['k1', 'rev:k0'], answered: ['k1', 'rev:k0'] });
    expect(page(state(met, LISTED))).toContain('1 new word met today');
  });
});

describe('the streak readers with back-to-front cards', () => {
  // Two days ago complete; yesterday only the forward card answered; today still open.
  const before = day({ reviews: ['k0'], answered: ['k0'] }, '2026-03-08');
  const yesterday = day({ reviews: ['k0', 'rev:k0'], answered: ['k0'] }, '2026-03-09');
  const today = day({ newCards: ['k1'], answered: [] });
  const days = [before, yesterday, today];
  const bestStreak = (s: Ready) =>
    shown(
      elements(renderToString(<TodayView {...props(s)} />), 'stat-tile').find((t) =>
        t.includes('best streak'),
      ) ?? '',
    );

  it('judge yesterday missed while its reverse review is unanswered', () => {
    const listed = state(today, LISTED, days);
    expect(page(listed)).toContain("Finish today and yesterday's miss is forgiven");
    expect(bestStreak(listed)).toBe('1 best streak');
  });

  it('judge yesterday complete with no deck listed', () => {
    const unlisted = state(today, undefined, days);
    expect(page(unlisted)).not.toContain('miss is forgiven');
    expect(bestStreak(unlisted)).toBe('2 best streak');
  });
});

describe('what comes next with back-to-front cards', () => {
  const DAY_MS = 86_400_000;
  const at = (due: number): Schedule => ({ ...SCHEDULE, due, lastReview: due - 4 * DAY_MS });
  const withReverse = (due: number): StoredCard => ({
    ...card('k0'),
    schedule: at(NOW + 9 * DAY_MS),
    reverse: { schedule: at(due) },
  });
  const done = day({ reviews: ['k0'], answered: ['k0'] });
  const only = (cards: StoredCard[], reverseDecks?: string[]): Ready => ({
    ...state(done, reverseDecks),
    cards,
  });

  it("counts tomorrow's reverse reviews of a listed deck", () => {
    const cards = [{ ...withReverse(NOW + DAY_MS), schedule: at(NOW + DAY_MS) }];
    expect(page(only(cards, LISTED))).toContain('About 2 cards');
    expect(page(only(cards))).toContain('About 1 card');
  });

  it('holds new words back while an overdue reverse review waits', () => {
    const cards = [withReverse(NOW - 3 * DAY_MS), card('k1', false)];
    expect(page(only(cards))).toContain('Learn 1 new word');
    expect(page(only(cards, LISTED))).toContain("New words wait until you've caught up.");
  });

  describe('with New cards per day at 0', () => {
    const nothingDue = day({ answered: [] });
    const markup = (cards: StoredCard[]) =>
      shown(
        renderToString(
          <TodayView {...props({ ...state(nothingDue, LISTED), cards })} newPerDay={0} />,
        ),
      );

    it('shows the next review for a new reverse card alone: it joins no day', () => {
      const text = markup([card('k0')]);
      expect(text).toContain('Next review:');
      expect(text).not.toContain('New cards per day is 0');
    });

    it('offers raising it while a word waits, beside a new reverse card', () => {
      expect(markup([card('k0'), card('k1', false)])).toContain(
        'New cards per day is 0. Change it in Settings. Raising it adds new words today.',
      );
    });
  });
});
