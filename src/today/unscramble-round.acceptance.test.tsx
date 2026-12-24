import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, roundFocus, type Step } from './Round';
import type { Session, Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 3 (Round plays unscramble) and step 2's Next card line. request.md Gate 0
// Q3 "Tap tiles into the slots … Check appears once every slot is filled, and you get one check.
// Right counts as known but hard. Wrong counts as a miss: the answer is shown and the word is
// asked again at the end"; roadmap M9 "unscramble … count[s] as known but hard (`recognised`…)".
// Plan step 3: right → `recognised` (13.1, M13 design Build = Good: now `right`), wrong → `wrong`; focus to [data-focus="tile"] while building,
// [data-focus="check"] when full, Next after the check. Harness: hint-round.acceptance.test.tsx.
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

const BACKS = ['perro', 'gatos', 'casa', 'mesa', 'libro'];
const CARDS: StoredCard[] = BACKS.map((back, i) => ({
  ...{ key: `k${i}`, front: `word k${i}`, back },
  ...{ tags: [], archived: false, createdAt: 1 },
}));
const mount = (games: { stages: Stage[] } | { live: StoredCard[]; game: string }) => {
  const day: DayRecord = { day: '2026-12-24', reviews: ['k0', 'k1'], newCards: [], answered: {} };
  const props = { ...games, day, pool: BACKS, onExit: () => {} };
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
const unscramble = () => mount({ live: CARDS.slice(0, 2), game: 'unscramble' });
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
/** Taps a tray tile for each letter of `word`, in order (a placed tile is disabled). */
const build = (render: Render, word: string) => {
  for (const letter of word) {
    const tile = elements(render()).find(
      (el) => el.props['aria-label'] === `Letter ${letter}` && !el.props.disabled,
    );
    expect(tile, `a tile for ${letter}`).toBeDefined();
    (tile!.props.onClick as () => void)();
  }
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => vi.mocked(recordAnswer).mockClear());

// M13 13.4: Spell the word deals the front ("word k0": letters w o r d k 0, the space placed) and
// asks the back; these built the back before.
describe('playing unscramble in a round (plan step 3; Gate 0 Q3)', () => {
  it('shows Check only once every slot is filled', () => {
    const render = unscramble();
    expect(button(build(render, 'wordk'), 'Check')).toBeUndefined();
    expect(button(build(render, '0'), 'Check')).toBeDefined();
  });

  it('a right build, Check, then Next saves right (known; 13.1, was recognised)', async () => {
    const render = unscramble();
    build(render, 'wordk0');
    expect(text(await tap(render, 'Check'))).toContain('Correct!');
    await tap(render, 'Next');
    expect(saved()).toEqual([['k0', 'right']]);
  });

  it('a wrong build saves wrong, shows the answer, and asks again at the end', async () => {
    const render = unscramble();
    build(render, 'drowk0');
    expect(text(await tap(render, 'Check'))).toContain('Not quite — the answer is word k0');
    await tap(render, 'Next');
    build(render, 'wordk1');
    await tap(render, 'Check');
    const again = elements(await tap(render, 'Next'));
    expect(saved()).toEqual([
      ['k0', 'wrong'],
      ['k1', 'right'], // 13.1: a right build is Good
    ]);
    const front = again.find((el) => el.props['data-focus'] === 'question')!;
    expect(text(front.props.children)).toBe('perro');
    expect(again.some((el) => el.props['aria-label'] === 'Letter w')).toBe(true);
  });
});

// plan step 2: NextStageCard "Next: Unscramble" and STAGE_LINES "Tap the letters into order."
it('the Next card before an unscramble stage names it and says what it asks', async () => {
  const render = mount({
    stages: [
      { game: 'choice', cards: [CARDS[0]], intro: false },
      { game: 'unscramble', cards: [CARDS[1]], intro: false } as unknown as Stage,
    ],
  });
  button(
    elements(render()).find((el) => classes(el).includes('choice')),
    'perro',
  )!.props.onClick?.();
  const card = elements(await tap(render, 'Next')).find((el) => classes(el).includes('stage-card'));
  // M13 13.4: shown as Spell the word.
  expect(text(card)).toContain('Next: Spell the word');
  expect(text(card)).toContain('Tap the letters to spell the word.');
});

// Review round 1: an edit mid-round (say, after a wrong check) doesn't rebuild the stages, so Round
// itself plays a front that makes no puzzle as multiple choice; with no letters it would stick.
// M13 13.4: the front, as Spell the word deals it (was the back).
it.each(['aa', '🐶'])('plays a front that makes no puzzle (%j) as multiple choice', (front) => {
  const render = mount({ live: [{ ...CARDS[0], front }, CARDS[1]], game: 'unscramble' });
  const all = elements(render());
  expect(all.some((el) => classes(el).includes('choice'))).toBe(true);
  expect(all.some((el) => classes(el).includes('unscramble'))).toBe(false);
});

// M13 13.5: the step records the dealt puzzle's tile count ("dog": 3), which focus compares with;
// that Round counts the dealt puzzle is in tile-focus.acceptance.test.tsx.
describe('roundFocus while building (plan step 3 "Focus")', () => {
  const dog: StoredCard = { ...CARDS[0], key: 'dog', front: 'dog' }; // M13 13.4: the front is dealt
  const session = { pending: [{ card: dog, reask: false, game: 'unscramble' }], missed: 0 };
  const focus = (built: object) =>
    roundFocus(
      session as Session,
      { revealed: false, built: { tileCount: 3, ...built } } as Step,
      undefined,
    );

  it('targets the tiles left while building, moving on each tap', () => {
    const [one, two] = [focus({ placed: [0] }), focus({ placed: [0, 1] })];
    expect([one.selector, two.selector]).toEqual(['[data-focus="tile"]', '[data-focus="tile"]']);
    expect(one.key).not.toBe(two.key);
  });

  it('targets Check when every slot is filled, then Next after the check', () => {
    expect(focus({ placed: [0, 1, 2] }).selector).toBe('[data-focus="check"]');
    expect(focus({ placed: [0, 1, 2], result: 'wrong' }).selector).toBe('[data-focus="next"]');
  });
});
