import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { CardFormScreen } from '../cards/CardForm';
import { reverseOf } from '../cards/reverse';
import { decls, parse } from '../design/testReading';
import type { Schedule } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import {
  askedCard,
  frontGroups,
  pickWordFor,
  pickWordPool,
  suitsPickWord,
  type FrontGroups,
} from './choice';
import {
  elements as markupOf,
  props as todayProps,
  shown as shownText,
  stripVisuallyHidden,
  stylesheets,
} from './fixtures';
import { Round } from './Round';
import {
  GAME_NAMES,
  GAME_SHORT_NAMES,
  PRACTICE_SIZE, // M16 16.2 plan Step 1: KEEP_GOING_SIZE splits; practice reads PRACTICE_SIZE (10)
  STAGE_LINES,
  extraRoundAt,
  openCards,
  playedGame,
  practiceAt,
  roundAt,
  levelRounds,
} from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer, undoAnswer, type TodayState, type UndoToken } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M13 13.6b plan.md step 1 "Recognise plays Pick the word". Milestone plan 13.6b: "A
// forward Recognise word not swiping (Q6) whose example holds it (`gapOf`), in a deck with 4+
// distinct words, plays Pick the word; right = Hard, wrong = Again, logs `picked` (side front)."
// Design table "2 Recognise | Multiple choice; Pick the word that fits (example with a blank, 4
// words from the same deck; only when the example holds the word, as Fill the gap's rule) … |
// Hard"; rounds "Recognise (Choice, Pick the word)". D1 "seeded swipe share (Q6), else Pick the word
// when the example fits, else Multiple choice" (Swipe is 13.7c: until then every suiting word plays
// it). Harness copied from log-picks-choice / sentence-recall (Round under a preact/hooks stand-in,
// recordAnswer the save seam), hint-stage (CSS) and log-picks-record (a v7 backup read back).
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

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 9);
// M13 13.7c-2: a literal day, under UTC (beforeEach), as the swipe draw is seeded by the day key.
const TODAY = '2026-12-24';
const MET: Schedule = {
  ...{ due: NOW, lastReview: NOW - 2 * DAY_MS, stability: 2, difficulty: 5, reps: 3, lapses: 0 },
};
/** A word of `deck`: `front` in the language studied, `back` its meaning; met unless `fresh`. */
const word = (
  front: string,
  back: string,
  deck: string,
  example?: string,
  fresh = false,
): StoredCard => ({
  ...{ key: `id:${deck}-${front}`, id: `${deck}-${front}`, front, back, deck },
  ...(example ? { example } : {}),
  ...{ tags: [], archived: false, createdAt: 1, ...(fresh ? {} : { schedule: MET }) },
});

// One mixed deck (plan.md "Tests"): every Russian word is lower-case, one word, no punctuation, so
// each is a like-shaped wrong option for the others (13.6a: options share the word's shape).
const SOBAKA = word('собака', 'dog', 'Russian', 'Моя собака большая.'); // suits
const KNIGA = word('книга', 'book', 'Russian', 'Это моя книга.'); // suits
const DOM = word('дом', 'house', 'Russian', 'Мой дом большой.'); // suits; asked back to front too
const KOT = word('кот', 'cat', 'Russian', 'Я вижу кошку.'); // deck words, but no gap
// A gap, but too few like-shaped words: the deck's only capitalised word.
const MOSKVA = word('Москва', 'Moscow', 'Russian', 'Я живу в городе Москва.');
const YA = word('я', 'I', 'Russian', 'Это я.'); // suits, but a Build word: one letter, no puzzle
const STOL = word('стол', 'table', 'Russian', 'Новый стол стоит здесь.', true); // suits; a new word
// A deck under 4 words: luna's example holds it, but only 2 other words.
const LUNA = word('luna', 'moon', 'Spanish', 'La luna brilla.');
const SPANISH = [LUNA, word('sol', 'sun', 'Spanish'), word('mar', 'sea', 'Spanish')];
const CARDS = [SOBAKA, KNIGA, DOM, KOT, MOSKVA, YA, STOL, ...SPANISH];
const REV_DOM = reverseOf(DOM); // rev:Russian:дом, offered as the Russian deck is listed
const FRONTS = frontGroups(CARDS);
const RUSSIAN_WORDS = ['собака', 'книга', 'дом', 'кот', 'Москва', 'я', 'стол'];
const BACKS = CARDS.map((card) => card.back);

