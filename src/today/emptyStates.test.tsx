import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { TodayView } from './TodayScreen';

// Sources: plan.md:45-58 (empty-state texts; next review date never earlier than tomorrow's
// midnight), :84-87 (step 3: TZ pinned, time faked); 15.5a drops the New-cards-per-day-0 note.
const NOW = Date.parse('2026-12-13T10:00:00Z'); // Sunday 13 Dec 2026, 10:00 in London
// 'a' unscheduled; 'a@15' due 15 Dec 09:00 UTC; 'a!' archived.
const words = (list: string) => list.split(' ').filter(Boolean);
const BASE = { tags: [], createdAt: 1 };
const SCHEDULE = { stability: 1, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const [key, day] = w.replace('!', '').split('@');
    const schedule = day ? { ...SCHEDULE, due: Date.parse(`2026-12-${day}T09:00:00Z`) } : undefined;
    return { ...BASE, key, front: key, back: key, archived: w.includes('!'), schedule };
  });
const page = (list: string) => {
  const day = { day: '2026-12-13', reviews: [], newCards: [], answered: {} };
  const state = { status: 'ready', day, cards: cards(list), streak: 0 } as const;
  const html = renderToString(h(TodayView, { state, backupDue: false } as never));
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
};
const [NO_CARDS, NOTHING] = ['Add some words to start', 'Nothing due today'];
const FORMATS = 'Paste a list of words, pick a starter deck, or import a card file.';
const ARCHIVED =
  'All your cards are archived. Bring some back from the Word list, or paste a list or import a file.';
const JOIN = "New cards join tomorrow's queue.";

beforeEach(() => {
  vi.stubEnv('TZ', 'Europe/London');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it.each([
  // plan.md:46-48, 84 no cards → two lines; all archived → its own line
  ['no cards', '', [NO_CARDS, FORMATS]],
  ['only archived cards', 'a! b!', [ARCHIVED]],
  // plan.md:49-52, 57, 84-85 unscheduled active cards join tomorrow (15.5a: every goal has room)
  ['an unscheduled card beside a scheduled one', 'a b@15', [NOTHING, JOIN]],
  ['an unscheduled card', 'a', [NOTHING, JOIN]],
  // an archived new card waits for no day: the next review's date
  ['an archived unscheduled card', 'a! b@15', [NOTHING, 'Next review: Tuesday 15 Dec']],
  // 15.5a: 101 reviews tomorrow leave no room for new words in the default 15-minute goal (a batch of
  // 5 takes 100 s): SCHEDULE's lastReview of 1 gives them a Master gap, so they're typing reviews
  // (15 s each, 1,515 s). So the next review's date, not new cards
  [
    'reviews filling tomorrow',
    `a ${Array.from({ length: 101 }, (_, i) => `r${i}@14`).join(' ')}`,
    [NOTHING, 'Next review: Monday 14 Dec'],
  ],
  // plan.md:53-56, 85-86 only scheduled: the earliest active card's date (archived ignored)
  ['only scheduled cards', 'a@20 b@15 c!@14', [NOTHING, 'Next review: Tuesday 15 Dec']],
  // plan.md:53-55, 87 a card due earlier today (09:00) gives tomorrow's date
  ['a card due earlier today', 'a@13 b@20', [NOTHING, 'Next review: Monday 14 Dec']],
] as const)('%s', (_, list, lines) => {
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London');
  const text = page(list);
  for (const line of lines) expect(text).toContain(line);
  if (list !== '') expect(text).not.toContain(NO_CARDS);
});
