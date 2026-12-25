import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { OwnPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import { AHEAD_SIZE, aheadRound, aheadRoundAt, type TodayRound } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer, type TodayState } from './todayActions';
import { screenFor } from './TodayScreen';

// Acceptance, M16 16.4 "Review ahead tile and round", plan v2 Step 1 (rounds.ts, Round.tsx,
// TodayScreen.tsx). Sources:
// - design ripple-m13-16-design.md:74 "**Review ahead** (tomorrow's cards now; counts, so tomorrow
//   is lighter)"; the level table :12-15 (2 Recognise "Multiple choice; Pick the word that fits …
//   only when the example holds the word …; Swipe true or false", 3 Build "Spell the word … over 20
//   letters plays Multiple choice", 4 Recall "Typing with a hint; Fill the gap; Sentence builder
//   (… only examples of 8 words or fewer)", 5 Master "Typing"); :64 "Stuck words come first in
//   their level's round".
// - milestone plan ripple-m13-16-plan.md:165-167 "Up to 10 such cards, soonest first, picked on the
//   tap (in memory), played by level; they count, so tomorrow is lighter; the day stays ticked. Both
//   directions."
// - plan v2 (plan.md) Step 1 :13-33: AHEAD_SIZE = 10; aheadRound(day, cards, keys, pace) "each dealt
//   the review game of its level now … staged as a day round stages reviews … (PLAYED_STAGES order,
//   stuck words first) … liveRound (progress from day.answered, estimate at the user's pace …). No
//   Swipe"; aheadRoundAt(state, keys) "from the open cards … title 'Review ahead' … undefined before
//   load, with no day, or with no live card"; screenFor "{ name: 'ahead', running }"; Round "save?:
//   typeof recordAnswer (default recordAnswer; practice still saves nothing)". Its tests list :103-105
//   "estimate at own pace by level game" says which game's pace times a card: its level's.
// Levels come from a card's last interval (stage.ts levelOf): under 3 days Recognise (2), 3–6 Build
// (3), 7–20 Recall (4), 21+ Master (5). Guessed seconds (schedule/pace.ts SECONDS): multiple choice
// and Pick the word 8, Spell the word 12, Typing with a hint 12, Sentence builder 15, Fill the gap
// 15, Typing 15.
// The Round harness (a preact/hooks stand-in, effects off) is pick-word-round.acceptance's.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useMemo: (fn: () => unknown) => slot(fn).v,
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, recordAnswer: vi.fn(), undoAnswer: vi.fn() };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

// --- fixtures ----------------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const TODAY = '2026-03-10';
const NOW = Date.UTC(2026, 2, 10, 12); // 10 Mar 12:00 UTC
const TOMORROW_9 = Date.UTC(2026, 2, 11, 9); // due tomorrow 09:00 UTC: ahead of TODAY
/** Each level's last interval in days, inside its band (levelOf). */
const GAP = { 2: 2, 3: 4, 4: 10, 5: 30 } as const;
type Lvl = keyof typeof GAP;
const schedule = (level: Lvl, lapses = 0): Schedule => ({
  ...{ due: TOMORROW_9, lastReview: TOMORROW_9 - GAP[level] * DAY_MS, stability: GAP[level] },
  ...{ difficulty: 5, reps: 4, lapses },
});
/** A Russian word at `level`; every front is one lower-case word, so each is the others' like. */
const ru = (front: string, back: string, level: Lvl, extra: Partial<StoredCard> = {}) =>
  ({
    ...{ key: `id:ru-${front}`, id: `ru-${front}`, front, back, deck: 'Russian' },
    ...{ tags: [], archived: false, createdAt: 1, schedule: schedule(level) },
    ...extra,
  }) as StoredCard;
