import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { DayRecord, StoredCard } from '../storage/db';
import { frontGroups } from './choice';
import { Round } from './Round';
import { playedGame } from './rounds';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';
import { puzzleOf } from './unscramble';

// M13 13.5: playedGame takes the day (a Recall card's choice is seeded by day and card).
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const PLAY_DAY = '2026-12-24';

// Acceptance, 13.4 plan step 1 ("Build plays Spell the word"). request.md item 7 "what about one
// where the foreign language words are shuffled and you have to spell it instead?", item 8 "just
// showing the scramble words in foreign language and you have to arrange to spell the foreign
// word", item 9 "ok agree". Milestone plan 13.4: "A forward card shows its meaning and deals its
// front's letters. Accented letters are their own tiles (graphemes); over 20 tiles plays Multiple
// choice; a front with alternatives uses its first. Reverse cards at Build play Multiple choice
// (D10)." Harness copied from unscramble-round / grade-good: Round under a preact/hooks stand-in,
// recordAnswer (todayActions) the save seam.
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
const PERRO = word('perro', 'dog');
const OTHERS = [word('gato', 'cat'), word('casa', 'house'), word('mesa', 'table')];
const DECK = [PERRO, ...OTHERS, word('libro', 'book')];
const EXAMPLE = 'El perro come mucho.';
const sorted = (items: string[]) => [...items].sort();

/** The letters a Build puzzle deals for `card`, in the word's order. */
const dealt = (card: StoredCard) => puzzleOf(card, 'unscramble', '2026-12-24|seed').letters;

describe('Spell the word deals the word, not its meaning (plan step 1)', () => {
  // milestone plan 13.4 "A forward card ... deals its front's letters"; request.md item 8 "arrange
  // to spell the foreign word"
  it('a forward card deals its front\'s letters: "perro", not "dog"', () => {
    const puzzle = puzzleOf(PERRO, 'unscramble', '2026-12-24|seed');
    expect(puzzle.letters).toEqual(['p', 'e', 'r', 'r', 'o']);
    expect(sorted(puzzle.tiles)).toEqual(['e', 'o', 'p', 'r', 'r']);
  });

  // milestone plan 13.4 "Accented letters are their own tiles (graphemes)"; plan Facts "firstAnswer
  // (NFC ...)", so a decomposed "é" deals the same one tile
  it.each([
    ['composed', 'café'],
    ['decomposed', 'café'],
  ])('"café" (%s) deals 4 tiles, "é" one of them', (_, front) => {
    expect(dealt(word(front, 'coffee'))).toEqual(['c', 'a', 'f', 'é']);
  });

  // plan step 1 test list "a stressed Russian word ("соба́ка") deals the stressed vowel as one tile";
  // plan Assumptions "Intl.Segmenter splits NFC "соба́ка" into с,о,б,а́,к,а (... distinct from "а")"
  it('NFC "соба́ка" deals 6 tiles, the stressed vowel one tile distinct from "а"', () => {
    const letters = dealt(word('соба́ка'.normalize('NFC'), 'dog'));
    expect(letters).toEqual(['с', 'о', 'б', 'а́', 'к', 'а']);
    expect(letters[3]).not.toBe('а');
  });

  // milestone plan 13.4 "a front with alternatives uses its first"
  it('a front "perro / can" deals "perro"\'s letters', () => {
    expect(dealt(word('perro / can', 'dog'))).toEqual(['p', 'e', 'r', 'r', 'o']);
  });
});

describe('the game a Build card plays (plan step 1; D10)', () => {
  // A meaning of 23 letters makes no puzzle: only the front decides now.
  const LONG_MEANING = 'the big friendly family dog';

  // plan step 1 "a forward card plays ... `unscramble` if `suitsUnscramble(card.front)`"
  it('a forward card whose front suits plays unscramble, even when its meaning would not', () => {
    expect(playedGame('unscramble', word('perro', LONG_MEANING), PLAY_DAY, {})).toBe('unscramble');
  });

  // milestone plan 13.4 "over 20 tiles plays Multiple choice": 20 is the most a puzzle deals
  it('a front of 21 letters plays Multiple choice', () => {
    expect(playedGame('unscramble', word('достопримечательность', 'sight'), PLAY_DAY, {})).toBe(
      'choice',
    );
  });

  it('a front of exactly 20 letters still plays unscramble', () => {
    expect(playedGame('unscramble', word('человеконенавистница', LONG_MEANING), PLAY_DAY, {})).toBe(
      'unscramble',
    );
  });

  // plan step 3 "over 20 letters or one letter repeated → Multiple choice"
  it('a front of one letter repeated ("aa") plays Multiple choice', () => {
    expect(playedGame('unscramble', word('aa', 'dog'), PLAY_DAY, {})).toBe('choice');
  });

  // D10 "Reverse cards at Build play Multiple choice (Spell the word would repeat the forward
  // puzzle)"; plan step 1 "a reverse card plays `choice` (no sentence, no spelling — D10)"
  it('a back-to-front card at Build plays Multiple choice', () => {
    expect(playedGame('unscramble', reverseOf(PERRO), PLAY_DAY, {})).toBe('choice');
  });

  // plan step 1 test list "(and a reverse card with a suiting example too)"
  // M13 13.5: renamed (was "… still plays Multiple choice"), as at Recall it plays the hint.
  it('a back-to-front card whose example suits a sentence plays no sentence game', () => {
    const reversed = reverseOf(word('perro', 'dog', EXAMPLE));
    expect([
      playedGame('unscramble', reversed, PLAY_DAY, {}),
      playedGame('sentence', reversed, PLAY_DAY, {}),
    ]).toEqual(['choice', 'hint']); // M13 13.5: sentence is a Recall game; reverse Recall plays hint
  });

  // M13 13.5: Sentence builder moved to Recall, so a Build card with a suiting example spells.
  it('a forward Build card whose example suits plays Spell the word', () => {
    expect(playedGame('unscramble', word('perro', 'dog', EXAMPLE), PLAY_DAY, {})).toBe(
      'unscramble',
    );
  });
});

