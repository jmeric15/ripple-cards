import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { DayRecord, StoredCard } from '../storage/db';
import { tapTile, type MatchStep, type TapResult, type Tile } from './matching';
import { Round, shownAnswer, type Step } from './Round';
import { playedGame } from './rounds';
import type { Session } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// M13 13.5: playedGame takes the day (a Recall card's choice is seeded by day and card).
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const PLAY_DAY = '2026-12-24';

// Acceptance, 13.1 plan step 1 ("A right Build or Recall answer saves `right` (Good)").
// design "Levels and games" (accepted, request.md item 10 "Ok I like all the above" and item 20
// "Iam happy with this"): "3 Build … Good", "4 Recall | Typing with a hint; Fill the gap; Sentence
// builder … Good", "5 Master | Typing | Good", "2 Recognise … Hard (you only spot it)", "Wrong is
// Again everywhere, as now". Ratings: right → Good, recognised/typo → Hard, wrong → Again
// (scheduler RATINGS), so the saved outcome is what this file checks.
// Harness copied from hint-round / gap-round / unscramble-round / sentence-round acceptance tests:
// Round is called under a preact/hooks stand-in; recordAnswer (todayActions) is the save seam.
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

const base = { tags: [], archived: false, createdAt: 1 };
const BACKS = ['perro', 'gatos', 'casa', 'mesa', 'libro'];
const CARDS: StoredCard[] = BACKS.map((back, i) => ({
  ...{ key: `k${i}`, front: `word k${i}`, back, ...base },
}));
const EXAMPLE = '¿Dónde está el perro?';
// M13 13.5: fixtures suit one Recall game by construction (a Recall card suiting both plays the
// day's pick): SENTENCE's example doesn't hold its word (no gap), GAP's has 11 words (no sentence).
const SENTENCE: StoredCard = {
  ...{ key: 's', front: 'perrito', back: 'puppy', example: EXAMPLE, ...base },
};
const GAP: StoredCard = {
  ...{ key: 'g', front: 'gato', back: 'cat', ...base },
  example: 'Un gato ve otro gato en la casa de mi amigo.',
};
// A back-to-front card: "dog" asked, "perro" answered (reverseOf swaps the sides, key "rev:f").
const REVERSE = reverseOf({ key: 'f', front: 'perro', back: 'dog', ...base });
const POOL = ['dog', 'cat', ...BACKS];