// Level 2: its example holds it, in a deck of 4+ like-shaped words → Pick the word (design :12).
const SOBAKA = ru('собака', 'dog', 2, { example: 'Моя собака большая.' });
const KOT = ru('кот', 'cat', 2); // level 2, no example → Multiple choice
const RYBA = ru('рыба', 'fish', 2, { schedule: schedule(2, 4) }); // level 2, stuck (4 misses)
const KNIGA = ru('книга', 'book', 3); // level 3, five distinct letters → Spell the word
const YA = ru('я', 'I', 3); // level 3, one letter: no puzzle → Multiple choice (plan :103-104)
// Level 4, its example holds it but has 9 words (Sentence builder takes 8 or fewer) → Fill the gap.
const DOM = ru('дом', 'house', 4, { example: 'Мой дом очень большой и стоит у самой реки.' });
// Level 4, its example (3 words) doesn't hold it → Sentence builder.
const OKNO = ru('окно', 'window', 4, { example: 'Я вижу кошку.' });
const STOL = ru('стол', 'table', 4); // level 4, no example → Typing with a hint
const SLOVO = ru('слово', 'word', 5); // level 5 → Typing
/** A Spanish word met long ago (forward due next month), asked back to front at `level`. */
const es = (front: string, back: string, level: Lvl, example: string) =>
  ({
    ...{ key: `id:es-${front}`, id: `es-${front}`, front, back, deck: 'Spanish', example },
    ...{ tags: [], archived: false, createdAt: 1 },
    schedule: { ...schedule(5), due: Date.UTC(2026, 3, 20, 9) },
    reverse: { schedule: schedule(level) },
  }) as StoredCard;
// Each example holds its word and suits Sentence builder, so only the direction rules them out.
const LUNA = es('luna', 'moon', 2, 'La luna brilla.');
const SOL = es('sol', 'sun', 3, 'El sol sale.');
const MAR = es('mar', 'sea', 4, 'El mar es azul.');
const CIELO = es('cielo', 'sky', 5, 'El cielo es azul.');
const [REV_LUNA, REV_SOL, REV_MAR, REV_CIELO] = [LUNA, SOL, MAR, CIELO].map(reverseOf);
const RUSSIAN = [SOBAKA, KOT, RYBA, KNIGA, YA, DOM, OKNO, STOL, SLOVO];
const STORED = [...RUSSIAN, LUNA, SOL, MAR, CIELO];
/** The open cards with Spanish listed back to front, as openCards gives them. */
const OPEN = [...STORED, REV_LUNA, REV_SOL, REV_MAR, REV_CIELO];

// Today: its one review t0 answered (finished). Review ahead's cards are outside its lists.
const T0 = ru('то', 'that', 2, { key: 't0', schedule: { ...schedule(2), due: NOW + 9 * DAY_MS } });
const DONE: DayRecord = {
  ...{ day: TODAY, reviews: ['t0'], newCards: [], answered: { t0: 'right' } },
  ...{ games: { t0: 'choice' }, complete: true },
};
const dayWith = (answered: DayRecord['answered']): DayRecord => ({
  ...DONE,
  answered: { ...DONE.answered, ...answered },
});
type Ready = Extract<TodayState, { status: 'ready' }>;
const ready = (extra: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', day: DONE, cards: [T0, ...STORED], streak: 2 },
  ...{ reverseDecks: ['Spanish'] },
  ...extra,
});

const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);
/** A round's stages as [game, keys in play order]. */
const stagesOf = (round: Pick<TodayRound, 'stages'>) =>
  round.stages.map((stage) => [stage.game, keysOf(stage.cards)]);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.stubGlobal('localStorage', undefined); // default settings
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('AHEAD_SIZE (plan Step 1)', () => {
  // milestone plan :165 "Up to 10 such cards"; plan :13 "AHEAD_SIZE = 10"
  it('is 10', () => {
    expect(AHEAD_SIZE).toBe(10);
  });
});

