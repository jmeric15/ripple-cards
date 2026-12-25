import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { DayRecord, StoredCard } from '../storage/db';
import { frontGroups } from './choice';
import { Round } from './Round';
import * as rounds from './rounds';
import { playedGame, levelRounds, type Game } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';
import { suitsSentence } from './unscramble';

// Acceptance, 13.5 plan step 2 ("Recall plays Sentence builder"). Milestone plan 13.5: "Dealt from
// stored `hint`; examples of 2–8 words (MAX_WORDS 12 → 8). Both Fill the gap and Sentence builder
// fit → seeded between them; one fits → it; neither → the hint. Build plays only Spell the word (or
// Multiple choice). Reverse cards: no sentence games." Mapping rule: "A choice between games a card
// suits is seeded by day and card key (fixed all day), never by `reps`". D2 "Recall: Fill the gap
// and Sentence builder seeded when both fit; the hint only when neither does". Design table "4
// Recall | Typing with a hint; Fill the gap; Sentence builder (moved here from Build; only examples
// of 8 words or fewer) | Good". Harness copied from spell-word / sentence-round (Round under a
// preact/hooks stand-in, recordAnswer the save seam) and sentence-stage (levelRounds).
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
  return { ...real, recordAnswer: vi.fn(async () => ({ ok: true })) };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

/** A forward card: `front` is the word in the language studied, `back` its meaning. */
const word = (front: string, back: string, example?: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back, ...(example ? { example } : {}) },
  ...{ tags: [], archived: false, createdAt: 1 },
});
// Plan step 2 "Fixtures suit one game by construction": sentence-only = an example without the
// word (no gap); gap-only = an example of 9+ words that holds the word.
const SENTENCE_ONLY = 'Veo un gato grande.'; // 4 words, no "perro"
const GAP_ONLY = 'El perro de mi vecino come mucho cada día.'; // 9 words, holds "perro"
const EIGHT_WORDS = 'Veo un gato muy grande en la casa.'; // no "perro"
const NINE_WORDS = 'Veo un gato muy grande en la casa hoy.'; // no "perro"
const OTHERS = [word('gato', 'cat'), word('casa', 'house'), word('mesa', 'table')];
const DECK = [word('perro', 'dog'), ...OTHERS, word('libro', 'book')];
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const TODAY = '2026-12-24';
const dayOf = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: TODAY, reviews: [], newCards: [], answered: {} },
  ...fields,
});
/** Today's day with `cards` due, each stored as `stored`. */
const dueAs = (stored: string, cards: StoredCard[], day = TODAY) =>
  dayOf({
    day,
    reviews: cards.map((card) => card.key),
    games: Object.fromEntries(cards.map((card) => [card.key, stored])),
  } as Partial<DayRecord>);
/** The stage levelRounds puts `card` in. */
const stageOf = (day: DayRecord, card: StoredCard, deck: StoredCard[]) =>
  levelRounds(day, deck)
    .flatMap((round) => round.stages)
    .find((stage) => stage.cards.some((c) => c.key === card.key))?.game;