const mount = (live: StoredCard[], game: string) => {
  const reviews = live.map((c) => c.key);
  const day: DayRecord = { day: '2026-12-24', reviews, newCards: [], answered: {} };
  const props = { live, game, day, pool: POOL, onExit: () => {} };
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
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
const type = (render: Render, typed: string) => {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
  return render();
};
/** Taps the tray tile labelled `${kind} ${piece}` for each piece, in order. */
const build = (render: Render, kind: 'Letter' | 'Word', pieces: string[]) => {
  for (const piece of pieces) {
    const tile = elements(render()).find(
      (el) => el.props['aria-label'] === `${kind} ${piece}` && !el.props.disabled,
    );
    expect(tile, `a tile for ${piece}`).toBeDefined();
    (tile!.props.onClick as () => void)();
  }
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
const showsHint = (tree: ComponentChildren, line: string) =>
  elements(tree).some((el) => text(el.props.children) === line);

/** Builds `pieces`, taps Check then Next; returns the panel text after Check. */
const builtAnswer = async (render: Render, kind: 'Letter' | 'Word', pieces: string[]) => {
  build(render, kind, pieces);
  const after = text(await tap(render, 'Check'));
  await tap(render, 'Next');
  return after;
};
/** Types `typed` then taps Next. */
const typedAnswer = async (render: Render, typed: string) => {
  type(render, typed);
  await tap(render, 'Next');
};

beforeEach(() => vi.mocked(recordAnswer).mockClear());

// M13 13.5: Sentence builder's cases here play at Recall (was Build).
describe('Tile games: a right answer saves right (design "3 Build … Good"; plan step 1)', () => {
  // design "Levels and games": Build right grades Good; plan Facts: Unscramble sets built.result
  // M13 13.4: Spell the word deals the front ("word k0"; its space is placed), not the back.
  it('a right Unscramble saves right', async () => {
    const after = await builtAnswer(mount(CARDS.slice(0, 2), 'unscramble'), 'Letter', [
      ...'wordk0',
    ]);
    expect(after).toContain('Correct!');
    expect(saved()).toEqual([['k0', 'right']]);
  });

  // M13 13.4 (D10): a back-to-front Build card plays Multiple choice (Spell the word would deal its
  // forward word), so it is graded as a pick (was: a right Unscramble saves right). Its round-level
  // save (recognised) is in spell-word.acceptance.test.tsx.
  it('a back-to-front Build card plays choice', () => {
    expect(playedGame('unscramble', REVERSE, PLAY_DAY, {})).toBe('choice');
  });

  // design "4 Recall | … Sentence builder … Good" (M13 13.5: it plays at Recall, stored hint)
  it('a right Sentence builder saves right', async () => {
    const render = mount([SENTENCE, CARDS[1]], 'hint');
    const after = await builtAnswer(render, 'Word', ['Dónde', 'está', 'el', 'perro']);
    expect(after).toContain('Correct!');
    expect(saved()).toEqual([['s', 'right']]);
  });

  // design "Wrong is Again everywhere, as now" (unchanged-behaviour guard)
  it('a wrong Unscramble still saves wrong', async () => {
    // M13 13.4: tiles of the front "word k0", out of order.
    await builtAnswer(mount(CARDS.slice(0, 2), 'unscramble'), 'Letter', [...'drowk0']);
    expect(saved()).toEqual([['k0', 'wrong']]);
  });

  // design "Wrong is Again everywhere, as now" (unchanged-behaviour guard)
  it('a wrong Sentence builder order still saves wrong', async () => {
    await builtAnswer(mount([SENTENCE, CARDS[1]], 'hint'), 'Word', [
      ...['perro', 'el', 'está', 'Dónde'],
    ]);
    expect(saved()).toEqual([['s', 'wrong']]);
  });
});

describe('Recall: a right answer saves right (design "4 Recall … Good"; plan step 1)', () => {
  // design "4 Recall | Typing with a hint … Good"; plan step 1 "delete the `hinted` line"
  it('a right Typing with a hint, hint shown, saves right', async () => {
    const render = mount(CARDS.slice(0, 2), 'hint');
    expect(showsHint(render(), 'p _ _ _ _'), 'the hint line is shown').toBe(true);
    await typedAnswer(render, 'perro');
    expect(saved()).toEqual([['k0', 'right']]);
  });

  // plan Facts "Reverse (`rev:`) cards … grade the same"; plan Tests "on a reverse card for … Typing
  // with a hint"
  it('a right Typing with a hint on a back-to-front card saves right', async () => {
    const render = mount([REVERSE, CARDS[1]], 'hint');
    expect(showsHint(render(), 'p _ _ _ _'), 'the hint line is shown').toBe(true);
    await typedAnswer(render, 'perro');
    expect(saved()).toEqual([['rev:f', 'right']]);
  });

  // design "4 Recall | … Fill the gap … Good"
  it('a right Fill the gap saves right', async () => {
    await typedAnswer(mount([GAP, CARDS[1]], 'hint'), 'gato');
    expect(saved()).toEqual([['g', 'right']]);
  });
});

// plan Facts "Stays Hard: a typo (one slip), "I was right" … Stays Again: wrong."
// All unchanged-behaviour guards: they pass on base and must still pass.
describe('Recall slips, "I was right" and misses keep their grades (plan step 1 Facts)', () => {
  const perroGap: StoredCard = {
    ...{ ...GAP, front: 'perro', back: 'dog' },
    example: 'El perro come en la casa de mi buen amigo.', // M13 13.5: 10 words, gap only
  };

  it.each([
    ['Typing with a hint', () => mount(CARDS.slice(0, 2), 'hint'), 'k0'],
    ['Fill the gap', () => mount([perroGap, CARDS[1]], 'hint'), 'g'],
  ])('a one-slip typo in %s still saves typo', async (_game, open, key) => {
    await typedAnswer(open(), 'pero');
    expect(saved()).toEqual([[key, 'typo']]);
  });

  it.each([
    ['Typing with a hint', () => mount(CARDS.slice(0, 2), 'hint'), 'k0'],
    ['Fill the gap', () => mount([GAP, CARDS[1]], 'hint'), 'g'],
  ])('"I was right" after a miss in %s still saves typo', async (_game, open, key) => {
    const render = open();
    type(render, 'zzz');
    await tap(render, 'I was right');
    await tap(render, 'Next');
    expect(saved()).toEqual([[key, 'typo']]);
  });

  it.each([
    ['Typing with a hint', () => mount(CARDS.slice(0, 2), 'hint'), 'k0'],
    ['Fill the gap', () => mount([GAP, CARDS[1]], 'hint'), 'g'],
  ])('a wrong answer in %s still saves wrong', async (_game, open, key) => {
    await typedAnswer(open(), 'zzz');
    expect(saved()).toEqual([[key, 'wrong']]);
  });
});

// design "5 Master | Typing | Good"; plan Facts "Master (plain typing) right is already `right`".
// Unchanged-behaviour guards.
describe('Master typing is unchanged (plan step 1 Facts)', () => {
  it.each([
    ['perro', 'right'],
    ['pero', 'typo'],
    ['zzz', 'wrong'],
  ])('typing %j then Next saves %s', async (typed, outcome) => {
    await typedAnswer(mount(CARDS.slice(0, 2), 'typing'), typed);
    expect(saved()).toEqual([['k0', outcome]]);
  });
});

// design "2 Recognise | Multiple choice … Hard (you only spot it)"; "1 Meet … intro + Matching
// pairs, as now (Hard)"; plan Facts "Stays Hard: … a right Multiple choice pick (`choiceOutcome`),
// a first-try match (`matching.ts:137`)". Unchanged-behaviour guards.
describe('picks and matches stay recognised (plan step 1 Facts)', () => {
  it('a right Multiple choice pick still saves recognised', async () => {
    const render = mount(CARDS.slice(0, 2), 'choice');
    const choice = elements(render()).find((el) => classes(el).includes('choice'));
    button(choice, 'perro')!.props.onClick?.();
    await tap(render, 'Next');
    expect(saved()).toEqual([['k0', 'recognised']]);
  });

  it('a first-try match is still recognised', () => {
    const keys = ['k0', 'k1', 'k2', 'k3'];
    const session: Session = {
      pending: keys.map((key) => ({ card: CARDS[Number(key[1])], reask: false })),
      missed: 0,
    };
    const tiles: Tile[] = [
      { side: 'front', key: 'k0' },
      { side: 'back', key: 'k0' },
    ];
    const start: MatchStep = { board: keys, matched: [] };
    const result = tiles.reduce((r, t) => tapTile(r.step, session, CARDS, t), {
      step: start,
    } as TapResult);
    expect('answer' in result && result.answer).toEqual({ key: 'k0', outcome: 'recognised' });
  });
});

// plan step 1 "`shownAnswer` drops its unused `game` parameter"; the built result is the outcome
// and a typed result is its outcome (hint or not).
describe('shownAnswer(step, head, practice) with no game (plan step 1)', () => {
  const card: StoredCard = { key: 'k0', front: 'word k0', back: 'perro', ...base };
  const head = { card, reask: false };
  const at = { revealed: false, answeredAt: 1 };
  // M13 13.5: a built step records its puzzle's tile count.
  const built = (result: 'right' | 'wrong'): Step => ({
    ...at,
    built: { placed: [], tileCount: 0, result },
  });
  const typed = (result: 'right' | 'typo' | 'wrong'): Step => ({
    ...at,
    typed: { text: 'x', result },
  });
  const picked = (right: boolean): Step => ({ ...at, pick: { index: 0, right } });

  it.each([
    ['a right build', 'right', built('right')],
    ['a wrong build', 'wrong', built('wrong')],
    ['a right typed answer on a hintable back', 'right', typed('right')],
    ['a typo', 'typo', typed('typo')],
    ['a wrong typed answer', 'wrong', typed('wrong')],
    ['a right pick', 'recognised', picked(true)],
    ['a wrong pick', 'wrong', picked(false)],
  ])('%s → %s', (_what, outcome, step) => {
    expect(shownAnswer(step, head, false).answered).toBe(outcome);
  });
});