describe("aheadRound deals each card its level's game (plan Step 1)", () => {
  // milestone plan :166 "played by level"; plan :15-19 "each dealt the review game of its level
  // now … then staged as a day round stages reviews"; design :12-15 (each level's games).
  it.each<[string, StoredCard, string]>([
    ['level 2, its example holds it: Pick the word (design :12)', SOBAKA, 'pick'],
    ['level 2, no example: multiple choice (design :12)', KOT, 'choice'],
    ['level 3: Spell the word (design :13)', KNIGA, 'unscramble'],
    ['level 3, a word that makes no puzzle: multiple choice (plan :103-104)', YA, 'choice'],
    ['level 4, no example: Typing with a hint (design :14)', STOL, 'hint'],
    ['level 4, its example holds it (9 words): Fill the gap (design :14)', DOM, 'gap'],
    [
      "level 4, an example of 3 words that doesn't hold it: Sentence builder (design :14)",
      OKNO,
      'sentence',
    ],
    ['level 5: Typing (design :15)', SLOVO, 'typing'],
  ])('%s', (_, card, game) => {
    expect(stagesOf(aheadRound(DONE, OPEN, [card.key], {}))).toEqual([[game, [card.key]]]);
  });

  // milestone plan :167 "Both directions"; plan :23 "reverses of back-to-front decks included".
  // A back-to-front card plays neither Pick the word, Spell the word nor a sentence game (rounds.ts
  // playedGame), whatever its example: level 2 and 3 multiple choice, 4 the hint game, 5 Typing.
  it.each<[string, StoredCard, string]>([
    ['level 2: multiple choice, not Pick the word', REV_LUNA, 'choice'],
    ['level 3: multiple choice, not Spell the word', REV_SOL, 'choice'],
    ['level 4: Typing with a hint, not a sentence game', REV_MAR, 'hint'],
    ['level 5: Typing', REV_CIELO, 'typing'],
  ])('a back-to-front card at %s', (_, card, game) => {
    expect(stagesOf(aheadRound(DONE, OPEN, [card.key], {}))).toEqual([[game, [card.key]]]);
  });

  // plan :18 "PLAYED_STAGES order" (multiple choice, Pick the word, Swipe, Spell the word, Sentence
  // builder, the hint, Fill the gap, Typing: rounds.ts), empty stages dropped; within a stage the
  // cards keep the order of `keys` (the tile's, soonest first). The keys here are in no stage order.
  it('stages the cards in play order, each stage keeping the order of the keys', () => {
    const keys = keysOf([SLOVO, OKNO, DOM, STOL, KNIGA, YA, KOT, SOBAKA]);
    keys.push(...keysOf([REV_LUNA, REV_SOL, REV_MAR, REV_CIELO]));
    const round = aheadRound(DONE, OPEN, keys, {});
    expect(stagesOf(round)).toEqual([
      ['choice', keysOf([YA, KOT, REV_LUNA, REV_SOL])],
      ['pick', [SOBAKA.key]],
      ['unscramble', [KNIGA.key]],
      ['sentence', [OKNO.key]],
      ['hint', keysOf([STOL, REV_MAR])],
      ['gap', [DOM.key]],
      ['typing', keysOf([SLOVO, REV_CIELO])],
    ]);
    // TodayRound.cards: the live cards in play order (rounds.ts "their live cards (in that order)")
    expect(keysOf(round.cards)).toEqual(
      keysOf([
        YA,
        KOT,
        REV_LUNA,
        REV_SOL,
        SOBAKA,
        KNIGA,
        OKNO,
        STOL,
        REV_MAR,
        DOM,
        SLOVO,
        REV_CIELO,
      ]),
    );
  });

  // plan :19-20 "No Swipe (Swipe is drawn over a day's Recognise level)": eight Recognise words with
  // no example, each with false meanings among the others, all play multiple choice.
  it('never deals Swipe true or false', () => {
    const words = ['кот', 'пёс', 'лес', 'сад', 'мост', 'брат', 'зуб', 'нос'].map((front, i) =>
      ru(front, `meaning ${i}`, 2),
    );
    const round = aheadRound(DONE, words, keysOf(words), {});
    expect(stagesOf(round)).toEqual([['choice', keysOf(words)]]);
  });

  // design :64 "Stuck words come first in their level's round"; plan :18 "stuck words first": a
  // stable split, so the rest keep their order.
  it('puts stuck words first in their stage', () => {
    const round = aheadRound(DONE, OPEN, keysOf([KOT, YA, RYBA]), {});
    expect(stagesOf(round)).toEqual([['choice', keysOf([RYBA, KOT, YA])]]);
  });

  // plan :15 "the live cards of `keys` (liveCards)": a key archived since, or no longer stored (an
  // edit or import in another tab), is left out.
  it('leaves out archived cards and keys with no card', () => {
    const archived = { ...KOT, archived: true };
    const cards = [archived, ...OPEN.filter((card) => card !== KOT)];
    const round = aheadRound(DONE, cards, [KOT.key, 'id:gone', SLOVO.key], {});
    expect(stagesOf(round)).toEqual([['typing', [SLOVO.key]]]);
    expect(round.total).toBe(1);
  });

  // plan :21 "Nothing is stored: the games live in memory": the day given is left as it was.
  it('changes nothing in the day it is given', () => {
    const day = structuredClone(DONE);
    aheadRound(day, OPEN, keysOf([KNIGA, STOL, SLOVO]), {});
    expect(day).toStrictEqual(DONE);
  });
});

