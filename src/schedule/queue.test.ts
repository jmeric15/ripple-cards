import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from '../storage/db';
import { mergeImport } from '../storage/merge';
import { buildDailyQueue, NEW_PER_DAY_DEFAULT, NEW_PER_DAY_MAX } from './queue';

// Sources: project-plan "Decisions › New cards per day" (default 10, 0–50; reviews first and
// uncapped; no new cards when due reviews exceed 10 × the cap) and "Day boundary" ("due today"
// means due < next local midnight); plan.md Step 3 (rules and test list).
const NOW = Date.UTC(2026, 0, 15, 12); // 2026-01-15 12:00 in the pinned UTC zone
const OLD = Date.UTC(2025, 0, 1);

// Pinned so "local midnight" is 2026-01-16 00:00 UTC; plan Step 2 asserts the zone first.
beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const fresh = (key: string, createdAt = OLD, extra: Partial<StoredCard> = {}): StoredCard => ({
  key,
  front: key,
  back: key,
  tags: [],
  archived: false,
  createdAt,
  ...extra,
});
const review = (key: string, due: number, extra: Partial<StoredCard> = {}): StoredCard =>
  fresh(key, OLD, {
    schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
    ...extra,
  });
const reviews = (count: number) =>
  Array.from({ length: count }, (_, i) => review(`r${String(i).padStart(2, '0')}`, OLD + i));
const news = (count: number) =>
  Array.from({ length: count }, (_, i) => fresh(`n${String(i).padStart(2, '0')}`));

describe('buildDailyQueue', () => {
  // project-plan: "default 10 (0–50)"
  it('exports the default and maximum new cards per day', () => {
    expect([NEW_PER_DAY_DEFAULT, NEW_PER_DAY_MAX]).toEqual([10, 50]);
  });

  // plan Step 3 test: "empty input"
  it('builds an empty queue from no cards', () => {
    expect(buildDailyQueue([], NOW, 10)).toEqual({ reviews: [], newCards: [], games: {} });
  });

  // plan Step 3 tests: "reviews due earlier today, later today (before midnight) and tomorrow;
  // order"; project-plan: due today means due < next local midnight
  it('includes reviews due before local midnight, oldest due first', () => {
    const cards = [
      review('later-today', Date.UTC(2026, 0, 15, 23, 59, 59, 999)),
      review('at-midnight', Date.UTC(2026, 0, 16)),
      review('earlier-today', Date.UTC(2026, 0, 15, 8)),
      review('tomorrow', Date.UTC(2026, 0, 16, 12)),
      review('overdue', Date.UTC(2026, 0, 10, 8)),
    ];
    expect(buildDailyQueue(cards, NOW, 10).reviews).toEqual([
      'overdue',
      'earlier-today',
      'later-today',
    ]);
  });

  // plan Step 3: "Archived cards are never included"
  it('leaves out archived cards', () => {
    const cards = [
      review('archived-review', OLD, { archived: true }),
      fresh('archived-new', OLD, { archived: true }),
      review('review', OLD),
      fresh('new'),
    ];
    expect(buildDailyQueue(cards, NOW, 10)).toEqual({
      reviews: ['review'],
      newCards: ['new'],
      games: { review: 'choice' },
    });
  });

  // plan Step 3 test: "cap 10 of 15 new"; rule: oldest createdAt first
  it('takes the oldest new cards up to the cap, by createdAt before key', () => {
    // Keys run opposite to createdAt, so key order would give the wrong answer.
    const cards = Array.from({ length: 15 }, (_, i) =>
      fresh(`k${String(14 - i).padStart(2, '0')}`, NOW + i),
    );
    expect(buildDailyQueue(cards, NOW, 10).newCards).toEqual([
      'k14',
      'k13',
      'k12',
      'k11',
      'k10',
      'k09',
      'k08',
      'k07',
      'k06',
      'k05',
    ]);
  });

  // plan Step 3 test: "ties ordered by key"
  it('orders new cards with the same createdAt by key', () => {
    const cards = [fresh('front:c'), fresh('front:a'), fresh('front:b')];
    expect(buildDailyQueue(cards, NOW, 10).newCards).toEqual(['front:a', 'front:b', 'front:c']);
  });

  // plan Step 3 tests: "cap 0 → no new"; "cap 0 with reviews → no throttle error"
  it('adds no new cards with a cap of 0, and still returns the reviews', () => {
    expect(buildDailyQueue([...reviews(2), ...news(3)], NOW, 0)).toEqual({
      reviews: ['r00', 'r01'],
      newCards: [],
      games: { r00: 'choice', r01: 'choice' },
    });
  });

  // project-plan: "Reviews are not capped". 15.5a: no backlog throttle (the daily goal's cap comes
  // from goal.ts), so 11 reviews (once past 10 × the cap) still get the new card.
  it.each([
    { due: 10, newCards: ['n00'] },
    { due: 11, newCards: ['n00'] },
  ])('with a cap of 1 and $due reviews due, gives new cards $newCards', ({ due, newCards }) => {
    const queue = buildDailyQueue([...reviews(due), ...news(2)], NOW, 1);
    expect(queue.reviews).toHaveLength(due);
    expect(queue.newCards).toEqual(newCards);
  });

  // plan Step 3: cap 0–50 accepted at both ends
  it('accepts a cap of 50', () => {
    expect(buildDailyQueue(news(60), NOW, 50).newCards).toHaveLength(50);
  });

  // plan Step 3: "newPerDay outside 0–50 or not an integer throws a RangeError naming the value"
  it.each([-1, 51, 2.5, Number.NaN])('rejects a cap of %s', (cap) => {
    const cards = news(1);
    expect(() => buildDailyQueue(cards, NOW, cap)).toThrow(RangeError);
    expect(() => buildDailyQueue(cards, NOW, cap)).toThrow(String(cap));
  });
});

describe('new cards keep file order', () => {
  const row = (front: string): ParsedCard => ({ front, back: front, tags: [], line: 2 });

  // plan Step 3 test: "three added rows keep file order through buildDailyQueue"
  it('queues freshly imported rows in file order, not key order', () => {
    const { put } = mergeImport([], [row('c'), row('a'), row('b')], NOW);
    expect(buildDailyQueue(put, NOW, 10).newCards).toEqual(['front:c', 'front:a', 'front:b']);
  });

  // plan Step 3: "createdAt = now + i where i counts added rows only ... updated ... rows keep
  // their stored createdAt"
  it('numbers only the added rows, and an updated card keeps its createdAt', () => {
    const existing = [fresh('front:b', OLD, { front: 'b', back: 'old' })];
    const { put } = mergeImport(existing, [row('x'), row('b'), row('y')], NOW);
    const createdAt = Object.fromEntries(put.map((card) => [card.key, card.createdAt]));
    expect(createdAt).toEqual({ 'front:x': NOW, 'front:b': OLD, 'front:y': NOW + 1 });
  });
});