const mount = (live: StoredCard[], game = 'unscramble') => {
  const reviews = live.map((card) => card.key);
  const day: DayRecord = { day: '2026-12-24', reviews, newCards: [], answered: {} };
  const pool = DECK.map((card) => card.back);
  const props = { live, game, day, pool, fronts: frontGroups(DECK), onExit: () => {} };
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
/** Taps a tray tile for each letter of `spelt`, in order (a placed tile is disabled). */
const build = (render: Render, spelt: string) => {
  for (const letter of spelt) {
    const tile = elements(render()).find(
      (el) => el.props['aria-label'] === `Letter ${letter}` && !el.props.disabled,
    );
    expect(tile, `a tile for ${letter}`).toBeDefined();
    (tile!.props.onClick as () => void)();
  }
  return render();
};
const question = (tree: ComponentChildren) =>
  elements(tree).find((el) => el.props['data-focus'] === 'question');
const trayLabels = (tree: ComponentChildren) =>
  elements(tree)
    .filter((el) => classes(el).includes('unscramble__tile'))
    .map((el) => String(el.props['aria-label']));
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('playing Spell the word in a round (plan step 1)', () => {
  // milestone plan 13.4 "A forward card shows its meaning and deals its front's letters"
  it("a forward Build card asks its meaning and deals its front's letters", () => {
    const tree = mount([PERRO, OTHERS[0]])();
    expect(text(question(tree)?.props.children)).toBe('dog');
    expect(sorted(trayLabels(tree))).toEqual([
      ...['Letter e', 'Letter o', 'Letter p', 'Letter r', 'Letter r'],
    ]);
  });

  // plan step 1 "the word stays hidden before Check: for front "perro", back "dog", the
  // `data-focus="question"` element reads "dog", the screen text has no "perro", and no "Back to
  // front" label shows"
  it('the word stays hidden before Check', () => {
    const tree = mount([PERRO, OTHERS[0]])();
    expect(text(question(tree)?.props.children)).toBe('dog');
    expect(text(tree)).not.toContain('perro');
    expect(text(tree)).not.toContain('Back to front');
  });

  // plan step 1 "a right spelling saves `right`"; 13.1 note "a right Spell the word saves `right`
  // (Good)"
  it('a right spelling, Check, then Next saves right', async () => {
    const render = mount([PERRO, OTHERS[0]]);
    build(render, 'perro');
    expect(text(await tap(render, 'Check'))).toContain('Correct!');
    await tap(render, 'Next');
    expect(saved()).toEqual([['front:perro', 'right']]);
  });

  // plan step 1 "a wrong one `wrong` and the miss quotes the front"
  it('a wrong spelling saves wrong, and the miss quotes the word', async () => {
    const render = mount([PERRO, OTHERS[0]]);
    build(render, 'oprer');
    const after = text(await tap(render, 'Check'));
    expect(after).toContain('Not quite — the answer is perro');
    expect(after).not.toContain('the answer is dog');
    await tap(render, 'Next');
    expect(saved()).toEqual([['front:perro', 'wrong']]);
  });

  // (Focus waits for all five letters of "perro": M13 13.5 moved this through Round, to
  // tile-focus.acceptance.test.tsx, as the step now records the dealt puzzle's tile count.)

  // D10; plan step 1 re-pin of grade-good: a reverse Build card "plays choice and saves
  // `recognised`"
  it('a back-to-front Build card plays Multiple choice, and a right pick saves recognised', async () => {
    const render = mount([reverseOf(PERRO), OTHERS[0]]);
    const all = elements(render());
    expect(all.some((el) => classes(el).includes('unscramble'))).toBe(false);
    const choice = all.find((el) => classes(el).includes('choice'));
    expect(choice, 'a Multiple choice question').toBeDefined();
    button(choice, 'perro')!.props.onClick?.();
    await tap(render, 'Next');
    expect(saved()).toEqual([['rev:front:perro', 'recognised']]);
  });

  // plan step 1 test list "(and a reverse card with a suiting example too)"
  it('a back-to-front Build card with a suiting example plays Multiple choice', () => {
    const all = elements(mount([reverseOf(word('perro', 'dog', EXAMPLE)), OTHERS[0]])());
    expect(all.some((el) => classes(el).includes('choice'))).toBe(true);
    expect(all.some((el) => classes(el).includes('unscramble'))).toBe(false);
  });

  // Guard (passes on base): plan step 1 "Sentence builder unchanged (front, then meaning)"
  // M13 13.5: at Recall (stored hint), with an example that doesn't hold the word, so only
  // Sentence builder fits (not Fill the gap).
  it('Sentence builder still shows the word, then its meaning, with word tiles', () => {
    const tree = mount([word('perro', 'dog', 'Mi perrito come mucho.'), OTHERS[0]], 'hint')();
    expect(text(question(tree)?.props.children)).toBe('perro');
    expect(text(tree)).toContain('dog');
    expect(sorted(trayLabels(tree))).toEqual([
      'Word Mi',
      'Word come',
      'Word mucho',
      'Word perrito',
    ]);
  });
});
