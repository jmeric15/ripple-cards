import { describe, expect, it } from 'vitest';
import { readKey, writeKey, type KeyValueStore } from '../backup/lastBackup';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { extraRoundAt, roundAt } from './rounds';
import { markShown, readShown, testWords } from './testFirst';
import type { TodayState } from './todayActions';

// Acceptance, 15.2 plan Step 1 "The shown words". Sources:
// - milestone plan (.git/ripple-m13-16-plan.md:124-126, 15.2): "Words shown are stored per day in
//   localStorage (outside the backup, cleared the next day), so a reload after the intro doesn't
//   test them again and grade a just-seen word Easy."
// - milestone plan :198-199 ("Stored data and backups"): "localStorage, not backed up: … Test it
//   first's shown words per day (15.2)".
// - milestone plan :122-123: "Before a New words round (and a Keep going one), … asks each new word";
//   :127 "New reverse cards skip the test"; D3 (:259-260) "new reverse cards skip it; Keep going's
//   new words are tested too".
// - design (.git/ripple-m13-16-design.md:11, row "1 Meet"): Test it first, "Then (only for words not
//   known) intro + Matching"; design :48-49 "Words known in Test it first don't take a place (the next
//   word is tested instead)".
// Names and seams (readKey/writeKey, readShown/markShown, testWords) are the part plan's Step 1.

const TODAY = '2026-12-25';
const YESTERDAY = '2026-12-24';

