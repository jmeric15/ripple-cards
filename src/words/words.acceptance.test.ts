import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import {
  listDay,
  listFocus,
  nextReview,
  renameCancelled,
  renameLanded,
  searchWords,
  withArchived,
  withSaved,
} from './words';

// Acceptance, plan step 2 ("### 2. Word list logic"). request.md "This PR": "Search, then each word
// with its next review date." Labels, folding and focus targets are the plan's (step 2).
const card = (front: string, back: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `front:${front}`, front, back, tags: [], archived: false, createdAt: 5 },
  ...extra,
});
const scheduled = (front: string, due: number, extra: Partial<StoredCard> = {}) =>
  card(front, 'b', {
    schedule: { due, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
    ...extra,
  });
const fronts = (cards: StoredCard[]) => cards.map((c) => c.front);

describe('searchWords (plan step 2)', () => {
  const DECK = [
    card('perro', 'dog'),
    card('x-ray', 'radiografía'),
    card('Gato', 'cat'),
    card('café', 'coffee'),
    card('árbol', 'tree'),
    card('casa', 'house', { archived: true }),
  ];
  const ALL = ['árbol', 'café', 'Gato', 'perro', 'x-ray'];

  it.each([
    // plan step 2: an empty query, or one that's only punctuation, gives every card; sorted by
    // front with base sensitivity (so "árbol" sorts with a, "Gato" with g)
    ['an empty query', '', ALL, ['casa']],
    ['a punctuation-only query', '?!', ALL, ['casa']],
    // plan step 2 "so 'cafe' finds 'café'"
    ['accents and case folded', 'CAFE', ['café'], []],
    ['the back searched too, accents folded', 'radiografia', ['x-ray'], []],
    // plan step 2 "'x ray' finds 'x-ray'" (spaces removed after normaliseTyped)
    ['spaces and punctuation ignored', 'x ray', ['x-ray'], []],
    ['a part of a word', 'a', ['árbol', 'café', 'Gato', 'x-ray'], ['casa']],
    ['archived cards split out', 'house', [], ['casa']],
    ['nothing found', 'zzz', [], []],
  ])('%s: %j', (_, query, active, archived) => {
    const found = searchWords(DECK, query);
    expect(fronts(found.active)).toEqual(active);
    expect(fronts(found.archived)).toEqual(archived);
  });
});

describe('nextReview (plan step 2)', () => {
  // Pinned zone, asserted first, as src/schedule/day.test.ts does. Instants are UTC literals.
  const pinZone = (zone: string) => {
    vi.stubEnv('TZ', zone);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
  };
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const NOW = Date.UTC(2026, 11, 22, 10); // Tue 22 Dec 2026, 10:00 GMT
  const DAY: DayRecord = {
    day: '2026-12-22',
    reviews: ['front:queued', 'front:missed', 'front:passed'],
    newCards: ['front:fresh'],
    extraRounds: [['front:extra']],
    answered: { 'front:missed': 'wrong', 'front:passed': 'right' },
  };

  it.each([
    // rule 1 "Today": in dayKeys(day) and not answered
    ['a queued review not yet answered', scheduled('queued', Date.UTC(2026, 11, 20)), 'Today'],
    // rule 1 "A new word queued today says Today, not New"
    ['a queued new word', card('fresh', 'b'), 'Today'],
    // LT2b: an old extra round shows nowhere on Today, so its word reads as any other.
    ['a word in an old Keep going extra round', card('extra', 'b'), 'New'],
    // rule 2
    ['an unqueued word with no schedule', card('later', 'b'), 'New'],
    // rule 3: max(due, next local midnight)
    ['answered Again today (due in 10 min)', scheduled('missed', NOW + 600_000), 'Tomorrow'],
    ['answered today, due in 3 days', scheduled('passed', Date.UTC(2026, 11, 25, 9)), 'In 3 days'],
    ['due earlier today but not queued', scheduled('late', Date.UTC(2026, 11, 22, 8)), 'Tomorrow'],
    ['due exactly at the next midnight', scheduled('m', Date.UTC(2026, 11, 23)), 'Tomorrow'],
    ['due the day after tomorrow', scheduled('d2', Date.UTC(2026, 11, 24)), 'In 2 days'],
    ['due in 6 days', scheduled('d6', Date.UTC(2026, 11, 28, 12)), 'In 6 days'],
    ['due in 7 days: a date', scheduled('d7', Date.UTC(2026, 11, 29)), '29 Dec'],
    ['due next year: the year shown', scheduled('y', Date.UTC(2027, 0, 3, 9)), '3 Jan 2027'],
  ])('%s → %j', (_, word, label) => {
    pinZone('Europe/London');
    expect(nextReview(word, DAY, NOW)).toBe(label);
  });

  // plan step 2: "`day` is undefined when every card is archived"
  it.each([
    ['no schedule', card('a', 'b'), 'New'],
    // Code review round 1: with no record, Today's next open queues every due card.
    ['overdue', scheduled('a', Date.UTC(2026, 11, 1)), 'Today'],
    ['due tomorrow', scheduled('a', Date.UTC(2026, 11, 23, 9)), 'Tomorrow'],
  ])('with no day record: %s → %j', (_, word, label) => {
    pinZone('Europe/London');
    expect(nextReview(word, listDay(undefined, [word], NOW), NOW)).toBe(label);
  });

  // M8 6.5 code review: with no record, the next open takes at most 50 overdue cards (most overdue
  // first), so the 51st most overdue waits too
  it('with no day record, an overdue card past the catch-up share reads "Catching up"', () => {
    pinZone('Europe/London');
    const cards = Array.from({ length: 51 }, (_, i) =>
      scheduled(`k${String(i).padStart(2, '0')}`, Date.UTC(2026, 10, 1 + i)),
    );
    const day = listDay(undefined, cards, NOW);
    expect(nextReview(cards[0], day, NOW)).toBe('Today');
    expect(nextReview(cards[50], day, NOW)).toBe('Catching up');
  });

  // plan step 2 "counted in calendar days ... so a 23- or 25-hour daylight-saving day can't shift
  // it". UK clocks go forward on Sun 28 Mar 2027 (01:00 GMT → 02:00 BST).
  it.each([
    // Sun 28 Mar 23:30 BST = 22:30 UTC
    ['late on the 23-hour day', Date.UTC(2027, 2, 28, 22, 30), 'Tomorrow'],
    // Mon 29 Mar 00:30 BST = Sun 28 Mar 23:30 UTC
    ['just after the midnight that follows it', Date.UTC(2027, 2, 28, 23, 30), 'In 2 days'],
  ])('across the spring change, %s → %j', (_, due, label) => {
    pinZone('Europe/London');
    const now = Date.UTC(2027, 2, 27, 12); // Sat 27 Mar 2027, 12:00 GMT
    expect(nextReview(scheduled('a', due), listDay(undefined, [], now), now)).toBe(label);
  });

  // The date is the local one: 03:00 UTC on 3 Jan is 22:00 on 2 Jan in New York (EST, UTC-5).
  it('shows the local calendar date', () => {
    pinZone('America/New_York');
    const now = Date.UTC(2026, 11, 22, 15);
    const card = scheduled('a', Date.UTC(2027, 0, 3, 3));
    expect(nextReview(card, listDay(undefined, [], now), now)).toBe('2 Jan 2027');
  });
});

describe('withSaved and withArchived (plan step 2)', () => {
  const A = card('a', 'one');
  const B = card('b', 'two');
  const byKey = (cards: StoredCard[]) => Object.fromEntries(cards.map((c) => [c.key, c]));

  it('withSaved replaces a card saved under the same key', () => {
    const edited = { ...A, back: 'uno' };
    const cards = [A, B];
    expect(byKey(withSaved(cards, edited))).toEqual({ [A.key]: edited, [B.key]: B });
    expect(cards).toEqual([A, B]);
  });

  // plan step 2 "drops `from` (or the card's own key) and adds `card`"
  it('withSaved drops the old key when the save moved it', () => {
    const moved = { ...A, key: 'id:app-1', id: 'app-1', front: 'aa' };
    const result = withSaved([A, B], moved, A.key);
    expect(result).toHaveLength(2);
    expect(byKey(result)).toEqual({ [B.key]: B, 'id:app-1': moved });
  });

  it.each([
    ['archives', [A, B], A.key, true, { [A.key]: { ...A, archived: true }, [B.key]: B }],
    ['unarchives', [{ ...A, archived: true }, B], A.key, false, { [A.key]: A, [B.key]: B }],
    ['ignores an unknown key', [A, B], 'front:zz', true, { [A.key]: A, [B.key]: B }],
  ])('withArchived %s', (_, cards, key, archived, expected) => {
    const before = structuredClone(cards);
    expect(byKey(withArchived(cards, key, archived))).toEqual(expected);
    expect(cards).toEqual(before);
  });
});

describe('listFocus (plan step 2)', () => {
  const HEADING = '[data-focus="screen"]';
  const ROW = '[data-focus="word"][data-key="front:perro"]';
  const K = 'front:perro';

  it.each([
    ['nothing: the screen heading', {}, HEADING],
    ['editing: the form heading', { editing: K }, HEADING],
    ['editing wins over a toast', { editing: K, toast: { kind: 'archived', key: K } }, HEADING],
    ['back from the form: the row', { focusWord: K }, ROW],
    [
      'after Undo or Unarchive: the row',
      { focusWord: K, toast: { kind: 'restored', key: K } },
      ROW,
    ],
  ] as const)('%s', (_, view, selector) => {
    expect(listFocus(view).selector).toBe(selector);
  });

  it('an archived toast targets something other than the heading or a row', () => {
    const { selector } = listFocus({ toast: { kind: 'archived', key: K } });
    expect(selector).not.toBe(HEADING);
    expect(selector).not.toContain('data-key');
  });

  // plan step 2: `"` and `\` escaped by hand, as `key.replace(/["\\]/g, '\\$&')`
  it('escapes " and \\ in a key', () => {
    const key = 'front:say "hi" \\';
    expect(listFocus({ focusWord: key }).selector).toBe(
      '[data-focus="word"][data-key="front:say \\"hi\\" \\\\"]',
    );
  });

  // M10 8.2a review: focus on the Decks screen, and back from it.
  it.each([
    ['opening Decks: the heading', { decks: { draft: '' } }, HEADING],
    [
      'renaming: the name field',
      { decks: { editing: 'Spanish', draft: 'x' } },
      '.deck-rename input',
    ],
    [
      "after Save or Cancel: that deck's Rename button, quoted",
      { decks: { draft: '', focusDeck: 'Say "hi"' } },
      '[data-focus="rename"][data-deck="Say \\"hi\\""]',
    ],
    ['back from Decks: the Decks button', { fromDecks: true }, '[data-focus="decks"]'],
  ] as const)('Decks: %s', (_, view, selector) => {
    expect(listFocus(view).selector).toBe(selector);
  });

  // Focus moves only when the key changes (focusDue), so each move needs a new key.
  it.each([
    ['saving or cancelling the form', { editing: K }, { focusWord: K }],
    [
      'Undo after Archive',
      { toast: { kind: 'archived', key: K } },
      { focusWord: K, toast: { kind: 'restored', key: K } },
    ],
  ] as const)('%s changes the focus key', (_, before, after) => {
    expect(listFocus(after).key).not.toBe(listFocus(before).key);
  });
});

// M10 8.2a review: what a rename's answer and Cancel do to the view.
describe('renameLanded and renameCancelled', () => {
  const open = { decks: { editing: 'Spanish', draft: 'French typed later' } };

  it('a refusal keeps the field open with what was typed meanwhile', () => {
    expect(renameLanded(open, 'Spanish', { refusal: 'No' })).toEqual({
      decks: { editing: 'Spanish', draft: 'French typed later', refusal: 'No' },
    });
  });

  it('a rename closes the form, says so and focuses the renamed deck', () => {
    expect(renameLanded(open, 'Spanish', { from: 'Spanish', to: 'Castellano' })).toEqual({
      decks: { draft: '', renamed: { from: 'Spanish', to: 'Castellano' }, focusDeck: 'Castellano' },
    });
  });

  it('a late answer, once that rename is closed, changes nothing (a second Save tap)', () => {
    const done = { decks: { draft: '', renamed: { from: 'Spanish', to: 'Castellano' } } };
    expect(renameLanded(done, 'Spanish', { refusal: 'exists' })).toBe(done);
    expect(renameLanded({}, 'Spanish', { refusal: 'exists' })).toEqual({});
  });

  it('Cancel closes the form and focuses that deck', () => {
    expect(renameCancelled(open.decks)).toEqual({ decks: { draft: '', focusDeck: 'Spanish' } });
  });
});
