import type { ComponentChildren } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, withTyped, type Step } from './Round';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, plan step 3 (Round + TypeCardView). request.md:59 "shows the example with the first
// occurrence blanked and the meaning (back) under it" (v3: every occurrence); :60 "the user types
// the front; checked with checkTyped against the front (accents setting, typo rule)"; :61
// "Grading: right `recognised` (Hard), typo `typo`, wrong `wrong`" — 13.1 made right `right` (Good).
// Plan F5: sentence role="img",
// aria-label "<before> blank <after>", data-focus="question", input label "Missing word". F8: I was
// right → typo. STAGE_LINES "Type the missing word in each sentence."
// Harness copied from hint-round.acceptance.test.tsx (Round under a preact/hooks stand-in).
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
const GAP: StoredCard = {
  key: 'g',
  front: 'gato',
  back: 'cat',
  // M13 13.5: 11 words, so it suits Fill the gap only (an example suiting Sentence builder too plays
  // the day's pick).
  example: 'Un gato ve otro gato en la casa de mi amigo.',
  ...base,
};
const OTHERS: StoredCard[] = ['perro', 'casa', 'mesa', 'libro'].map((back, i) => ({
  ...{ key: `k${i}`, front: `word k${i}`, back, ...base },
}));
const mount = (games: { stages: Stage[] } | { live: StoredCard[]; game: string }) => {
  const day: DayRecord = { day: '2026-12-24', reviews: ['g', 'k0'], newCards: [], answered: {} };
  const props = {
    ...games,
    day,
    pool: ['cat', 'perro', 'casa', 'mesa', 'libro'],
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
const gapRound = () => mount({ live: [GAP, OTHERS[0]], game: 'hint' });
type Render = ReturnType<typeof mount>;
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const type = (render: Render, typed: string) => {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
  return render();
};
const tap = async (render: Render, label: string) => {
  button(render(), label)!.props.onClick?.();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
const FRONT_AS_WORD = /(^|[^\p{L}\p{N}])gato($|[^\p{L}\p{N}])/u;

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('a gap question (plan step 3; request.md:59)', () => {
  const all = () => elements(gapRound()());
  it('shows the sentence with blanks, read as "blank", focused as the question', () => {
    const sentence = all().find((el) => el.props['data-focus'] === 'question')!;
    expect(sentence.props.role).toBe('img');
    expect(String(sentence.props['aria-label'])).toMatch(
      /^Un\s+blank\s+ve otro\s+blank\s+en la casa de mi amigo\s*\.$/,
    );
  });

  it('shows the meaning under it and labels the box "Missing word"', () => {
    const els = all();
    const sentence = els.findIndex((el) => el.props['data-focus'] === 'question');
    const meaning = els.findIndex((el) => text(el.props.children).trim() === 'cat');
    expect(meaning).toBeGreaterThan(sentence);
    expect(els.find((el) => el.type === 'input')!.props['aria-label']).toBe('Missing word');
  });

  // plan v3 R2-1: the answer is never on screen or in VoiceOver before answering
  it('holds no word-edged front in its text or attributes before answering', () => {
    const strings = all().flatMap((el) => [
      text(el.props.children),
      ...Object.values(el.props).filter((v): v is string => typeof v === 'string'),
    ]);
    expect(strings.filter((s) => FRONT_AS_WORD.test(s))).toEqual([]);
  });
});

describe('gap grading (plan step 3; request.md:61)', () => {
  it.each([
    ['gato', 'right'], // right: known (13.1: Recall right = Good; was recognised)
    ['gatto', 'wrong'], // a slip counts only against a word of 5+ letters (TYPO_MIN_LENGTH)
    ['cat', 'wrong'], // the meaning is not the answer
  ])('typing %j then Next saves %s', async (typed, outcome) => {
    const render = gapRound();
    type(render, typed);
    await tap(render, 'Next');
    expect(saved()).toEqual([['g', outcome]]);
  });

  it('a slip in a word of 5+ letters saves typo', async () => {
    const perro = {
      ...GAP,
      front: 'perro',
      back: 'dog',
      example: 'El perro come en la casa de mi buen amigo.',
    }; // M13 13.5: gap only
    const render = mount({ live: [perro, OTHERS[0]], game: 'hint' });
    type(render, 'pero');
    await tap(render, 'Next');
    expect(saved()).toEqual([['g', 'typo']]);
  });

  it('a miss quotes the front', () => {
    expect(text(type(gapRound(), 'cat'))).toContain('Not quite — the answer is gato');
  });

  it('"I was right" after a miss saves typo (plan v2 F8)', async () => {
    const render = gapRound();
    type(render, 'zzz');
    await tap(render, 'I was right');
    await tap(render, 'Next');
    expect(saved()).toEqual([['g', 'typo']]);
  });

  // request.md:60 "(accents setting, typo rule)"; plan v2 F9 withTyped(step, text, answer, …)
  it('checks against the given answer with the accents setting', () => {
    const step: Step = { revealed: false };
    expect(withTyped(step, 'cafe', 'café', 1, false).typed?.result).toBe('right');
    expect(withTyped(step, 'cafe', 'café', 1, true).typed?.result).not.toBe('right');
  });
});

it('the Next card before a gap stage names it and says what it asks (plan step 2)', async () => {
  const render = mount({
    stages: [
      { game: 'choice', cards: [OTHERS[0]], intro: false },
      { game: 'gap', cards: [GAP], intro: false } as unknown as Stage,
    ],
  });
  const choice = elements(render()).find((el) => classes(el).includes('choice'));
  button(choice, 'perro')!.props.onClick?.();
  const card = elements(await tap(render, 'Next')).find((el) => classes(el).includes('stage-card'));
  expect(text(card)).toContain('Next: Fill the gap');
  expect(text(card)).toContain('Type the missing word in each sentence.');
});