describe("aheadRound's progress and estimate (plan Step 1)", () => {
  const ALL = keysOf([SOBAKA, KOT, KNIGA, YA, DOM, OKNO, STOL, SLOVO, REV_LUNA, REV_SOL]);
  // 2 multiple choice (кот, я) + 2 back-to-front multiple choice + Pick the word, at 8 s; Spell the
  // word 12; Sentence builder 15; the hint 12; Fill the gap 15; Typing 15:
  // 5 × 8 + 12 + 15 + 12 + 15 + 15 = 109 s.
  const GUESSED = 109;

  // plan :18-19 "liveRound (progress from `day.answered`, …)"; tests list :105 "answered keys count
  // as done". Recognised counts right first time, wrong doesn't (rounds.ts TodayRound.right).
  it('counts answered keys as done, and leaves them out of the estimate', () => {
    const round = aheadRound(dayWith({ [KOT.key]: 'recognised', [SLOVO.key]: 'wrong' }), OPEN, ALL);
    expect([round.done, round.total, round.right, round.complete]).toEqual([2, 10, 1, false]);
    expect(round.estimate).toBe(GUESSED - 8 - 15);
  });

  it('is complete, with nothing left to time, once every key is answered', () => {
    const answered = Object.fromEntries(ALL.map((key) => [key, 'right' as const]));
    const round = aheadRound(dayWith(answered), OPEN, ALL);
    expect([round.done, round.total, round.complete, round.estimate]).toEqual([10, 10, true, 0]);
  });

  // plan :19 "estimate at the user's pace for each card's game"; tests list :105 "estimate at own
  // pace by level game": a card is timed at its level's game's own pace (choice 2, unscramble 3,
  // hint 4, typing 5), else its stage's guess. So я and the level-3 back-to-front card, which play
  // multiple choice, take Spell the word's pace; Sentence builder and Fill the gap take the hint's.
  it.each<[string, number, OwnPace]>([
    ['no pace measured: the guesses', GUESSED, {}],
    // choice 5 × 3 (кот, собака, luna) + unscramble 9 × 3 (книга, я, sol) + hint 10 × 3 (дом, окно,
    // стол) + typing 20 × 1 (слово) = 15 + 27 + 30 + 20 = 92
    ['every game measured', 92, { choice: 5, unscramble: 9, hint: 10, typing: 20 }],
    // Typing alone: слово at 20 instead of 15, the rest guessed
    ['Typing only', GUESSED + 5, { typing: 20 }],
    // Spell the word alone: книга 12 → 9, я 8 → 9, sol 8 → 9
    ['Spell the word only', GUESSED - 3 + 1 + 1, { unscramble: 9 }],
  ])('%s: %i s', (_, seconds, pace) => {
    expect(aheadRound(DONE, OPEN, ALL, pace).estimate).toBe(seconds);
  });
});

