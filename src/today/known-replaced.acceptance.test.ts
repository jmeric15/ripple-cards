import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { OUTCOMES, type Outcome } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type ReviewEntry, type StoredCard } from '../storage/db';
import {
  freesPlace,
  KNOWN_REPLACED_MAX,
  placesFreed,
  withKnownReplaced,
  withNewCap,
} from './rounds';
import {
  addNewToday,
  loadToday,
  pauseChanged,
  recordAnswer,
  type AnswerResult,
} from './todayActions';

// Acceptance, 15.1 plan Step 2 "A known word frees its place". Sources:
// - milestone plan (ripple-m13-16-plan.md:117-119): "A known word frees its place: the next new word
//   in import order is appended, in the same transaction and before the tick is worked out
//   (`todayActions.ts:180-187`), to the list it came from (`newCards` or a Keep going round); at
//   most 10 known words replaced a day (D3)."
// - D3 (plan :259-260): "at most 10 known words replaced a day; new reverse cards skip it; Keep
//   going's new words are tested too."
// - design (ripple-m13-16-design.md:48-49): "at most 10 a day. Words known in Test it first don't
//   take a place (the next word is tested instead)." Places are New cards per day's count of
//   today's new words (withNewCap, rounds.ts:418-433), which raising the setting and unpausing a
//   deck both read; read with D3, a known word past the 10th is not replaced, so keeps its place.
// - Today's rules kept: new words join in import order, never a reverse card, never a paused deck's
//   or an archived word, none while overdue cards wait (rounds.ts:396-409); recordAnswer saves all
//   or nothing (todayActions.ts:150); 13.2's note: the saved answer passes a v7 parseBackup.
// "known" is the outcome `alreadyKnown` (renamed in 13.2, scheduler.ts:28). Expected keys are
// literals worked by hand from ORDER below. Tokyo (UTC+9, no DST): NOW is 12:00 on 2026-03-10.
const NOW = Date.UTC(2026, 2, 10, 3);
const TODAY = '2026-03-10';
const YESTERDAY = '2026-03-09';
const DAY = 86_400_000;
const OLD = Date.UTC(2025, 0, 1);
const DUE_TODAY = Date.UTC(2026, 2, 10, 1); // 10:00 local: due today, not overdue
const SP = 'Spanish';
const FR = 'French';

const word = (key: string, createdAt: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...extra,
});
const scheduled = (key: string, due: number, extra: Partial<StoredCard> = {}): StoredCard =>
  word(key, OLD - 1, {
    schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
    ...extra,
  });
// Import order (createdAt), deliberately not alphabetical: dom, kot, les, mir, god, den, sok, nos,
// rot, zub, syn, chas, lug, pol, bok, vek, gol, sad, mel, pir, tok, ryad, dub, dym, zal.
const ORDER = [
  ...['dom', 'kot', 'les', 'mir', 'god', 'den', 'sok', 'nos', 'rot', 'zub'],
  ...['syn', 'chas', 'lug', 'pol', 'bok', 'vek', 'gol', 'sad', 'mel', 'pir'],
  ...['tok', 'ryad', 'dub', 'dym', 'zal'],
];
const WORDS = ORDER.map((key, i) => word(key, OLD + i));
const REVIEW = scheduled('r', DUE_TODAY);
const CARDS = [REVIEW, ...WORDS];

const outcomes = (keys: string[], outcome: Outcome) =>
  Object.fromEntries(keys.map((key) => [key, outcome]));
const known = (keys: string[]) => outcomes(keys, 'alreadyKnown');
const right = (keys: string[]) => outcomes(keys, 'right');
/** Today with review r answered and these new words. */
const dayOf = (newCards: string[], extra: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: TODAY, reviews: ['r'], newCards, answered: right(['r']) },
  ...extra,
});

