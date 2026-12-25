import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { localKeyStart } from '../schedule/day';
import { buildDailyQueue } from '../schedule/queue';
import type { DayRecord, StoredCard } from '../storage/db';
import { nextReview } from '../words/words';
import { elements, props, shown } from './fixtures';
import { catchUpLeft, keepGoingPick, nextExtraKeys, withNewCap } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 (the other doors and Today's line). request.md:75 Gate 1 Q2 "At most
// 50 cards due before today join a day ... the rest roll forward. No new words while any are held
// back (queue, raised setting, Keep going)." request.md:53 "Explain it on Today".
const DAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1); // long before DAY in any zone
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const due = (key: string, at: number, extra: Partial<StoredCard> = {}) =>
  card(key, {
    schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
    ...extra,
  });
const overdue = (n: number, prefix = 'h') =>
  Array.from({ length: n }, (_, i) => due(`${prefix}${String(i).padStart(3, '0')}`, OLD + i));
const NEW = ['n0', 'n1', 'n2', 'n3'].map((k) => card(k));
const right = (ks: string[]) => Object.fromEntries(ks.map((k) => [k, 'right' as const]));
const dayOf = (reviews: string[], extra: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: DAY, reviews, newCards: [], typing: [], answered: {} },
  ...extra,
});
// The queue r0, r1 is done; `held` overdue cards are outside it, waiting.
const QUEUE = [card('r0'), card('r1')];
const DONE = dayOf(['r0', 'r1'], { answered: right(['r0', 'r1']) });

describe('catchUpLeft (plan Step 2)', () => {
  const noon = localKeyStart(DAY) + 12 * 3_600_000;
  const SIXTY = overdue(60);
  const capped = (): DayRecord => {
    const q = buildDailyQueue(SIXTY, noon, 10);
    return dayOf(q.reviews, { newCards: q.newCards });
  };

  // request.md:75 "At most 50 ... join a day ... the rest roll forward"
  it('a day built from 60 overdue cards leaves 10 to catch up', () => {
    expect(catchUpLeft(capped(), SIXTY)).toBe(10);
  });

  // plan Step 2 "A day built before this change (uncapped) holds every overdue card, so it reads 0"
  it('a stored day that took every overdue card reads 0', () => {
    expect(catchUpLeft(dayOf(SIXTY.map((c) => c.key)), SIXTY)).toBe(0);
  });

  it('cards answered today (now due later) are not counted', () => {
    const day = capped();
    const answered = SIXTY.map((c) => (day.reviews.includes(c.key) ? due(c.key, noon + 1e9) : c));
    expect(catchUpLeft({ ...day, answered: right(day.reviews) }, answered)).toBe(10);
  });

  it('archived cards are not counted', () => {
    const day = capped();
    const cards = SIXTY.map((c) => (day.reviews.includes(c.key) ? c : { ...c, archived: true }));
    expect(catchUpLeft(day, cards)).toBe(0);
  });
});

describe('no new words while catching up (plan Step 2)', () => {
  // request.md:75 "No new words while any are held back (... raised setting ...)"
  it('raising New per day adds nothing while a card is held back', () => {
    const open = dayOf(['r0'], { newCards: ['n0'] });
    expect(withNewCap(open, [card('r0'), ...NEW, ...overdue(1)], 5)).toBe(open);
  });

  // request.md:75 "(... Keep going)"
  it('Keep going offers no new words while a card is held back', () => {
    const cards = [...QUEUE, ...NEW, ...overdue(3)];
    expect(nextExtraKeys(DONE, cards, 10)).toEqual([]);
    expect(keepGoingPick(DONE, cards, 10)).toEqual([]);
  });

  // plan Step 2 (F1, accepted): a card unarchived mid-day while overdue waits like a held-back one.
  it('an overdue card archived when the day was built, unarchived since, counts as waiting', () => {
    const cards = [...QUEUE, ...NEW, due('u', OLD)];
    expect(catchUpLeft(DONE, cards)).toBe(1);
    expect(keepGoingPick(DONE, cards, 10)).toEqual([]);
  });

  it('with nothing held back, Keep going offers the new words as before', () => {
    expect(keepGoingPick(DONE, [...QUEUE, ...NEW], 10)).toEqual(['n0', 'n1', 'n2', 'n3']);
  });
});