describe('aheadRoundAt (plan Step 1)', () => {
  // plan :22-25 "the round over `keys` from the open cards … title 'Review ahead'"; Round's line and
  // result read it (A3: "Review ahead · N left", "Review ahead done").
  it('runs the round over the keys, titled "Review ahead", on the loaded day', () => {
    const running = aheadRoundAt(ready(), keysOf([KOT, STOL]));
    expect(running?.title).toBe('Review ahead');
    expect(running?.day).toBe(DONE);
    expect(running && stagesOf(running.round)).toEqual([
      ['choice', [KOT.key]],
      ['hint', [STOL.key]],
    ]);
  });

  // plan :23-24 "openCards(state): reverses of back-to-front decks included, the same cards the
  // tile counted (r1 F2)"; paused decks are left out of the open day (rounds.ts openCards).
  it("takes back-to-front cards from the open cards, and leaves out a paused deck's", () => {
    const keys = [REV_MAR.key, KOT.key];
    expect(stagesOf(aheadRoundAt(ready(), keys)!.round)).toEqual([
      ['choice', [KOT.key]],
      ['hint', [REV_MAR.key]],
    ]);
    const paused = aheadRoundAt(ready({ paused: ['Russian'] }), keys);
    expect(stagesOf(paused!.round)).toEqual([['hint', [REV_MAR.key]]]);
  });

  // plan :24 "pools as poolsOf": the options come from every stored word's back, not the round's
  // alone ("so a short round still has distractors", rounds.ts roundAt).
  it('deals options from every stored word, not just the round', () => {
    const running = aheadRoundAt(ready(), [KOT.key]);
    expect(running?.pool).toEqual(expect.arrayContaining(['cat', 'dog', 'word', 'moon', 'that']));
  });

  // plan :19 "estimate at the user's pace" reads the loaded state's pace (state.pace).
  it("times the round at the state's own pace", () => {
    const running = aheadRoundAt(ready({ pace: { choice: 5, hint: 10 } }), keysOf([KOT, STOL]));
    expect(running?.round.estimate).toBe(15);
  });

  // plan :24-25 "undefined before load, with no day, or with no live card (`round.cards.length >
  // 0`, as extraRoundAt; r1 F4)". (Every key answered isn't one of them: see index.md Unsettled.)
  it.each<[string, TodayState | undefined, string[]]>([
    ['before load', undefined, [KOT.key]],
    ['on an error', { status: 'error', message: 'disk gone' }, [KOT.key]],
    ['with no day', ready({ day: undefined }), [KOT.key]],
    ['with no keys', ready(), []],
    ['when no key has a card (re-keyed since)', ready(), ['id:gone']],
    ['when every card is archived', ready({ cards: [T0, { ...KOT, archived: true }] }), [KOT.key]],
    ["when every card is a paused deck's", ready({ paused: ['Russian'] }), [KOT.key]],
    [
      'for a back-to-front card of a deck no longer listed',
      ready({ reverseDecks: [] }),
      [REV_MAR.key],
    ],
  ])('is undefined %s', (_, state, keys) => {
    expect(aheadRoundAt(state, keys)).toBeUndefined();
  });
});

describe("screenFor's Review ahead screen (plan Step 1)", () => {
  type Mode = Parameters<typeof screenFor>[0];
  const ahead = (keys: string[]) => ({ screen: 'ahead', keys }) as unknown as Mode;

  // plan :26-28 "Mode gains { screen: 'ahead'; keys: string[] }; screenFor returns { name: 'ahead',
  // running }, so the round shows in the existing `running` branch"
  it("opens the 'ahead' screen running the round over the mode's keys", () => {
    const shown = screenFor(ahead(keysOf([STOL, KOT])), ready());
    expect(shown.name).toBe('ahead');
    const running = 'running' in shown ? shown.running : undefined;
    expect(running?.title).toBe('Review ahead');
    expect(running && keysOf(running.round.cards)).toEqual(keysOf([KOT, STOL]));
  });

  // plan :25 (no live card → undefined) and screenFor's doc: a round that no longer exists shows
  // the checklist
  it('falls back to Today when none of its cards is left', () => {
    expect(screenFor(ahead(['id:gone']), ready())).toEqual({ name: 'today', celebrate: false });
  });
});

