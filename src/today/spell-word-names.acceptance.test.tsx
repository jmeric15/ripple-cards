import type { ComponentChildren } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { JourneyScreen } from '../progress/JourneyScreen';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements as markupOf, props, shown, stripVisuallyHidden } from './fixtures';
import { Round } from './Round';
import { GAME_NAMES, GAME_SHORT_NAMES, STAGE_LINES } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 13.4 plan step 2 ("Shown as "Spell the word" / "Spell""). Milestone plan 13.4:
// "Shown "Spell the word" / "Spell"; internal id stays `unscramble`." Plan step 2: "GAME_NAMES
// 'Spell the word', GAME_SHORT_NAMES 'Spell', STAGE_LINES 'Tap the letters to spell the word.';
// Journey's Build note "Spell the word or Sentence builder"" and "Tests: the Next card reads "Next:
// Spell the word", a row lists "Spell", Journey's Build line." Round harness copied from
// unscramble-round.acceptance.test.tsx (Round under a preact/hooks stand-in).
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

const WORDS = { perro: 'dog', gato: 'cat', casa: 'house', mesa: 'table', libro: 'book' };
const CARDS: StoredCard[] = Object.entries(WORDS).map(([front, back]) => ({
  ...{ key: `front:${front}`, front, back },
  ...{ tags: [], archived: false, createdAt: 1 },
}));

describe('the names shown (plan step 2)', () => {
  // plan step 2 "GAME_NAMES 'Spell the word', GAME_SHORT_NAMES 'Spell', STAGE_LINES 'Tap the letters
  // to spell the word.'"
  it('Spell the word, short "Spell", and its line', () => {
    expect([GAME_NAMES.unscramble, GAME_SHORT_NAMES.unscramble, STAGE_LINES.unscramble]).toEqual([
      ...['Spell the word', 'Spell'],
      'Tap the letters to spell the word.',
    ]);
  });

  // Guard (passes on base): milestone plan 13.4 "internal id stays `unscramble`"
  it('keeps the internal id unscramble', () => {
    expect(Object.keys(GAME_NAMES)).toContain('unscramble');
    expect(Object.keys(GAME_SHORT_NAMES)).toContain('unscramble');
  });
});

const mount = (stages: Stage[]) => {
  const day: DayRecord = {
    ...{ day: '2026-12-24', reviews: CARDS.map((card) => card.key) },
    ...{ newCards: [], answered: {} },
  };
  const props = { stages, day, pool: CARDS.map((card) => card.back), onExit: () => {} };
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

describe('in a round (plan step 2)', () => {
  // plan step 2 "the Next card reads "Next: Spell the word""; STAGE_LINES "what each game asks: the
  // Next card shows it, and the puzzle view its own" (rounds.ts)
  it('the Next card reads "Next: Spell the word", and the puzzle says what it asks', async () => {
    const render = mount([
      { game: 'choice', cards: [CARDS[1]], intro: false },
      { game: 'unscramble', cards: [CARDS[0]], intro: false },
    ] as unknown as Stage[]);
    const choice = elements(render()).find((el) => classes(el).includes('choice'));
    button(choice, 'cat')!.props.onClick?.();
    const card = elements(await tap(render, 'Next')).find((el) =>
      classes(el).includes('stage-card'),
    );
    expect(text(card)).toContain('Next: Spell the word');
    expect(text(card)).toContain('Tap the letters to spell the word.');
    const puzzle = text(await tap(render, 'Start'));
    expect(puzzle).toContain('Tap the letters to spell the word.');
    expect(puzzle).not.toContain('Unscramble');
  });
});

describe("Today's row (plan step 2)", () => {
  // plan step 2 "a row lists "Spell""; row-names: rows list short names "Choice · Typing"
  it('a round with Build words lists "Choice · Spell"', () => {
    const day: DayRecord = {
      ...{ day: '2026-03-10', reviews: CARDS.slice(0, 4).map((card) => card.key), newCards: [] },
      games: {
        ...{ 'front:perro': 'choice', 'front:gato': 'choice' },
        ...{ 'front:casa': 'unscramble', 'front:mesa': 'unscramble' },
      },
      answered: {},
    };
    const state: TodayState = { status: 'ready', day, cards: CARDS, streak: 0 };
    const metas = markupOf(renderToString(<TodayView {...props(state)} />), 'round-row__meta');
    // Level practice LP1b: then Build, whose 2 due cards joined this round (rounds under 4 cards
    // merge), and Recall and Master, grey; as the eye reads them (hidden words left out).
    expect(metas.map((m) => shown(stripVisuallyHidden(m)))).toEqual([
      'Choice · Spell',
      '2 due in Recognise',
      'No words here yet',
      'No words here yet',
    ]);
  });
});

describe('Journey (plan step 2)', () => {
  // plan step 2 "Journey's Build note "Spell the word or Sentence builder""; M13 13.5: Sentence
  // builder moved to Recall, so Build reads "Spell the word" (journey-recall pins the whole note).
  it('Build reads "3 days or more · Spell the word"', () => {
    const page = shown(
      renderToString(<JourneyScreen cards={[]} day={undefined} onBack={() => {}} />),
    );
    expect(page).toContain('3 days or more · Spell the word');
    expect(page).not.toContain('Unscramble');
  });
});