const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const html = (day: DayRecord, cards: StoredCard[]) => {
  const state: TodayState = { status: 'ready', day, cards, streak: 0 };
  return renderToString(<TodayView {...props(state)} />);
};

describe("Keep going while catching up (plan Step 2; request.md:75 Keep going 'says so')", () => {
  const markup = () => html(DONE, [...QUEUE, ...NEW, ...overdue(3)]);
  const keepGoing = () => elements(markup(), 'keep-going');

  it('the card shows, and its note says new words wait', () => {
    expect(keepGoing()).toHaveLength(1);
    const note = decode(shown(elements(keepGoing()[0], 'keep-going__note')[0] ?? ''));
    expect(note).toContain("New words wait until you've caught up.");
  });

  // Code review: an extra round still open shows on Today; Keep going stays hidden until it's
  // finished, as before, rather than saying new words wait beside it
  it('stays hidden while an extra round is open', () => {
    const open = { ...DONE, extraRounds: [['n0']] };
    expect(elements(html(open, [...QUEUE, ...NEW, ...overdue(1)]), 'keep-going')).toEqual([]);
  });

  it('it offers no Learn button', () => {
    // M16 16.2 plan "Size" (catch-up-today :119's `/Learn \d+ new/` goes stale): no tile is named
    // "Learn N more words"; the card still shows (a Practise tile for the overdue words)
    const names = elements(keepGoing()[0] ?? '', 'keep-going__tile-name').map(shown);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => /^Learn /.test(name))).toEqual([]);
  });
});

describe("Today's catch-up line (plan Step 2; request.md:53 'Explain it on Today')", () => {
  const line = (held: number) => {
    const job = elements(html(dayOf(['r0']), [card('r0'), ...overdue(held)]), 'today-job');
    expect(job, 'one .today-job').toHaveLength(1);
    return elements(job[0], 'today-job__catch-up').map((el) => decode(shown(el)));
  };

  // Gate 1: request.md:53's own words, "Catching up: 40 today, the rest over the next 3 days":
  // today's reviews (1 here), D = ceil(held / CATCH_UP_PER_DAY), "the next day" for 1.
  it.each([
    [120, 'Catching up: 1 today, the rest over the next 3 days'],
    [51, 'Catching up: 1 today, the rest over the next 2 days'],
    [50, 'Catching up: 1 today, the rest over the next day'],
    [1, 'Catching up: 1 today, the rest over the next day'],
  ])('%i held back: %j', (held, text) => {
    expect(line(held)).toEqual([text]);
  });

  it('no line when nothing is held back', () => {
    expect(line(0)).toEqual([]);
  });
});

describe('word list: nextReview while catching up (plan Step 2, F2)', () => {
  // Europe/London in December is UTC+0: the day starts at 2026-12-22 00:00 UTC.
  const NOW = Date.UTC(2026, 11, 22, 10);
  const START = Date.UTC(2026, 11, 22);
  const TODAY: DayRecord = { day: '2026-12-22', reviews: ['queued'], newCards: [], answered: {} };
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['a held-back card (due 1 Dec, not in the day)', 'held', Date.UTC(2026, 11, 1), 'Catching up'],
    ["held back, due 1 ms before the day's start", 'edge', START - 1, 'Catching up'],
    ['an overdue card in the day', 'queued', Date.UTC(2026, 11, 1), 'Today'],
    ["due exactly at the day's start, not in the day", 'start', START, 'Tomorrow'],
  ])('%s → %j', (_, key, at, label) => {
    const word = due(key, at);
    vi.stubEnv('TZ', 'Europe/London');
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London');
    expect(nextReview(word, TODAY, NOW)).toBe(label);
  });
});