const mount = (
  games: { stages: Stage[] } | { live: StoredCard[]; game: string },
  day: DayRecord,
) => {
  const pool = DECK.map((card) => card.back);
  const props = { ...games, day, pool, fronts: frontGroups(DECK), onExit: () => {} };
  hooks.slots = [];
  return () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof props) => ComponentChildren)(props);
    } finally {
      hooks.owned = false;
    }
  };
};
type Render = ReturnType<typeof mount>;
/** Today's round over `cards` (each stored as `stored`), mounted. */
const todayRound = (stored: string, cards: StoredCard[], day = TODAY) => {
  const record = dueAs(stored, cards, day);
  const [round] = levelRounds(record, [...cards, ...OTHERS]);
  return mount({ stages: round.stages }, record);
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
/** Taps the unplaced tray tile labelled `prefix` + each of `pieces`, in order. */
const build = (render: Render, prefix: 'Word' | 'Letter', pieces: string[]) => {
  for (const piece of pieces) {
    const tile = elements(render()).find(
      (el) => el.props['aria-label'] === `${prefix} ${piece}` && !el.props.disabled,
    );
    expect(tile, `a tile "${prefix} ${piece}"`).toBeDefined();
    (tile!.props.onClick as () => void)();
  }
  return render();
};
/** Types `typed` into the round's answer box and submits it. */
const type = (render: Render, typed: string) => {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
  return render();
};
/** Which question the round shows: Sentence builder's word tiles, Fill the gap, or neither. */
const questionShown = (tree: ComponentChildren) => {
  const els = elements(tree);
  if (els.some((el) => classes(el).includes('unscramble--words'))) return 'sentence';
  if (els.some((el) => classes(el).includes('gap-sentence'))) return 'gap';
  return 'other';
};
const tileLabels = (tree: ComponentChildren) =>
  elements(tree)
    .filter((el) => classes(el).includes('unscramble__tile'))
    .map((el) => String(el.props['aria-label']))
    .sort();
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('Build plays only Spell the word or Multiple choice (plan step 2)', () => {
  const perro = word('perro', 'dog', SENTENCE_ONLY);

  // milestone plan 13.5 "Build plays only Spell the word"; plan step 2 test list "a Build card
  // with a suiting example plays Spell the word"
  it('a Build card whose example suits Sentence builder plays Spell the word', () => {
    expect(playedGame('unscramble', perro, TODAY, {})).toBe('unscramble');
  });

  // milestone plan 13.5 "(or Multiple choice)": a word making no puzzle still plays choice
  it('a Build card whose word makes no puzzle plays Multiple choice, even with a suiting example', () => {
    expect(playedGame('unscramble', word('aa', 'dog', SENTENCE_ONLY), TODAY, {})).toBe('choice');
  });

  // plan step 2 "`unscramble` → Spell the word or choice"; dealt as Today deals it
  it("Today's round puts it in the Spell the word stage and deals the word's letters", () => {
    expect(stageOf(dueAs('unscramble', [perro]), perro, [perro, ...OTHERS])).toBe('unscramble');
    const tree = todayRound('unscramble', [perro])();
    expect(tileLabels(tree)).toEqual([
      ...['Letter e', 'Letter o', 'Letter p', 'Letter r', 'Letter r'],
    ]);
  });
});

describe('the game a forward Recall card plays (plan step 2)', () => {
  // milestone plan 13.5 "one fits → it"; plan step 2 "a Recall card whose example suits only
  // Sentence builder plays it"
  it('an example that suits only Sentence builder plays Sentence builder', () => {
    const card = word('perro', 'dog', SENTENCE_ONLY);
    expect(playedGame('hint', card, TODAY, {})).toBe('sentence');
    expect(stageOf(dueAs('hint', [card]), card, [card, ...OTHERS])).toBe('sentence');
  });

  // Guard (passes on base). milestone plan 13.5 "one fits → it"; plan step 2 "only Fill the gap →
  // gap"
  it('an example that suits only Fill the gap (9 words holding the word) plays Fill the gap', () => {
    const card = word('perro', 'dog', GAP_ONLY);
    expect(playedGame('hint', card, TODAY, {})).toBe('gap');
    expect(stageOf(dueAs('hint', [card]), card, [card, ...OTHERS])).toBe('gap');
  });

  // Guard (passes on base). milestone plan 13.5 "neither → the hint"; D2 "the hint only when
  // neither does"
  it.each([
    ['no example', undefined],
    ['a one-word example without the word', '¡Hola!'],
  ])('%s plays typing with a hint', (_, example) => {
    expect(playedGame('hint', word('perro', 'dog', example), TODAY, {})).toBe('hint');
  });

  // milestone plan 13.5 "examples of 2–8 words (MAX_WORDS 12 → 8)"; design "only examples of 8
  // words or fewer"; plan step 2 "a 9-word example doesn't suit, an 8-word one does". Neither
  // example holds "perro", so neither suits Fill the gap.
  it('an 8-word example suits Sentence builder; a 9-word one does not and plays the hint', () => {
    expect([suitsSentence(EIGHT_WORDS), suitsSentence(NINE_WORDS)]).toEqual([true, false]);
    expect(playedGame('hint', word('perro', 'dog', EIGHT_WORDS), TODAY, {})).toBe('sentence');
    expect(playedGame('hint', word('perro', 'dog', NINE_WORDS), TODAY, {})).toBe('hint');
  });
});

describe('a back-to-front Recall card (plan step 2)', () => {
  // milestone plan 13.5 "Reverse cards: no sentence games"; plan step 2 "a reverse card plays
  // `hint`" for every Recall game ('hint' | 'gap' | 'sentence'), as Round asks by its stage's game
  it.each([
    ['suits only Sentence builder', SENTENCE_ONLY],
    ['suits only Fill the gap', GAP_ONLY],
    ['suits both', 'El perro come mucho.'],
  ])('whose example %s plays typing with a hint at every Recall stage', (_, example) => {
    const reversed = reverseOf(word('perro', 'dog', example));
    const games: Game[] = ['hint', 'gap', 'sentence'];
    expect(games.map((game) => playedGame(game, reversed, TODAY, {}))).toEqual([
      'hint',
      'hint',
      'hint',
    ]);
  });
});

describe('a card whose example suits both Recall games (plan step 2; mapping rule; D2)', () => {
  // Examples of 3 words holding their word: both Fill the gap and Sentence builder fit. Literal
  // keys and days; only "both occur" and "the same all day" are asserted, never which one a given
  // day picks (that is the seed's business).
  const BOTH = ['perro', 'libro', 'pan', 'luna', 'flor'].map((front, i) =>
    word(front, ['dog', 'book', 'bread', 'moon', 'flower'][i], `Veo ${front} hoy.`),
  );
  const DAYS = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
  const DAYS_2 = ['2026-12-25', '2026-12-26', '2026-12-27', '2027-01-01', '2027-02-14'];
  const pairs = BOTH.flatMap((card) => [...DAYS, ...DAYS_2].map((day) => [card, day] as const));

  // milestone plan 13.5 "Both … fit → seeded between them"; plan step 2 "over many cards/days
  // both games occur"
  it('plays Fill the gap for some cards and days and Sentence builder for others', () => {
    const played = new Set(pairs.map(([card, day]) => playedGame('hint', card, day, {})));
    expect([...played].sort()).toEqual(['gap', 'sentence']);
  });

  // mapping rule "seeded by day and card key (fixed all day), never by `reps` (an answer changes
  // it)"; plan step 2 "both → the same game all day for a card (stage and question agree)"; plan
  // Assumptions "the stage a card is put in (levelRounds, `day.day`) and the question Round asks
  // (RoundView, `dayKey` …) use the same seed"
  it("Today's stage and Round's question agree, card by card and day by day", () => {
    const stages = pairs.map(([card, day]) => {
      const stage = stageOf(dueAs('hint', [card], day), card, [...BOTH, ...OTHERS]);
      expect(questionShown(todayRound('hint', [card], day)()), `${card.key} on ${day}`).toBe(stage);
      return stage;
    });
    expect([...new Set(stages)].sort()).toEqual(['gap', 'sentence']);
  });

  // Guard (passes on base). mapping rule "never by `reps` (an answer changes it)"
  it('plays the same game after an answer changes its schedule', () => {
    const answered = (card: StoredCard): StoredCard => ({
      ...card,
      schedule: { due: 0, stability: 9, difficulty: 5, reps: 7, lapses: 1, lastReview: 0 },
    });
    for (const [card, day] of pairs) {
      expect(playedGame('hint', answered(card), day, {}), `${card.key} on ${day}`).toBe(
        playedGame('hint', card, day, {}),
      );
    }
  });

  // Guard (passes on base: every day plays Fill the gap). Plan Facts "Round's typed submit
  // (Round.tsx:1041, `day.day`)": the answer checked is the game asked, so the right answer to
  // whichever game the day plays saves right.
  it("a right answer to the day's game saves right", async () => {
    for (const [card, day] of pairs) {
      vi.mocked(recordAnswer).mockClear();
      const render = todayRound('hint', [card], day);
      if (questionShown(render()) === 'sentence') {
        build(render, 'Word', ['Veo', card.front, 'hoy']);
        await tap(render, 'Check');
      } else {
        type(render, card.front);
      }
      await tap(render, 'Next');
      expect(saved(), `${card.key} on ${day}`).toEqual([[card.key, 'right']]);
    }
  });
});

// plan step 2 test list "a right sentence at Recall saves `right`"; design table "4 Recall | …
// Sentence builder … | Good"
it('a right sentence at Recall, Check, then Next saves right', async () => {
  const card = word('perro', 'dog', SENTENCE_ONLY);
  const render = todayRound('hint', [card]);
  expect(questionShown(render())).toBe('sentence');
  build(render, 'Word', ['Veo', 'un', 'gato', 'grande']);
  expect(text(await tap(render, 'Check'))).toContain('Correct!');
  await tap(render, 'Next');
  expect(saved()).toEqual([['front:perro', 'right']]);
});

// plan step 2 "`PLAYED_STAGES` sentence ← `hint`"; Facts "order choice, unscramble, sentence, hint,
// gap, typing (kept: Sentence builder is the easiest Recall game, so first)"
it('stages run choice, Spell the word, Sentence builder, hint, Fill the gap, typing', () => {
  const card = (key: string, front: string, example?: string): StoredCard => ({
    ...word(front, `back ${key}`, example),
    key,
  });
  const deck = [
    card('c', 'c'),
    card('p', 'perro', SENTENCE_ONLY), // Build, example suits a sentence: still Spell the word
    card('s', 'perro', SENTENCE_ONLY), // Recall, sentence only
    card('h', 'h'), // Recall, no example
    card('g', 'perro', GAP_ONLY), // Recall, gap only
    card('t', 't', SENTENCE_ONLY), // Master keeps plain typing
  ];
  const games = { c: 'choice', p: 'unscramble', s: 'hint', h: 'hint', g: 'hint', t: 'typing' };
  const [round] = levelRounds(
    dayOf({ reviews: deck.map((c) => c.key), games } as Partial<DayRecord>),
    deck,
  );
  expect(round.stages.map((s) => [s.game, s.cards.map((c) => c.key)])).toEqual([
    ['choice', ['c']],
    ['unscramble', ['p']],
    ['sentence', ['s']],
    ['hint', ['h']],
    ['gap', ['g']],
    ['typing', ['t']],
  ]);
});

// plan step 2 "`isBuild` → `isTileGame` (… games answered by tiles)": Spell the word and Sentence
// builder deal tiles; the Recall typing games don't.
it('isTileGame holds for Spell the word and Sentence builder only', () => {
  const isTileGame = (rounds as unknown as { isTileGame?: (game: Game) => boolean }).isTileGame;
  expect(isTileGame, 'rounds.ts exports isTileGame').toBeTypeOf('function');
  const games: Game[] = ['unscramble', 'sentence', 'choice', 'hint', 'gap', 'typing'];
  expect(games.filter((game) => isTileGame!(game))).toEqual(['unscramble', 'sentence']);
});