const seed = async (cards: StoredCard[], days: DayRecord[] = []) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  for (const d of days) await db.put('days', d);
};
// Read through a second connection, so a mocked transaction on the shared one can't interfere.
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all(
    (['cards', 'days', 'reviewLog'] as const).map((store) => db.getAll(store)),
  );
  db.close();
  return { cards: cards as StoredCard[], days: days as DayRecord[], log: log as ReviewEntry[] };
};
const storedDay = async () => (await stored()).days.find((d) => d.day === TODAY);
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const know = (key: string, paused: string[] = [], reverseDecks: string[] = [], dayKey = TODAY) =>
  recordAnswer(dayKey, key, 'alreadyKnown', NOW, undefined, paused, reverseDecks);
const saved = (result: AnswerResult): DayRecord => {
  if (!result.ok) throw new Error(result.message);
  return result.day;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined); // the default settings, whatever the host stores
});
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the rule (plan Step 2)', () => {
  // milestone plan :117 "A known word frees its place": only "knew it already" does
  it('only an alreadyKnown answer frees a place', () => {
    expect(OUTCOMES.filter(freesPlace)).toEqual(['alreadyKnown']);
  });

  // D3 (plan :259) "at most 10 known words replaced a day"
  it('replaces at most 10 known words a day', () => {
    expect(KNOWN_REPLACED_MAX).toBe(10);
  });

  // design :49 "don't take a place", capped by D3 (plan :259): the places freed are the day's known
  // new words (today's list and Keep going's), at most 10; a review never took a new word's place.
  it.each([
    {
      name: 'two known words',
      day: dayOf(['dom', 'kot', 'les'], { answered: known(['dom', 'kot']) }),
      freed: 2,
    },
    {
      name: 'fifteen known words',
      day: dayOf(ORDER.slice(0, 20), { answered: known(ORDER.slice(0, 15)) }),
      freed: 10,
    },
    {
      name: 'a known word in a Keep going round',
      day: dayOf(['dom'], { extraRounds: [['kot', 'les']], answered: known(['kot']) }),
      freed: 1,
    },
    { name: 'a known review', day: dayOf(['dom'], { answered: known(['r']) }), freed: 0 },
  ])('$name: $freed places freed', ({ day, freed }) => {
    expect(placesFreed(day)).toBe(freed);
  });
});

describe('withKnownReplaced (plan Step 2, pure)', () => {
  // milestone plan :117-119 "the next new word in import order is appended … to the list it came
  // from"; D3 "at most 10 known words replaced a day", counted over the day's lists, and "Keep
  // going's new words are tested too". 9 known in today's list (their 9 replacements appended),
  // the queue done, Keep going's round bok, vek: bok is the 10th known word, vek the 11th.
  const NINE = ['dom', 'kot', 'les', 'mir', 'god', 'den', 'sok', 'nos', 'rot'];
  const TENTH: DayRecord = dayOf([...NINE, ...['zub', 'syn', 'chas', 'lug', 'pol']], {
    complete: true,
    extraRounds: [['bok', 'vek']],
    answered: {
      ...right(['r', 'zub', 'syn', 'chas', 'lug', 'pol']),
      ...known([...NINE, 'bok']),
    },
  });

  // LT2b: nothing is written to extraRounds now, so a known word in an old extra round frees nothing.
  it('the 10th known word of the day, in an old Keep going round, gets no replacement', () => {
    expect(withKnownReplaced(TENTH, 'bok', CARDS)).toBe(TENTH);
  });

  it('the 11th known word of the day gets none', () => {
    const eleventh: DayRecord = {
      ...TENTH,
      extraRounds: [['bok', 'vek', 'gol']],
      answered: { ...TENTH.answered, vek: 'alreadyKnown' },
    };
    expect(withKnownReplaced(eleventh, 'vek', CARDS)).toEqual(eleventh);
  });
});

