import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { recordAheadAnswer } from './todayActions';

// Acceptance, M16 16.4 "Review ahead tile and round", plan v2 Step 3 (README.md,
// docs/iphone-checklist.md, streak.ts, todayActions.ts). Sources:
// - plan v2 (plan.md) Step 3 :50-57 README "the Review ahead tile (up to 10, soonest due first, both
//   directions, each at its level's game, saved like any answer so it counts; not asked again
//   today; the day stays done; offered while catching up; tomorrow has fewer reviews, not fewer
//   minutes, as the goal fills freed time with new words, 16.3 F7; leave the round (Stop or a
//   reload) and the tile picks again: the cards not yet answered, soonest first, topped up to 10,
//   so a pending re-ask isn't kept (r1 F1); answering a whole day's cards ahead can leave that day
//   with nothing due, which keeps the streak and offers no Keep going that day, c1-F4 and r1 F9).
//   Checklist: Milestone 16 items (the tile at 320/390 pt light and dark; the round plays by level
//   and its answers survive a reload; Undo; the day stays done)"; :58 "streak.ts:23 doc premise:
//   answers given ahead can empty a later day (c1-F4)"; :59-61 "the ahead refusal names the rule
//   ("isn't one Review ahead can take on <day>") …; the public docs say "Never throws" and that an
//   ahead answer may store a tick the day had already earned".
// - design ripple-m13-16-design.md:74 "**Review ahead** (tomorrow's cards now; counts, so tomorrow is
//   lighter)"; milestone plan ripple-m13-16-plan.md:165-167.
// - 16.3's deferred code notes (plan.outline.md "Deferred code NOTEs from 16.3's review"): c1-F1 the
//   refusal "says 'isn't due by tomorrow's end and outside the day's lists', which is false for an
//   overdue card and for a list card due tomorrow"; c1-F2 "Never throws"; c1-F4 the streak premise.
// Docs are read from disk, whitespace collapsed, as readme-keep-going.acceptance does. The README
// checks look in the Review ahead text only: from the tile's bold name to the next Keep going
// tile's bold name (Learn or Practise), so a word in another tile's text can't pass them.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const README = read('../../README.md');
const CHECKLIST = read('../../docs/iphone-checklist.md');

/** The README Today section's Review ahead text: its bold name up to the next tile's. */
const reviewAhead = (() => {
  const today = section(README, 'Today');
  const start = today.search(/\*\*Review (?:N|\d+) cards? ahead\*\*|\*\*Review ahead\*\*/);
  if (start < 0) return '';
  const rest = today.slice(start + 2);
  const next = rest.search(/\*\*(?:Learn|Practise)\b/);
  return today.slice(start, start + 2 + (next < 0 ? 2000 : Math.min(next, 2000)));
})();