// --- Round's save --------------------------------------------------------------------------------
const POOL = [...RUSSIAN, LUNA].map((card) => card.back);
const mount = (props: Record<string, unknown>) => {
  const all = { day: DONE, pool: POOL, onExit: () => {}, ...props };
  hooks.slots = [];
  return () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof all) => ComponentChildren)(all);
    } finally {
      hooks.owned = false;
    }
  };
};
type Render = ReturnType<typeof mount>;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** Taps `label` a moment after it shows (Start and Next wait out a double tap). */
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
};
const asked = (render: Render) =>
  text(elements(render()).find((el) => el.props['data-focus'] === 'question')?.props.children);
/** Picks the option `right` (or another) for the multiple-choice card on screen, then Next. */
const pick = async (render: Render, card: StoredCard, right: boolean) => {
  expect(asked(render)).toBe(card.front);
  const options = buttons(render()).filter((b) => classes(b).includes('choice__option'));
  const option = options.find((b) => (text(b.props.children).trim() === card.back) === right);
  expect(option, `an option for ${card.front}`).toBeDefined();
  option!.props.onClick?.();
  await tap(render, 'Next');
};
/** Types `typed` for the typing card on screen, then Next. */
const type = async (render: Render, typed: string) => {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
  await tap(render, 'Next');
};
const okSave = () =>
  vi.fn(async (dayKey: string, key: string) => ({
    ...{ ok: true as const, day: dayWith({}) },
    undo: { dayKey, key, logKey: 1, before: {}, lastReview: NOW, reps: 5 },
  }));
/** [dayKey, key, outcome] of each call. */
const calls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map((c) => c.slice(0, 3));

describe('Round saves through its `save` (plan Step 1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.mocked(recordAnswer).mockReset().mockImplementation(okSave());
  });
  afterEach(() => vi.useRealTimers());

  // plan :30-32 "Round gains save?: typeof recordAnswer … Every Round save goes through that one
  // `save`": a multiple-choice pick (right = recognised, choice.ts choiceOutcome) and a typed
  // answer (right) both go to it, never to recordAnswer.
  it('sends a multiple-choice and a typed answer to `save`, not recordAnswer', async () => {
    const save = okSave();
    const stages: Stage[] = [
      { game: 'choice', cards: [KOT] },
      { game: 'typing', cards: [SLOVO] },
    ];
    const render = mount({ stages, save, title: 'Review ahead' });
    await pick(render, KOT, true);
    await tap(render, 'Start');
    await type(render, 'word');
    expect(calls(save)).toEqual([
      [TODAY, KOT.key, 'recognised'],
      [TODAY, SLOVO.key, 'right'],
    ]);
    expect(recordAnswer).not.toHaveBeenCalled();
  });

  // plan Unsettled 2, tested as recommended ("A miss in the ahead round is asked again at the end
  // as in any round (Round's re-ask), saved once"): кот missed, then я, then кот again.
  it('asks a miss again at the end of its stage and saves only its first answer', async () => {
    const save = okSave();
    const render = mount({ stages: [{ game: 'choice', cards: [KOT, YA] }], save });
    await pick(render, KOT, false);
    await pick(render, YA, true);
    await pick(render, KOT, true);
    expect(calls(save)).toEqual([
      [TODAY, KOT.key, 'wrong'],
      [TODAY, YA.key, 'recognised'],
    ]);
  });

  // Control (passes on base). plan :30 "default recordAnswer": a day round passes no `save`.
  it('saves through recordAnswer when given no `save`', async () => {
    const render = mount({ stages: [{ game: 'choice', cards: [KOT] }] });
    await pick(render, KOT, true);
    expect(calls(vi.mocked(recordAnswer))).toEqual([[TODAY, KOT.key, 'recognised']]);
  });

  // Control (passes on base). plan :30 "practice still saves nothing", even handed a `save`.
  it('practice saves nothing, even given a `save`', async () => {
    const save = okSave();
    const render = mount({ live: [KOT], game: 'choice', practice: true, save });
    await pick(render, KOT, true);
    expect(save).not.toHaveBeenCalled();
    expect(recordAnswer).not.toHaveBeenCalled();
  });
});