describe('recordAnswer: a known word frees its place (plan Step 2)', () => {
  // milestone plan :117-119 "the next new word in import order is appended … to the list it came
  // from (`newCards` …)"; the returned day is the stored one; the log keeps the Easy grade, due in
  // 8 days (design :11 "next in ~8 days", pinned by already-known.acceptance.test.ts:27-31).
  it('appends the next word in import order to today’s new words, stored and returned alike', async () => {
    await seed(CARDS, [dayOf(['dom', 'kot'])]);
    const day = saved(await know('dom'));
    const want = dayOf(['dom', 'kot', 'les'], { answered: { r: 'right', dom: 'alreadyKnown' } });
    expect(day).toEqual(want);
    const after = await stored();
    expect(after.days).toEqual([want]);
    expect(after.log).toEqual([
      { cardKey: 'dom', day: TODAY, at: NOW, outcome: 'alreadyKnown', due: NOW + 8 * DAY },
    ]);
  });

  // milestone plan :117-118 "before the tick is worked out": the replacement is open, so the day
  // isn't done
  it('knowing the last open word leaves the day unticked: its replacement is still to do', async () => {
    await seed(CARDS, [dayOf(['dom'])]);
    const day = saved(await know('dom'));
    expect([day.newCards, day.complete]).toEqual([['dom', 'kot'], undefined]);
    expect(await storedDay()).toEqual(day);
  });

  // D3 "at most 10 known words replaced a day". Answered one after another, each known word's
  // replacement is the next in import order: dom…zub (10 known) bring den…bok.
  const TEN = ['dom', 'kot', 'les', 'mir', 'god', 'den', 'sok', 'nos', 'rot', 'zub'];
  const AFTER_TEN = [
    ...['dom', 'kot', 'les', 'mir', 'god'],
    ...['den', 'sok', 'nos', 'rot', 'zub', 'syn', 'chas', 'lug', 'pol', 'bok'],
  ];
  const knowTen = async () => {
    await seed(CARDS, [dayOf(['dom', 'kot', 'les', 'mir', 'god'])]);
    for (const key of TEN) saved(await know(key));
    expect((await storedDay())?.newCards).toEqual(AFTER_TEN);
  };

  it('replaces the first 10 known words with the next 10 in import order, and not the 11th', async () => {
    await knowTen();
    const day = saved(await know('syn'));
    expect(day.newCards).toEqual(AFTER_TEN);
    expect(day.answered.syn).toBe('alreadyKnown');
    const after = await stored();
    expect(after.days).toEqual([day]);
    expect(after.log.map((entry) => `${entry.cardKey} ${entry.outcome}`)).toEqual(
      [...TEN, 'syn'].map((key) => `${key} alreadyKnown`),
    );
  });

  // D3: the 11th known word frees nothing, so as the last open card it finishes the day
  it('the 11th known word, as the last open card, ticks the day', async () => {
    await knowTen();
    for (const key of ['chas', 'lug', 'pol', 'bok']) {
      saved(await recordAnswer(TODAY, key, 'right', NOW));
    }
    const day = saved(await know('syn'));
    expect([day.newCards, day.complete]).toEqual([AFTER_TEN, true]);
    expect(await storedDay()).toEqual(day);
  });

  // plan Goal 2 "A freed place with no word left to fill it stays empty". Guard: passes at base.
  it('with no new word left, a known last word ticks the day and adds nothing', async () => {
    await seed([REVIEW, word('dom', OLD)], [dayOf(['dom'])]);
    const day = saved(await know('dom'));
    expect([day.newCards, day.complete]).toEqual([['dom'], true]);
  });

  // milestone plan :119 "to the list it came from (… or a Keep going round)"; D3 "Keep going's new
  // words are tested too". Extra rounds are never part of the queue (db.ts:55-57): the tick stays.
  // LT2b: the answer is saved, but no replacement is written to the old round.
  it('a known word in an old Keep going round is saved with no replacement', async () => {
    const done = dayOf(['dom'], {
      complete: true,
      extraRounds: [['kot', 'les'], ['mir']],
      answered: right(['r', 'dom', 'kot']),
    });
    await seed(CARDS, [done]);
    const day = saved(await know('les'));
    expect(day).toEqual({ ...done, answered: { ...done.answered, les: 'alreadyKnown' } });
    expect(await storedDay()).toEqual(day);
  });

  // Guards (pass at base). A back-to-front card isn't tested (D3 "new reverse cards skip it"), so
  // frees no place; a review never took a new word's place (places count new words, withNewCap,
  // rounds.ts:419); no new word joins while overdue cards wait (rounds.ts:403, kept).
  it.each([
    {
      name: 'a new back-to-front card',
      // kot met (so its back-to-front card is new today); les today's, mir a new word left.
      cards: [
        REVIEW,
        scheduled('kot', NOW + 9 * DAY, { deck: SP }),
        word('les', OLD + 2, { deck: SP }),
        word('mir', OLD + 3, { deck: SP }),
      ],
      record: dayOf(['les', 'rev:kot']),
      key: 'rev:kot',
    },
    {
      name: 'a review',
      cards: CARDS,
      record: dayOf(['dom', 'kot'], { answered: {} }),
      key: 'r',
    },
    {
      name: 'a new word while overdue cards wait',
      cards: [...CARDS, scheduled('h', OLD)],
      record: dayOf(['dom', 'kot']),
      key: 'dom',
    },
  ])('$name known adds no word', async ({ cards, record, key }) => {
    await seed(cards, [record]);
    const day = saved(await know(key, [], [SP]));
    expect(day).toEqual({ ...record, answered: { ...record.answered, [key]: 'alreadyKnown' } });
    expect(await storedDay()).toEqual(day);
  });

  // rounds.ts:396-409 (kept): the replacement is the next open word, so a paused deck's, an
  // archived word and the words already in today's lists are passed over.
  it.each([
    {
      name: "a paused deck's word",
      cards: [
        REVIEW,
        word('dom', 1, { deck: SP }),
        word('kot', 2, { deck: FR }),
        word('les', 3, { deck: SP }),
      ],
      record: dayOf(['dom']),
      want: { newCards: ['dom', 'les'] },
    },
    {
      name: 'an archived word',
      cards: [REVIEW, word('dom', 1), word('kot', 2, { archived: true }), word('les', 3)],
      record: dayOf(['dom']),
      want: { newCards: ['dom', 'les'] },
    },
    {
      name: "the words already in today's lists",
      cards: CARDS,
      record: dayOf(['dom', 'kot'], { extraRounds: [['les']] }),
      want: { newCards: ['dom', 'kot', 'mir'], extraRounds: [['les']] },
    },
  ])('passes over $name', async ({ cards, record, want }) => {
    await seed(cards, [record]);
    const day = saved(await know('dom', [FR]));
    expect(day).toEqual({
      ...record,
      ...want,
      answered: { ...record.answered, dom: 'alreadyKnown' },
    });
    expect(await storedDay()).toEqual(day);
  });

  // plan Goal 2 "Only on today's record: an answer saved to an earlier day (a screen left open past
  // midnight) is graded and replaces nothing" (as addExtraRound refuses a past day,
  // todayActions.ts:282). Guard: passes at base.
  it("a known answer saved to yesterday's record ticks it and adds nothing", async () => {
    const yesterday: DayRecord = { day: YESTERDAY, reviews: [], newCards: ['dom'], answered: {} };
    await seed(CARDS, [yesterday]);
    const day = saved(await know('dom', [], [], YESTERDAY));
    const want = { ...yesterday, answered: { dom: 'alreadyKnown' }, complete: true };
    expect(day).toEqual(want);
    expect((await stored()).days).toEqual([want]);
  });

  // milestone plan :117-118 "in the same transaction"; todayActions.ts:150 "all or nothing". The
  // harness of todayActions.test.ts:209-232. Guard: passes at base (no replacement to store there).
  it('stores nothing, the replacement included, when the log write fails', async () => {
    await seed(CARDS, [dayOf(['dom', 'kot'])]);
    const before = await stored();
    const db = await getDb();
    const open = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation(((...args: Parameters<typeof open>) => {
      const tx = unwrap(open(...args)); // idb wraps what this returns
      const objectStore = tx.objectStore.bind(tx);
      tx.objectStore = (name: string) => {
        const store = objectStore(name);
        if (name === 'reviewLog') {
          store.add = store.put = () => {
            throw new DOMException('forced', 'DataCloneError');
          };
        }
        return store;
      };
      return tx;
    }) as unknown as typeof db.transaction);
    const result = await know('dom');
    await new Promise((resolve) => setTimeout(resolve, 0)); // let stray rejections surface here
    expect(result).toMatchObject({ ok: false });
    expect(await stored()).toEqual(before);
  });

  // milestone plan :117-118 "in the same transaction": two answers saved at once each get their own
  // next word. Which answer is saved first isn't settled, so the pair is compared unordered.
  it('two known answers in flight get the next two words in import order, one each', async () => {
    await seed(CARDS, [dayOf(['dom', 'kot'])]);
    const results = await Promise.all([know('dom'), know('kot')]);
    expect(results.map((result) => result.ok)).toEqual([true, true]);
    const day = await storedDay();
    expect(day?.newCards.slice(0, 2)).toEqual(['dom', 'kot']);
    expect(day?.newCards.slice(2).sort()).toEqual(['les', 'mir']);
    expect(day?.answered).toEqual({ r: 'right', dom: 'alreadyKnown', kot: 'alreadyKnown' });
    expect((await stored()).log).toHaveLength(2);
  });

  // milestone plan :117 only "A known word frees its place". Guard: passes at base.
  it.each(['wrong', 'slow', 'typo', 'recognised', 'right'] as const)(
    'a %s answer adds no word',
    async (outcome) => {
      await seed(CARDS, [dayOf(['dom', 'kot'])]);
      const day = saved(await recordAnswer(TODAY, 'dom', outcome, NOW));
      expect(day.newCards).toEqual(['dom', 'kot']);
      expect((await storedDay())?.newCards).toEqual(['dom', 'kot']);
    },
  );
});