describe('README: the Review ahead tile (plan Step 3)', () => {
  it('names the tile in bold in the Today section', () => {
    expect(reviewAhead).not.toBe('');
  });

  it.each<[string, RegExp]>([
    ['up to 10 cards', /up to 10\b/],
    ['soonest due first', /soonest/i],
    ['both directions', /both directions|back[- ]to[- ]front/i],
    ["each at its level's game", /\blevels?\b/i],
    ['saved like any answer, so it counts', /\bcounts?\b/i],
    ['not asked again today', /\b(?:not|n't|never)\b[^.]*\basked again\b/i],
    ['the day stays done', /stays (?:done|complete|ticked)/i],
    ['offered while catching up', /catching up/i],
    ['tomorrow has fewer reviews', /fewer reviews/i],
    ['… not fewer minutes', /minutes/i],
    ['… as the goal fills the freed time with new words', /new words/i],
    ['leaving the round by Stop', /\bStop\b/],
    ['… or a reload', /reload/i],
    ['the tile picks again: the cards not yet answered', /not yet answered|unanswered/i],
    ['… topped up to 10', /topped up|tops? (?:it )?up/i],
    ["… so a pending re-ask isn't kept", /\b(?:isn't|is not|aren't|are not|not) kept\b/i],
    ["answering a day's cards ahead can leave it with nothing due", /nothing due/i],
    ['… which keeps the streak', /streak/i],
  ])('says %s', (_, pattern) => {
    expect(reviewAhead).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 16 Review ahead items (plan Step 3)', () => {
  /** Every Milestone 16 checklist item about Review ahead, whitespace collapsed. */
  const items = flat(CHECKLIST)
    .split(/(?=- \[[ x]\] )/)
    .filter((item) => /Milestone 16/.test(item) && /Review/.test(item) && /ahead/.test(item));

  it.each<[string, (item: string) => boolean]>([
    [
      'the tile at 320 and 390 pt, light and dark',
      (i) => /\b320\b/.test(i) && /\b390\b/.test(i) && /light and dark/i.test(i),
    ],
    [
      'the round plays by level and its answers survive a reload',
      (i) => /\blevels?\b/i.test(i) && /reload/i.test(i),
    ],
    ['Undo', (i) => /\bUndo\b/.test(i)],
    ['the day stays done', (i) => /stays (?:done|complete|ticked)/i.test(i)],
  ])('an item checks %s', (_, check) => {
    expect(items.some(check)).toBe(true);
  });
});

/** The doc comment just above `decl` in `source`, whitespace collapsed. */
const docAbove = (source: string, decl: string) => {
  const at = source.indexOf(decl);
  expect(at, decl).toBeGreaterThan(0);
  const end = source.lastIndexOf('*/', at);
  return flat(source.slice(source.lastIndexOf('/**', end), end));
};

describe("16.3's deferred notes: the docs (plan Step 3)", () => {
  const actions = read('./todayActions.ts');

  // plan :60-61 "the public docs say 'Never throws'" (c1-F2): saveAnswer returns { ok: false }
  it.each(['export const recordAnswer', 'export const recordAheadAnswer'])(
    'the doc above `%s` says it never throws',
    (decl) => {
      expect(docAbove(actions, decl)).toMatch(/Never throws/);
    },
  );

  // plan :61 "and that an ahead answer may store a tick the day had already earned" (c1-F2: "today it
  // says the tick stays as it is")
  it("recordAheadAnswer's doc says it may store a tick the day had already earned", () => {
    const doc = docAbove(actions, 'export const recordAheadAnswer');
    expect(doc).toMatch(/tick/);
    expect(doc).toMatch(/earned/);
    expect(doc).not.toMatch(/tick stays? as (?:it is|they are)/);
  });

  // plan :58 "streak.ts:23 doc premise: answers given ahead can empty a later day (c1-F4)"
  it("idleGapDays' doc allows for answers given ahead", () => {
    expect(docAbove(read('./streak.ts'), 'export async function idleGapDays')).toMatch(/ahead/i);
  });
});

// --- the refusal ---------------------------------------------------------------------------------
const DAY_KEY = '2026-03-10';
const NOW = Date.UTC(2026, 2, 10, 12); // 10 Mar 12:00 UTC
const sched = (due: number): Schedule => ({
  ...{ due, lastReview: due - 2 * 86_400_000, stability: 2, difficulty: 5, reps: 2, lapses: 0 },
});
const card = (key: string, due: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: sched(due),
});
const OVERDUE = card('overdue', Date.UTC(2026, 2, 9, 9)); // due yesterday: catch-up's
const LISTED = card('listed', Date.UTC(2026, 2, 11, 9)); // in today's reviews, due tomorrow
const AHEAD = card('ahead', Date.UTC(2026, 2, 11, 9)); // due tomorrow, outside the lists
const OPEN: DayRecord = { day: DAY_KEY, reviews: ['listed'], newCards: [], answered: {} };
const RULE = `isn't one Review ahead can take on ${DAY_KEY}`;

describe("16.3's deferred notes: the ahead refusal names the rule (plan Step 3)", () => {
  beforeEach(async () => {
    vi.stubEnv('TZ', 'UTC');
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    const db = await getDb();
    for (const c of [OVERDUE, LISTED, AHEAD]) await db.put('cards', c);
    await db.put('days', OPEN);
  });
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  // plan :59-60 'the ahead refusal names the rule ("isn't one Review ahead can take on <day>")';
  // c1-F1: the old text was false for exactly these two cards.
  it.each([
    ['an overdue card', 'overdue'],
    ["an unanswered card in the day's lists, due tomorrow", 'listed'],
  ])('refuses %s, naming the card and the rule', async (_, key) => {
    const result = await recordAheadAnswer(DAY_KEY, key, 'right', NOW, undefined, [], []);
    expect(result.ok).toBe(false);
    const message = result.ok ? '' : result.message;
    expect(message).toContain(`"${key}"`);
    expect(message).toContain(RULE);
    expect(message).not.toMatch(/tomorrow's end/);
  });

  // Control (passes on base): a card ahead still saves.
  it('still saves a card ahead', async () => {
    const result = await recordAheadAnswer(DAY_KEY, 'ahead', 'right', NOW, undefined, [], []);
    expect(result).toMatchObject({ ok: true });
  });
});