/** Today with `reviews` due (key → stored game, in that order) and `newCards`. */
const dayOf = (
  reviews: Record<string, ReviewGame>,
  newCards: string[] = [],
  more: Partial<DayRecord> = {},
): DayRecord => ({
  ...{ day: TODAY, reviews: Object.keys(reviews), newCards, answered: {}, games: reviews },
  ...more,
});
const stateOf = (day: DayRecord): Extract<TodayState, { status: 'ready' }> => ({
  ...{ status: 'ready', day, cards: CARDS, streak: 0, reverseDecks: ['Russian'] },
});
// Every review a Recognise word (stored `choice`) but the Build word я.
const MIXED = dayOf(
  {
    ...{ [SOBAKA.key]: 'choice', [KNIGA.key]: 'choice', [KOT.key]: 'choice' },
    ...{ [MOSKVA.key]: 'choice', [LUNA.key]: 'choice', [DOM.key]: 'choice' },
    ...{ [REV_DOM.key]: 'choice', [YA.key]: 'unscramble' },
  },
  [STOL.key], // one new word: a short block, which plays Multiple choice, not matching
);

const mountRound = (roundProps: Record<string, unknown>) => {
  const props = { onExit: () => {}, ...roundProps };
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
type Render = ReturnType<typeof mountRound>;
/**
 * Today's first round of reviews for `day`, opened as TodayScreen opens it (roundAt). M14 14.3a-2:
 * new words are their own round, first.
 */
const todayRound = (day: DayRecord) => {
  const state = stateOf(day);
  const index = levelRounds(day, openCards(state)).findIndex((round) => round.level !== 'new');
  const running = roundAt(state, index);
  if (!running) throw new Error('no round to run');
  const { round, pool, fronts, words } = running;
  const render = mountRound({ day: running.day, stages: round.stages, pool, fronts, words });
  return { stages: round.stages, fronts, render };
};

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** Taps `label` a moment after it shows (Start and Got it wait out a double tap). */
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
};
/** The question on screen: its blanked sentence as VoiceOver reads it, the options' group label. */
const question = (tree: ComponentChildren) => {
  const els = elements(tree);
  const sentence = els.find((el) => classes(el).includes('gap-sentence'));
  const group = els.find((el) => el.props.role === 'group' && classes(el).includes('choice'));
  const options = buttons(tree)
    .filter((b) => classes(b).includes('choice__option'))
    .map((b) => text(b.props.children).trim());
  return {
    sentence: sentence?.props['aria-label'] as string | undefined,
    group: group?.props['aria-label'] as string | undefined,
    options,
  };
};
/** Taps the option shown with exactly this text. */
const choose = (render: Render, shown: string) => {
  const options = buttons(render()).filter((b) => classes(b).includes('choice__option'));
  const option = options.find((b) => text(b.props.children).trim() === shown);
  expect(
    option,
    `option "${shown}" among ${options.map((o) => text(o.props.children))}`,
  ).toBeDefined();
  option!.props.onClick?.();
};
/** The swipe statement on screen, if any: its stage card and the meaning shown. */
const swipeWord = (tree: ComponentChildren, stage: Stage) => {
  const read = (name: string) =>
    elements(tree).find((el) => classes(el).includes(name))?.props.children as string | undefined;
  const card = stage.cards.find((c) => c.front === read('swipe-card__word'));
  return card && { card, meaning: read('swipe-card__meaning') };
};
type Asked = { sentence?: string; group?: string; options: string[]; swiped?: true };
/** Plays every stage through, each card right first time; what each card was asked, by key. */
const playRight = async (render: Render, stages: Stage[], fronts: FrontGroups) => {
  const asked: Record<string, Asked> = {};
  for (const [i, stage] of stages.entries()) {
    if (i > 0) await tap(render, 'Start');
    const intros = stage.intro ? stage.cards.length : 0;
    for (let n = 0; n < intros; n += 1) await tap(render, 'Got it');
    // M13 13.7c-2: a swipe stage's statements, each said right (True when it shows the word's meaning).
    for (let word = swipeWord(render(), stage); word; word = swipeWord(render(), stage)) {
      asked[word.card.key] = { options: [], swiped: true };
      await tap(render, word.meaning === word.card.back ? 'True' : 'False');
    }
    for (const card of stage.game === 'swipe' ? [] : stage.cards) {
      const shown = question(render());
      asked[card.key] = shown;
      choose(render, shown.sentence ? card.front : askedCard(card, fronts).back);
      await tap(render, 'Next');
    }
  }
  return asked;
};
/** Each save: its card key, outcome and picked (recordAnswer's 2nd, 3rd and 5th arguments). */
const logged = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2], c[4]]);
const findOf = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findOf(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findOf(vnode.props.children, type) : undefined;
};
type FormProps = { onSaved: (c: StoredCard, from?: string) => Promise<void> };
const stagesOf = (stages: Stage[]) =>
  stages.map((s) => [s.game, s.intro === true, s.cards.map((c) => c.key).sort()]);

