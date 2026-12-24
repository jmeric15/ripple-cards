import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { Round, roundFocus, type Step } from './Round';
import { todayRounds } from './rounds';
import type { Session, Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 3 (Round + UnscrambleView). request.md:18 "Tap the example sentence's word
// tiles into order … Counts as known but hard"; :54-57 "Shows the front and back; the user taps the
// example's word tiles into order (… copy 'Tap the words into order.'). Right = `recognised` …,
// wrong = `wrong`". Plan: tile labels "Word X" / "Remove X", class `unscramble--words`, the status
// quotes the example and the panel's example line is dropped; v2 F4 roundFocus full check from the
// example; v2 F11 Next card via todayRounds and "Your answer so far: ¿Dónde está"; v2 F1/F5 CSS.
// Harness copied from unscramble-round.acceptance.test.tsx (Round under a preact/hooks stand-in).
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
const EXAMPLE = '¿Dónde está el perro?';
const S: StoredCard = { key: 's', front: 'perro', back: 'dog', example: EXAMPLE, ...base };
const OTHERS: StoredCard[] = ['gato', 'casa', 'mesa', 'libro'].map((back, i) => ({
  ...{ key: `k${i}`, front: `word k${i}`, back, ...base },
}));
const DAY: DayRecord = { day: '2026-12-24', reviews: ['k0', 's'], newCards: [], answered: {} };
const mount = (games: { stages: Stage[] } | { live: StoredCard[]; game: string }) => {
  const props = {
    ...games,
    day: DAY,
    pool: ['dog', 'gato', 'casa', 'mesa', 'libro'],
    onExit: () => {},
  };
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
const sentenceRound = () => mount({ live: [S, OTHERS[0]], game: 'unscramble' });
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
/** Taps a tray tile for each word, in order (a placed tile is disabled). */
const build = (render: Render, words: string[]) => {
  for (const word of words) {
    const tile = elements(render()).find(
      (el) => el.props['aria-label'] === `Word ${word}` && !el.props.disabled,
    );
    expect(tile, `a tile for ${word}`).toBeDefined();
    (tile!.props.onClick as () => void)();
  }
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
const IN_ORDER = ['Dónde', 'está', 'el', 'perro'];

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('a sentence question (plan step 3; request.md:54)', () => {
  it('shows the front as the question, the back under it, and asks to tap the words', () => {
    const els = elements(sentenceRound()());
    const front = els.findIndex((el) => el.props['data-focus'] === 'question');
    expect(text(els[front].props.children)).toBe('perro');
    expect(els.findIndex((el) => text(el.props.children).trim() === 'dog')).toBeGreaterThan(front);
    expect(text(els)).toContain('Tap the words into order.');
    expect(els.some((el) => classes(el).includes('unscramble--words'))).toBe(true);
  });

  it('labels each tray tile "Word …", one per word of the example', () => {
    const labels = elements(sentenceRound()())
      .map((el) => String(el.props['aria-label'] ?? ''))
      .filter((l) => /^(Word|Letter) /.test(l));
    expect(labels.sort()).toEqual(['Word Dónde', 'Word el', 'Word está', 'Word perro']);
  });

  it('labels a placed word "Remove …" and reads the answer so far with its punctuation', () => {
    const els = elements(build(sentenceRound(), ['Dónde', 'está']));
    expect(els.some((el) => el.props['aria-label'] === 'Remove Dónde')).toBe(true);
    const status = els.find((el) => el.props.role === 'status')!;
    expect(text(status.props.children)).toBe('Your answer so far: ¿Dónde está');
  });
});

describe('sentence grading (plan step 3; request.md:18 "known but hard", :56)', () => {
  // 13.1 (M13 design: Sentence builder right = Good) moved right from `recognised` to `right`.
  it('shows Check once every word is placed; right then Next saves right', async () => {
    const render = sentenceRound();
    expect(button(build(render, IN_ORDER.slice(0, 3)), 'Check')).toBeUndefined();
    build(render, IN_ORDER.slice(3));
    expect(text(await tap(render, 'Check'))).toContain('Correct!');
    await tap(render, 'Next');
    expect(saved()).toEqual([['s', 'right']]);
  });

  it('a wrong order saves wrong and quotes the example once', async () => {
    const render = sentenceRound();
    build(render, [...IN_ORDER].reverse());
    const after = text(await tap(render, 'Check'));
    expect(after).toContain(`Not quite — the answer is ${EXAMPLE}`);
    expect(after.split(EXAMPLE)).toHaveLength(2); // the panel's example line is dropped
    await tap(render, 'Next');
    expect(saved()).toEqual([['s', 'wrong']]);
  });
});

// plan v2 F11: dealt by todayRounds, the stage card names the game and says what it asks
it('the Next card before a sentence stage names it and says what it asks', async () => {
  const games = { k0: 'choice', s: 'unscramble' } as const;
  const [round] = todayRounds({ ...DAY, games }, [S, ...OTHERS]);
  const render = mount({ stages: round.stages });
  const choice = elements(render()).find((el) => classes(el).includes('choice'));
  button(choice, 'gato')!.props.onClick?.();
  const card = elements(await tap(render, 'Next')).find((el) => classes(el).includes('stage-card'));
  expect(text(card)).toContain('Next: Sentence builder');
  expect(text(card)).toContain('Tap the words into order.');
});

// plan v2 F4: back "dog" (3 letters) with a 4-word example: the full check counts the words
describe('roundFocus while building a sentence (plan step 3)', () => {
  const dog: StoredCard = { ...S, example: 'Veo un perro grande.' };
  const session = { pending: [{ card: dog, reask: false, game: 'unscramble' }], missed: 0 };
  const focus = (placed: number[]) =>
    roundFocus(session as Session, { revealed: false, built: { placed } } as Step, undefined);
  it('targets a tile at 3 placed and Check at 4', () => {
    expect(focus([0, 1, 2]).selector).toBe('[data-focus="tile"]');
    expect(focus([0, 1, 2, 3]).selector).toBe('[data-focus="check"]');
  });
});

// plan v2 F1, F5: a word tile wraps inside itself at 320 pt; an empty slot stays a 44 px target
describe('word tile CSS (plan step 3)', () => {
  const rules = parse(stylesheets());
  const words = (part: string) => (s: string) =>
    s.includes('.unscramble--words') && s.includes(part);
  const valuesOf = (match: (s: string) => boolean, prop: string) =>
    decls(rules, match)
      .filter(([p]) => p === prop)
      .map(([, v]) => v);
  it.each(['.unscramble__tile', '.unscramble__slot'])('%s in words fits the row', (part) => {
    expect(valuesOf(words(part), 'max-width')).toContain('100%');
    expect(valuesOf(words(part), 'overflow-wrap')).toContain('anywhere');
  });
  it('keeps an empty word slot 44 px wide', () => {
    expect(valuesOf(words('.unscramble__slot'), 'min-width')).toContain('44px');
  });
});