describe('freed places and New cards per day (plan Step 2, withNewCap)', () => {
  // design :49 "Words known in Test it first don't take a place": a day of 12 new words, 2 of them
  // known (so 10 places), raised to 12 takes 2 more.
  const TWELVE = ORDER.slice(0, 12);
  it('raising the cap to 12 after 2 known words adds 2 more words', () => {
    const day = dayOf(TWELVE, { answered: { r: 'right', ...known(['dom', 'kot']) } });
    expect(withNewCap(day, CARDS, 12).newCards).toEqual([
      ...['dom', 'kot', 'les', 'mir', 'god', 'den', 'sok', 'nos', 'rot', 'zub', 'syn', 'chas'],
      ...['lug', 'pol'],
    ]);
  });

  // The same through storage, 15.5a: the cap comes from the goal. 98 more reviews (one-day
  // intervals, multiple choice, 8 s) plus r come to about 800 s: room for 5 new words at 15 minutes,
  // 10 at 20. Built at 15 (dom…god); 2 known bring den, sok; raised to 20 (addNewToday), the 5
  // places taken leave room for 5 more: nos, rot, zub, syn, chas.
  it('addNewToday from 15 to 20 minutes after 2 known words stores 12 new words', async () => {
    const extra = Array.from({ length: 98 }, (_, i) =>
      word(`q${String(i).padStart(3, '0')}`, OLD - 1, {
        schedule: {
          ...{ due: DUE_TODAY, lastReview: DUE_TODAY - 86_400_000 },
          ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
        },
      }),
    );
    await seed([...CARDS, ...extra]);
    const loaded = await loadToday(NOW, { minutes: 15 });
    expect(loaded.status === 'ready' && loaded.day?.newCards).toEqual(ORDER.slice(0, 5));
    saved(await know('dom'));
    saved(await know('kot'));
    expect(await addNewToday({ minutes: 20 }, NOW)).toEqual({ ok: true });
    expect((await storedDay())?.newCards).toEqual([
      ...['dom', 'kot', 'les', 'mir', 'god', 'den', 'sok', 'nos', 'rot', 'zub', 'syn', 'chas'],
    ]);
  });

  // D3 "at most 10 known words replaced a day": after 15 known words, 10 places are freed and 5 known
  // words keep theirs. Today's 20 words: the first 15 known (the first 10 brought the last 10).
  const FIFTEEN_KNOWN = dayOf(ORDER.slice(0, 20), {
    answered: { r: 'right', ...known(ORDER.slice(0, 15)) },
  });

  // 15.5a: a goal's cap is at most 10, and the 5 known words past the 10th keep their places, so
  // the day is full: a 20-minute goal adds none (were all 15 freed, 5 more would come).
  it('after 15 known words, a raise to 20 minutes adds no word', async () => {
    await seed(CARDS, [FIFTEEN_KNOWN]);
    expect(await addNewToday({ minutes: 20 }, NOW)).toEqual({ ok: true });
    expect((await storedDay())?.newCards).toEqual(ORDER.slice(0, 20));
  });

  // D3 as above: unpausing a deck (pauseChanged, plan Goal 3) adds no word for the 5 known words
  // past the 10th. Guard: passes at base (there every word takes a place).
  it('after 15 known words, unpausing a deck under a 15-minute goal adds no word', async () => {
    const french = ['chat', 'pain'].map((key, i) => word(key, OLD + 100 + i, { deck: FR }));
    await seed([...CARDS, ...french], [FIFTEEN_KNOWN]);
    const result = await pauseChanged(NOW, [FR], [], { minutes: 15 });
    expect(result.ok && result.day?.newCards).toEqual(ORDER.slice(0, 20));
    expect((await storedDay())?.newCards).toEqual(ORDER.slice(0, 20));
  });

  // plan Goal 2 "A freed place with no word left to fill it stays empty", and Goal 3: it doesn't
  // count against New cards per day, so unpausing a deck (pauseChanged) fills it. Spanish's 6
  // words are today's (French paused); 2 known free 2 places no word can fill (6 words, 4 places);
  // unpausing French under a 15-minute goal (cap 10) then adds 6 French words in import order.
  it('places freed with no word left stay empty, and unpausing a deck fills them', async () => {
    const spanish = ['dom', 'kot', 'les', 'mir', 'god', 'den'].map((key, i) =>
      word(key, OLD + i, { deck: SP }),
    );
    const french = ['chat', 'chien', 'pain', 'vin', 'lait', 'sel', 'riz', 'eau'].map((key, i) =>
      word(key, OLD + 100 + i, { deck: FR }),
    );
    await seed([...spanish, ...french]);
    const loaded = await loadToday(NOW, { minutes: 15 }, [FR]);
    expect(loaded.status === 'ready' && loaded.day?.newCards).toEqual(ORDER.slice(0, 6));
    saved(await know('dom', [FR]));
    const day = saved(await know('kot', [FR]));
    expect(day.newCards).toEqual(['dom', 'kot', 'les', 'mir', 'god', 'den']);
    const result = await pauseChanged(NOW, [FR], [], { minutes: 15 });
    const want = [
      ...['dom', 'kot', 'les', 'mir', 'god', 'den'],
      ...['chat', 'chien', 'pain', 'vin', 'lait', 'sel'],
    ];
    expect(result.ok && result.day?.newCards).toEqual(want);
    expect((await storedDay())?.newCards).toEqual(want);
  });
});

describe('backup (plan Step 2, 13.2 note)', () => {
  // 13.2 note (plan.md "Notes carried"): "add a v7 `parseBackup` test of this part's saved log
  // entry"; the day record with its replacement is a plain key list (format.ts:185), so v7 holds it.
  // A backup checks each key against its card (cardKey), so these words carry real keys.
  const ru = (front: string, i: number) => ({ ...word(`front:${front}`, OLD + i), front });
  const RU = ['дом', 'кот', 'лес'].map(ru);
  const record: DayRecord = {
    day: TODAY,
    reviews: [],
    newCards: ['front:дом', 'front:кот'],
    answered: {},
  };

  it('a backup with a known answer and its replacement reads back as v7 and parses', async () => {
    await seed(RU, [record]);
    saved(await know('front:дом'));
    const backup = await readBackup(NOW);
    expect(backup.version).toBe(8);
    expect(backup.days).toEqual([
      {
        ...record,
        newCards: ['front:дом', 'front:кот', 'front:лес'],
        answered: { 'front:дом': 'alreadyKnown' },
      },
    ]);
    expect(backup.reviewLog).toMatchObject([{ cardKey: 'front:дом', outcome: 'alreadyKnown' }]);
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });
});