let undoKey = 0;
beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.mocked(recordAnswer)
    .mockReset()
    .mockImplementation(async (dayKey, key) => ({
      ...{ ok: true, day: { day: dayKey, reviews: [], newCards: [], answered: {} } },
      undo: { key, logKey: ++undoKey } as unknown as UndoToken,
    }));
  vi.mocked(undoAnswer)
    .mockReset()
    .mockResolvedValue({ ok: true, day: { day: TODAY, reviews: [], newCards: [], answered: {} } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('which cards play Pick the word (plan.md step 1)', () => {
  // milestone 13.6b "A forward Recognise word … whose example holds it (`gapOf`), in a deck with 4+
  // distinct words, plays Pick the word"; plan step 1 "`playedGame(game, card, dayKey, fronts)`
  // … turns a `pick` input into `pick` for a forward card that `suitsPickWord`, else `choice`"
  it('a forward word whose example holds it, in a deck of 4+ like-shaped words, plays it', () => {
    expect(playedGame('pick', SOBAKA, TODAY, FRONTS)).toBe('pick');
  });

  // milestone 13.6b "whose example holds it" / "in a deck with 4+ distinct words"; design "only
  // when the example holds the word"; plan "Tests" gap-but-pool<3, pool≥3-but-no-gap, deck under 4
  it.each([
    ['its example lacks the word (the deck has words)', KOT],
    ['its deck has too few words shaped like it (a gap)', MOSKVA],
    ['its deck has under 4 words (a gap)', LUNA],
    ['it has no example', { ...SOBAKA, example: undefined }],
  ])('a forward word plays Multiple choice when %s', (_, card) => {
    expect(playedGame('pick', card, TODAY, FRONTS)).toBe('choice');
  });

  // milestone 13.6b "in a deck with 4+ distinct words": the edge, exactly 4 (luna and 3 others)
  it('a deck of exactly 4 words is enough: luna plays it once the deck has a fourth word', () => {
    const fronts = frontGroups([...CARDS, word('pan', 'bread', 'Spanish')]);
    expect(playedGame('pick', LUNA, TODAY, fronts)).toBe('pick');
  });

  // milestone 13.6b "A forward Recognise word"; carried rule "each feature that adds cards to a day
  // says whether back-to-front (`rev:`) cards take part": a reverse card whose own fields would
  // suit (its example holds its front, its deck has 3 other words) still plays Multiple choice.
  it('a back-to-front card plays Multiple choice even when its fields would suit', () => {
    const reverse = { ...REV_DOM, example: 'My house is big.' };
    expect(suitsPickWord(reverse, FRONTS), 'its fields suit Pick the word').toBe(true);
    expect(playedGame('pick', reverse, TODAY, FRONTS)).toBe('choice');
  });

  // Guard (passes on base). plan step 1 "Only `pick` re-decides … a `choice` input stays `choice`"
  // (P1-1): Build words without a puzzle, new words, Keep going and Practice reach RoundView as
  // `choice`.
  it('a Multiple choice question stays Multiple choice for a suiting word', () => {
    expect(playedGame('choice', SOBAKA, TODAY, FRONTS)).toBe('choice');
  });

  // plan step 1 "`suitsPickWord(card, fronts)`: a gap (`gapOf`) and 3 words in the pool …
  // `pickWordFor` keeps its own check; a test asserts the two agree for every card of a mixed deck"
  it('suitsPickWord agrees with pickWordFor for every card of the mixed deck, both directions', () => {
    const open = openCards(stateOf(MIXED));
    const suits = open.filter((card) => suitsPickWord(card, FRONTS)).map((card) => card.key);
    const deals = open
      .filter((card) =>
        pickWordFor(card, pickWordPool(card, FRONTS), `${TODAY}|${card.key}`, false),
      )
      .map((card) => card.key);
    expect(suits.sort()).toEqual([SOBAKA, KNIGA, DOM, YA, STOL].map((card) => card.key).sort());
    expect(deals.sort()).toEqual(suits);
  });
});

describe('Today\'s round: the stage matches the question (plan.md step 1; plan "Tests")', () => {
  // design rounds "Recognise (Choice, Pick the word)"; plan step 1 "`PLAYED_STAGES` gains
  // `['pick', ['choice']]` right after `choice`"; "In `roundOf`, a stored `choice` review is asked
  // as `pick`"; plan "Tests" "a Build word without a puzzle, a new word in a short block; other
  // decks supply 4 backs, so the choice stage is Multiple choice, not flip"
  it("the Pick the word stage holds exactly the suiting Recognise words that don't swipe", () => {
    const { stages } = todayRound(MIXED);
    expect(stagesOf(stages)).toEqual([
      ['choice', false, [KOT, MOSKVA, LUNA, REV_DOM, YA].map((card) => card.key).sort()],
      ['pick', false, [KNIGA.key]],
      // M13 13.7c-2: Q6 swipes about half the forward Recognise words (seeded by day and word)
      // before Pick the word takes the rest; on this day собака and дом swipe.
      ['swipe', false, [SOBAKA, DOM].map((card) => card.key).sort()],
    ]); // M14 14.3a-2: стол, a new word, is in the New words round
  });

  // plan "Tests" "the gap is shown exactly when the card is in the Pick the word stage"; design
  // "example with a blank, 4 words from the same deck"; 13.6a "VoiceOver reads "blank""
  it('Round shows the sentence with a blank for exactly those words, Multiple choice for the rest', async () => {
    const { stages, fronts, render } = todayRound(MIXED);
    const asked = await playRight(render, stages, fronts);
    const by = Object.fromEntries(
      Object.entries(asked).map(([key, { sentence, group, swiped }]) => [
        key,
        { sentence, group, swiped },
      ]),
    );
    expect(by).toEqual({
      [SOBAKA.key]: { swiped: true }, // M13 13.7c-2: swipes (see above)
      [KNIGA.key]: { sentence: 'Это моя blank.', group: 'Words' },
      [DOM.key]: { swiped: true },
      [KOT.key]: { sentence: undefined, group: 'кот' },
      [MOSKVA.key]: { sentence: undefined, group: 'Москва' },
      [LUNA.key]: { sentence: undefined, group: 'luna' },
      [REV_DOM.key]: { sentence: undefined, group: 'house' },
      [YA.key]: { sentence: undefined, group: 'я' },
    });
    // "4 words from the same deck": the word and three of its deck's other words.
    for (const card of [KNIGA]) {
      const { options } = asked[card.key];
      expect(options, card.key).toHaveLength(4);
      expect(options, card.key).toContain(card.front);
      expect(RUSSIAN_WORDS, card.key).toEqual(expect.arrayContaining(options));
    }
    // Every answer was right first time, so each card was saved once, as recognised.
    expect(
      logged()
        .map(([key]) => key)
        .sort(),
    ).toEqual(Object.keys(by).sort());
  });

  // plan step 1 "`PLAYED_STAGES` gains `['pick', ['choice']]` right after `choice`"; design rounds
  // "Recognise (Choice, Pick the word)", easiest first. Sol has no example (the hint).
  it('the Pick the word stage comes right after Multiple choice, before Spell the word', () => {
    const day = dayOf({
      ...{ [KOT.key]: 'choice', [SOBAKA.key]: 'choice', [KNIGA.key]: 'unscramble' },
      ...{ [SPANISH[1].key]: 'hint', [SPANISH[2].key]: 'typing' },
    });
    const [round] = levelRounds(day, openCards(stateOf(day)));
    expect(round.stages.map((stage) => stage.game)).toEqual([
      ...['choice', 'pick', 'unscramble', 'hint', 'typing'],
    ]);
  });
});

describe('names (plan.md step 1)', () => {
  // plan step 1 "names "Pick the word" / "Pick" / "Tap the word that fits each sentence.""; design
  // "Pick the word that fits"
  // M14 14.3a-3 (Gate 1): the short name is "Pick the word" too
  it('Pick the word, short "Pick the word", and its line', () => {
    expect([GAME_NAMES.pick, GAME_SHORT_NAMES.pick, STAGE_LINES.pick]).toEqual([
      ...['Pick the word', 'Pick the word'],
      'Tap the word that fits each sentence.',
    ]);
  });

  // plan step 1 names; STAGE_LINES "the Next card shows it" (rounds.ts)
  it('after Multiple choice, the Next card reads "Next: Pick the word" and its line', async () => {
    const { render } = todayRound(dayOf({ [KOT.key]: 'choice', [SOBAKA.key]: 'choice' }));
    choose(render, 'cat');
    await tap(render, 'Next');
    const card = elements(render()).find((el) => classes(el).includes('stage-card'));
    expect(text(card)).toContain('Next: Pick the word');
    expect(text(card)).toContain('Tap the word that fits each sentence.');
    expect(text(card)).toContain('1 word');
  });

  // plan step 1 names; README "Each row … its games in play order, in short words ("Choice ·
  // Typing · New")"
  it('Today\'s rows list the games: "Choice", then "Choice · Pick the word · Swipe"', () => {
    const html = renderToString(<TodayView {...todayProps(stateOf(MIXED))} />);
    // M13 13.7c-2: собака and дом swipe on this day (see above). M14 14.3a-2: стол, the one new
    // word, is its own row, played as Multiple choice (under 4 words).
    // Level practice LP1b: then every review level, as the eye reads it (hidden words left out):
    // Build's one due card joined Recognise's round, and Recall and Master have no words.
    const metas = markupOf(html, 'round-row__meta').map((m) => shownText(stripVisuallyHidden(m)));
    expect(metas).toEqual([
      '6 left in Russian', // 15.7: the New words row's line in its games' place; 16.8: what's left
      'Choice · Pick the word · Swipe',
      '1 due in Recognise',
      'No words here yet',
      'No words here yet',
    ]);
  });
});

describe('answers and the answer log (plan.md step 1)', () => {
  // milestone 13.6b "right = Hard"; design "2 Recognise … | Hard"; plan Facts "`choiceOutcome(right)`:
  // right → `recognised` (Hard)"
  it('a right pick saves recognised (Hard), with no picked', async () => {
    const { render } = todayRound(dayOf({ [SOBAKA.key]: 'choice' }));
    expect(question(render()).sentence).toBe('Моя blank большая.');
    choose(render, 'собака');
    await tap(render, 'Next');
    expect(logged()).toEqual([[SOBAKA.key, 'recognised', undefined]]);
  });

  // milestone 13.6b "wrong = Again, logs `picked` (side front)"; 13.2 "`picked: { side, text }` —
  // the wrong option as shown and which side of a card it shows (Pick the word shows words, Multiple
  // choice … meanings)"; plan step 1 "`onPick` gets the wrong option's side from RoundView (`front`
  // for Pick the word, `backSide(key)` otherwise)"
  it('a wrong pick saves wrong with side front; a wrong Multiple choice pick in the round, side back', async () => {
    const { render } = todayRound(dayOf({ [KOT.key]: 'choice', [SOBAKA.key]: 'choice' }));
    const choice = question(render());
    expect(choice.sentence, 'Multiple choice first').toBeUndefined();
    const wrongMeaning = choice.options.find((option) => option !== 'cat')!;
    choose(render, wrongMeaning);
    await tap(render, 'Next');
    choose(render, 'cat'); // its re-ask, at the end of its stage
    await tap(render, 'Next');
    await tap(render, 'Start');
    const pick = question(render());
    expect(pick.sentence).toBe('Моя blank большая.');
    const wrongWord = pick.options.find((option) => option !== 'собака')!;
    choose(render, wrongWord);
    await tap(render, 'Next');
    expect(['книга', 'дом', 'кот', 'я', 'стол']).toContain(wrongWord); // a word, as shown
    expect(logged()).toEqual([
      [KOT.key, 'wrong', { side: 'back', text: wrongMeaning }],
      [SOBAKA.key, 'wrong', { side: 'front', text: wrongWord }],
    ]);
  });

  // plan step 1 P1-3 "If an edit mid-round left a Pick-the-word card unsuited, `playedGame` already
  // gives `choice` … falls through to Multiple choice, never a blank"; design "only when the example
  // holds the word"
  it('a wrong pick, then Edit word dropping the word from its example: the re-ask is Multiple choice', async () => {
    const { render } = todayRound(dayOf({ [SOBAKA.key]: 'choice' }));
    expect(question(render()).sentence).toBe('Моя blank большая.');
    const wrongWord = question(render()).options.find((option) => option !== 'собака')!;
    choose(render, wrongWord);
    await tap(render, 'Edit word');
    const form = findOf(render(), CardFormScreen) as VNode<FormProps> | undefined;
    expect(form, 'the Edit word form').toBeDefined();
    await form!.props.onSaved({ ...SOBAKA, example: 'Я вижу кошку.' }, SOBAKA.key);
    await flush();
    const reask = question(render());
    expect(reask.sentence, 'no blank').toBeUndefined();
    expect(reask.group).toBe('собака');
    expect(reask.options).toContain('dog');
    expect(BACKS).toEqual(expect.arrayContaining(reask.options));
    expect(logged()).toEqual([[SOBAKA.key, 'wrong', { side: 'front', text: wrongWord }]]);
  });

  describe('through a backup', () => {
    beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
    afterEach(async () => {
      const raw = unwrap(await getDb());
      const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
      forceCloseDatabase(raw as never);
      await closed;
      vi.unstubAllGlobals();
    });

    // plan Notes from 13.2 "Add a test that this part's saved log entry passes `parseBackup` in a
    // v7 file"; milestone 13.2 "log entries may carry `picked: { side: 'front' | 'back'; text }`"
    it("a wrong pick's saved entry passes parseBackup in a v7 file, picked kept", async () => {
      const day = dayOf({ [SOBAKA.key]: 'choice' });
      const db = await getDb();
      for (const card of CARDS) await db.put('cards', card);
      await db.put('days', day);
      const real = await vi.importActual<typeof import('./todayActions')>('./todayActions');
      vi.mocked(recordAnswer).mockImplementation((dayKey, key, outcome, now, picked) =>
        real.recordAnswer(dayKey, key, outcome, now, picked, [], ['Russian']),
      );
      const { render } = todayRound(day);
      expect(question(render()).sentence).toBe('Моя blank большая.');
      const wrongWord = question(render()).options.find((option) => option !== 'собака')!;
      choose(render, wrongWord);
      await tap(render, 'Next');
      await vi.waitFor(() => expect(recordAnswer).toHaveBeenCalledTimes(1));
      expect(await vi.mocked(recordAnswer).mock.results[0].value).toMatchObject({ ok: true });
      const parsed = parseBackup(JSON.stringify(await readBackup(NOW)));
      if (!parsed.ok) throw new Error(`backup refused: ${parsed.message}`);
      expect(parsed.backup.version).toBe(8);
      expect(parsed.backup.reviewLog).toEqual([
        expect.objectContaining({
          ...{ cardKey: SOBAKA.key, outcome: 'wrong' },
          picked: { side: 'front', text: wrongWord },
        }),
      ]);
    });
  });
});

describe('the progress fill (plan.md step 1, P1-2)', () => {
  const rules = parse(stylesheets());
  const background = (selector: string) =>
    decls(rules, (s) => s === selector)
      .filter(([p]) => p === 'background')
      .map(([, v]) => v);

  // plan step 1 "`.round-progress__fill--pick` joins `--choice`'s colour (P1-2: the fill has no
  // default, so the bar would show only its track)"; design rounds "Recognise (Choice, Pick the
  // word)", "Colours: … Recognise #2f80ed" (M14 14.3b-1: the level's token, as Multiple choice's bar)
  it("during Pick the word the bar fills in Recognise's colour", () => {
    const { render } = todayRound(dayOf({ [SOBAKA.key]: 'choice' }));
    const tree = render();
    expect(question(tree).sentence).toBe('Моя blank большая.');
    const fill = elements(tree).find((el) => classes(el).includes('round-progress__fill'));
    const games = classes(fill!).filter((c) => c.startsWith('round-progress__fill--'));
    expect(games).toHaveLength(1);
    expect(background(`.${games[0]}`)).toEqual(['var(--color-level-recognise)']);
  });
});

describe('Practice and new words keep Multiple choice (plan.md step 1)', () => {
  // Guard (passes on base). milestone 13.6b "A forward Recognise word"; plan step 1 "RoundView
  // passes the stage's game … `choice` for … new words, Keep going's extra rounds and Practice, so
  // all of those keep Multiple choice"; README Keep going "Each is asked as multiple choice, then …
  // Typing"
  it("Keep going's practice asks suiting words as Multiple choice, with no blank", async () => {
    const practice = practiceAt(stateOf(MIXED), PRACTICE_SIZE);
    if (!practice) throw new Error('no practice round');
    const render = mountRound({
      ...{ day: practice.day, live: practice.cards, pool: practice.pool, fronts: practice.fronts },
      ...{ game: 'choice', practice: true },
    });
    const keys = practice.cards.map((card) => card.key);
    expect(keys).toEqual(expect.arrayContaining([SOBAKA.key, KNIGA.key, DOM.key]));
    const asked = await playRight(
      render,
      [{ game: 'choice', cards: practice.cards }],
      practice.fronts,
    );
    for (const key of keys) expect(asked[key].sentence, key).toBeUndefined();
    expect(asked[SOBAKA.key].group).toBe('собака');
  });

  // Guard (passes on base). design "1 Meet (new word) | … intro + Matching pairs, as now"; plan
  // step 1 "Keep going's extra rounds … keep Multiple choice" (a block under 4 words)
  it('a Keep going round of new words asks a suiting new word as Multiple choice', async () => {
    const state = stateOf(dayOf({}, [], { extraRounds: [[STOL.key]] }));
    const running = extraRoundAt(state, 0);
    if (!running) throw new Error('no extra round');
    const { round, pool, fronts } = running;
    const render = mountRound({ day: running.day, stages: round.stages, pool, fronts });
    const asked = await playRight(render, round.stages, fronts);
    expect(asked[STOL.key]).toMatchObject({ sentence: undefined, group: 'стол' });
  });
});