/** An in-memory localStorage: Node has none. */
const memory = (): KeyValueStore => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
};
/** Every item not yet written holds `raw`, so a malformed item is seeded without naming its key. */
const holding = (raw: string): KeyValueStore => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? raw,
    setItem: (key, value) => void items.set(key, value),
  };
};
// Private mode or blocked site data: reading throws.
const unreadable: KeyValueStore = {
  getItem: () => {
    throw new Error('SecurityError: the operation is insecure');
  },
  setItem: () => {
    throw new Error('SecurityError: the operation is insecure');
  },
};
// Full storage: reads work, every write is refused.
const refusing: KeyValueStore = {
  getItem: () => null,
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('readKey / writeKey: the localStorage helpers, shared (plan Step 1)', () => {
  // Plan Step 1: the try/catch pair from backupPrompt.ts:18-33, exported beside KeyValueStore.
  it('reads back what was written, and null for a key never written', () => {
    const store = memory();
    writeKey('ripple.acceptance.a', 'hello', store);
    expect(readKey('ripple.acceptance.a', store)).toBe('hello');
    expect(readKey('ripple.acceptance.never', store)).toBeNull();
  });

  // backupPrompt.ts:22-23 "storage can throw in private mode": unreadable is undefined, not null.
  it('reads undefined when storage throws', () => {
    expect(readKey('ripple.acceptance.a', unreadable)).toBeUndefined();
  });

  // backupPrompt.ts:30-31 "Refused (quota, private mode)": swallowed.
  it('a refused write does not throw', () => {
    expect(() => writeKey('ripple.acceptance.a', 'x', refusing)).not.toThrow();
  });
});

describe('readShown / markShown: the words shown today (plan Step 1)', () => {
  // :124-126 "stored per day": a readable store with nothing yet is an empty list, not unreadable.
  it('reads [] before any word is shown', () => {
    expect(readShown(TODAY, memory())).toEqual([]);
  });

  // :124-126 a shown word is remembered for the day, so a reload doesn't test it again.
  it('reads back the words marked shown today, in the order shown', () => {
    const store = memory();
    markShown(TODAY, 'k0', store);
    markShown(TODAY, 'k3', store);
    expect(readShown(TODAY, store)).toEqual(['k0', 'k3']);
  });

  // :124-125 "cleared the next day"
  it("ignores another day's shown words", () => {
    const store = memory();
    markShown(YESTERDAY, 'k0', store);
    expect(readShown(TODAY, store)).toEqual([]);
  });

  // :124-125 "cleared the next day": the first mark after midnight starts the new day's list.
  it("a mark on a new day replaces the old day's list", () => {
    const store = memory();
    markShown(YESTERDAY, 'k0', store);
    markShown(YESTERDAY, 'k1', store);
    markShown(TODAY, 'k2', store);
    expect(readShown(TODAY, store)).toEqual(['k2']);
    expect(readShown(YESTERDAY, store)).toEqual([]);
  });

  // Plan Step 1: a damaged item reads as nothing shown and is replaced by the next mark, so Test it
  // first (:122 "asks each new word") can't be switched off for good by one bad write.
  it.each([
    ['bad JSON', '{"day":"2026-12-25","keys":['],
    ['keys not a list', '{"day":"2026-12-25","keys":"k0"}'],
    ['keys holding a non-string', '{"day":"2026-12-25","keys":[7]}'],
    ['a bare list', '["k0"]'],
    ['a number', '42'],
  ])('%s reads as [] and the next mark replaces it', (_, raw) => {
    const store = holding(raw);
    expect(readShown(TODAY, store)).toEqual([]);
    markShown(TODAY, 'k1', store);
    expect(readShown(TODAY, store)).toEqual(['k1']);
  });

  // Plan Step 1 "undefined only when storage can't be read at all": Today can then tell "nothing
  // shown" from "can't know what was shown" (:124-126, a reload couldn't keep the promise).
  it('reads undefined when storage throws', () => {
    expect(readShown(TODAY, unreadable)).toBeUndefined();
  });

  // Plan Step 1 "a refused write is harmless"
  it('a refused mark does not throw, and nothing reads as shown', () => {
    expect(() => markShown(TODAY, 'k0', refusing)).not.toThrow();
    expect(readShown(TODAY, refusing)).toEqual([]);
  });
});

describe('testWords: the words Test it first asks (plan Step 1)', () => {
  const DAY_MS = 86_400_000;
  const NOW = Date.UTC(2026, 11, 25, 9);
  const met: Schedule = {
    ...{ due: NOW + 30 * DAY_MS, stability: 30, lastReview: NOW - DAY_MS, difficulty: 5 },
    ...{ reps: 3, lapses: 0 },
  };
  const word = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
    ...{ key, front: `word ${key}`, back: `meaning ${key}`, tags: [], archived: false },
    ...{ createdAt: 1, ...extra },
  });
  // k0 k1 reviews (Recognise); k2–k5 today's new words; k6 met (its reverse is new); k7–k9 spare.
  const CARDS = [
    ...['k0', 'k1', 'k2', 'k3', 'k4', 'k5'].map((key) => word(key)),
    word('k6', { schedule: met, best: 3 }),
    ...['k7', 'k8', 'k9'].map((key) => word(key)),
  ];
  const dayOf = (extra: Partial<DayRecord> = {}): DayRecord => ({
    ...{ day: TODAY, reviews: ['k0', 'k1'], newCards: ['k2', 'k3', 'k4', 'k5'], answered: {} },
    ...extra,
  });
  const stateOf = (day: DayRecord, extra: { reverseDecks?: string[] } = {}): TodayState => ({
    ...{ status: 'ready', day, cards: CARDS, streak: 0 },
    ...extra,
  });
  const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);
  /** testWords over the running round at `index`, as Today builds it. */
  const wordsOf = (state: TodayState, index: number, shown: string[]) => {
    const running = roundAt(state, index)!;
    return keysOf(testWords(running.round, running.day, shown));
  };

  // :122-123 "asks each new word"
  it("gives the New words round's words, in their order", () => {
    expect(wordsOf(stateOf(dayOf()), 0, [])).toEqual(['k2', 'k3', 'k4', 'k5']);
  });

  // :124-126 a shown word isn't tested again; an answered one is no longer new to ask.
  it('drops words answered today and words already shown', () => {
    const day = dayOf({ answered: { k3: 'right' } });
    expect(wordsOf(stateOf(day), 0, ['k4'])).toEqual(['k2', 'k5']);
  });

  // :127 "New reverse cards skip the test"; D3 (:259) "new reverse cards skip it"
  it('never gives a new back-to-front card', () => {
    const day = dayOf({ newCards: ['k2', 'k3', 'rev:k6'] });
    const state = stateOf(day, { reverseDecks: ['My words'] });
    // Precondition: the round itself plays the reverse card.
    expect(keysOf(roundAt(state, 0)!.round.cards)).toContain('rev:k6');
    expect(wordsOf(state, 0, [])).toEqual(['k2', 'k3']);
  });

  // design :48-49 "the next word is tested instead": a replacement appended to today's list is
  // asked after the others.
  it('gives a replacement word last, after the words still to ask', () => {
    const day = dayOf({
      newCards: ['k2', 'k3', 'k4', 'k5', 'k7'],
      answered: { k2: 'alreadyKnown' },
    });
    expect(wordsOf(stateOf(day), 0, [])).toEqual(['k3', 'k4', 'k5', 'k7']);
  });

  // :122 "Before a New words round (and a Keep going one)": never before a review round.
  it('gives nothing for a Recognise round', () => {
    const state = stateOf(dayOf());
    expect(roundAt(state, 1)?.title).toBe('Recognise'); // precondition
    expect(wordsOf(state, 1, [])).toEqual([]);
  });

  // D3 (:260) "Keep going's new words are tested too"
  it("gives a Keep going round's own words", () => {
    const day = dayOf({ extraRounds: [['k8', 'k9']] });
    const running = extraRoundAt(stateOf(day), 0)!;
    expect(keysOf(testWords(running.round, running.day, []))).toEqual(['k8', 'k9']);
  });
});
