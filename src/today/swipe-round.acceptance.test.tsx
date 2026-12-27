import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBackup } from '../backup/backupActions';
import { parseBackup } from '../backup/format';
import { reverseOf } from '../cards/reverse';
import type { Schedule } from '../schedule/scheduler';
import type { ReviewGame } from '../schedule/stage';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { askedCard } from './choice';
import { elements as markupOf, props as todayProps, shown as shownText } from './fixtures';
import { stripVisuallyHidden } from './fixtures';
import { Round } from './Round';
import { openCards, roundAt, levelRounds } from './rounds';
import type { Stage } from './session';
import { buttons, byClass, text } from './testVnodes';
import { recordAnswer, type TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M13 13.7c-2 "Swipe plays at Recognise" (plan.md v3 "Tests" behaviours 1–13; each
// test's request.md / milestone-plan line is in acceptance/index.md). request.md:55 (Q5) "the swipe
// words still swipe as the last part of the Recognise round"; :58 (Q6) "about half the Recognise
// words swipe even when their example fits". Harness copied from pick-word-round.acceptance.test.tsx.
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

const DAY = '2026-12-24'; // literal, under TZ=UTC (beforeEach): the draw is seeded by the day key
const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 11, 24, 9);
const MET: Schedule = {
  ...{ due: NOW, lastReview: NOW - 2 * DAY_MS, stability: 2, difficulty: 5, reps: 3, lapses: 0 },
};
type Opts = { deck?: string; fresh?: boolean; archived?: boolean };
const word = (front: string, back: string, example?: string, o: Opts = {}): StoredCard => {
  const deck = o.deck ?? 'Russian';
  return {
    ...{ key: `id:${deck}-${front}`, id: `${deck}-${front}`, front, back, deck, tags: [] },
    ...{ archived: o.archived ?? false, createdAt: 1, ...(example ? { example } : {}) },
    ...(o.fresh ? {} : { schedule: MET }),
  };
};

// Worked example, once by hand (plan step 1: a key draws when seededRandom(`${day}|${key}|swipe`)()
// < 0.5), for 2026-12-24 — draws: собака .062, дом .223, молоко .329, лес .150, сад .268, стол .053,
// rev:…книга .028, rev:…кот .398, мир .473, покой .070, свет .350, вселенная .367; no draw: книга
// .903, кот .633, тишина .991.
const SOBAKA = word('собака', 'dog', 'Моя собака большая.'); // example fits; draws
const DOM = word('дом', 'house', 'Мой дом большой.'); // example fits; draws
const KNIGA = word('книга', 'book', 'Это моя книга.'); // example fits; no draw: Pick the word
const KOT = word('кот', 'cat', 'Я вижу кошку.'); // no gap; no draw: Multiple choice
const MOLOKO = word('молоко', 'milk'); // draws; no example
const LES = word('лес', 'forest'); // draws
const SAD = word('сад', 'garden'); // draws
const STOL = word('стол', 'table', undefined, { fresh: true }); // draws; a new word
const CARDS = [SOBAKA, DOM, KNIGA, KOT, MOLOKO, LES, SAD, STOL];
const [REV_KNIGA, REV_KOT] = [reverseOf(KNIGA), reverseOf(KOT)]; // both keys draw
// Every word shares a meaning with мир, so it alone has no false meaning; the rest have one.
const MIR = word('мир', 'peace; world');
const POKOY = word('покой', 'peace');
const SVET = word('свет', 'world; light');
const VSELENNAYA = word('вселенная', 'universe; world');
const TISHINA = word('тишина', 'peace; quiet');
const PEACE = [MIR, POKOY, SVET, TISHINA, VSELENNAYA];

type Games = Record<string, ReviewGame>;
const ks = (cards: StoredCard[]) => cards.map((card) => card.key);
const games = (game: ReviewGame, ...cards: StoredCard[]): Games =>
  Object.fromEntries(cards.map((card) => [card.key, game]));
const dayOf = (reviews: Games, newCards: string[] = [], more = {}): DayRecord => ({
  ...{ day: DAY, reviews: Object.keys(reviews), newCards, answered: {}, games: reviews },
  ...more,
});
type Ready = Extract<TodayState, { status: 'ready' }>;
const stateOf = (day: DayRecord, cards = CARDS, more: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', day, cards, streak: 0, reverseDecks: ['Russian'], ...more },
});
/** Each stage as "game: its words' fronts" (a back-to-front card "rev:front"; new words "game+new"). */
const stagesOf = (stages: Stage[]) =>
  stages.map((s) => {
    const words = s.cards.map((c) => c.key.replace(/^(rev:)?id:[^-]+-/, '$1')).sort();
    return `${s.game}${s.intro ? '+new' : ''}: ${words.join(' ')}`;
  });
/**
 * Today's first round of reviews' stages, staged as TodayScreen opens it (roundAt over openCards).
 * M14 14.3a-2: new words are their own round, first.
 */
const stagesAt = (day: DayRecord, cards = CARDS, more: Partial<Ready> = {}) => {
  const state = stateOf(day, cards, more);
  const index = levelRounds(day, openCards(state)).findIndex((round) => round.level !== 'new');
  return stagesOf(roundAt(state, index)!.round.stages);
};
const RECOGNISE_MAIN = games('choice', KOT, KNIGA, SOBAKA, DOM, REV_KNIGA);
const LATER = { ...games('unscramble', MOLOKO), ...games('hint', LES), ...games('typing', SAD) };
const MAIN = dayOf({ ...RECOGNISE_MAIN, ...LATER }, [STOL.key]); // Build, Recall, Master; new

// Round, opened from Today.
type Render = () => ComponentChildren;
const todayRound = (state: Ready, reasks?: string[]) => {
  const running = roundAt(state, 0);
  if (!running) throw new Error('no round to run');
  const { round, pool, fronts, words, day } = running;
  const props = { onExit: () => {}, day, stages: round.stages, pool, fronts, words, reasks };
  hooks.slots = [];
  const render: Render = () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof props) => ComponentChildren)(props);
    } finally {
      hooks.owned = false;
    }
  };
  return { fronts, render };
};
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** Taps `label` a moment after it shows (new statements, Start and Next wait out a double tap). */
const tap = async (render: Render, label: string) => {
  const found = buttons(render()).find((b) => text(b.props.children).trim() === label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
};
/** The statement on the card, if any: its word, the meaning shown, and whether that is the word's. */
const statement = (tree: ComponentChildren) => {
  const read = (name: string) => byClass(tree, name).map((el) => text(el.props.children))[0];
  const card = CARDS.find((c) => c.front === read('swipe-card__word'));
  const meaning = read('swipe-card__meaning');
  return card && { card, meaning, truth: meaning === card.back };
};
/** Says every statement right until none shows; each as "word true|false". */
const swipeAll = async (render: Render) => {
  const asked: string[] = [];
  for (let s = statement(render()); s; s = statement(render())) {
    asked.push(`${s.card.front} ${s.truth}`);
    await tap(render, s.truth ? 'True' : 'False');
  }
  return asked;
};
const logged = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2], c[4]]);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.mocked(recordAnswer).mockReset();
  vi.mocked(recordAnswer).mockResolvedValue({ ok: true, undo: {} } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('which Recognise words swipe (plan step 1)', () => {
  it('1. drawn forward Recognise words form a Swipe stage after Pick the word, before Spell the word', () => {
    expect(stagesAt(MAIN)).toEqual([
      ...['choice: rev:книга кот', 'pick: книга', 'swipe: дом собака', 'unscramble: молоко'],
      ...['hint: лес', 'typing: сад'],
    ]); // M14 14.3a-2: one each of Build, Recall and Master join Recognise; стол is New words
  });

  it('2. back-to-front cards stored choice never swipe, though their keys draw', () => {
    const stages = (...cards: StoredCard[]) =>
      stagesAt(dayOf(games('choice', REV_KNIGA, REV_KOT, ...cards)));
    // Counted, the two reverses would lift собака over the minimum of 2: it plays Pick the word.
    expect(stages(SOBAKA)).toEqual(['choice: rev:книга rev:кот', 'pick: собака']);
    expect(stages(SOBAKA, DOM)).toEqual(['choice: rev:книга rev:кот', 'swipe: дом собака']);
  });

  it('3. a drawn word whose every other open word shares a meaning with it plays Multiple choice', () => {
    const day = dayOf(games('choice', MIR, POKOY, SVET, TISHINA));
    expect(stagesAt(day, PEACE)).toEqual(['choice: мир тишина', 'swipe: покой свет']);
  });

  it('4. a lone drawn word plays Pick the word when its example fits, else Multiple choice', () => {
    const stages = (...cards: StoredCard[]) =>
      stagesAt(dayOf(games('choice', ...cards, KNIGA, KOT)));
    expect(stages(SOBAKA)).toEqual(['choice: кот', 'pick: книга собака']);
    expect(stages(MOLOKO)).toEqual(['choice: кот молоко', 'pick: книга']);
    expect(stages(SOBAKA, MOLOKO)).toEqual(['choice: кот', 'pick: книга', 'swipe: молоко собака']);
  });

  it("5. false meanings come from open words only: an archived word's or a paused deck's don't count", () => {
    // свет and вселенная share "world" with each other and with мир and земля; only perro has another.
    const perro = (archived = false) =>
      word('perro', 'dog', undefined, { deck: 'Spanish', archived });
    const world = [SVET, VSELENNAYA, MIR, word('земля', 'earth; world')];
    const day = dayOf(games('choice', SVET, VSELENNAYA));
    const swipe = (cards: StoredCard[], paused: string[] = []) =>
      stagesAt(day, cards, { paused }).find((s) => s.startsWith('swipe'));
    expect(swipe([...world, perro()])).toBe('swipe: вселенная свет');
    expect(swipe([...world, perro(true)])).toBeUndefined();
    expect(swipe([...world, perro()], ['Spanish'])).toBeUndefined();
  });

  it('12. the minimum of 2 counts only words that can swipe: one drawn without a false meaning', () => {
    expect(stagesAt(dayOf(games('choice', MIR, POKOY)), PEACE)).toEqual(['choice: мир покой']);
    expect(stagesAt(dayOf(games('choice', POKOY, SVET)), PEACE)).toEqual(['swipe: покой свет']);
  });
});

describe('over many words (plan step 1; properties, no draw recomputed)', () => {
  const of = (prefix: string, n: number, fresh = false) =>
    Array.from({ length: n }, (_, i) => `${prefix}${i}`).map((front) =>
      word(front, `meaning ${front}`, undefined, { deck: 'Many', fresh }),
    );
  const [RECOGNISE, BUILD, RECALL, MASTER] = [of('r', 200), of('b', 20), of('h', 20), of('t', 20)];
  const NEW = of('n', 8, true);
  const MANY = [...RECOGNISE, ...BUILD, ...RECALL, ...MASTER, ...NEW];
  const LATER = { ...games('unscramble', ...BUILD), ...games('hint', ...RECALL) };
  const reviews = { ...games('choice', ...RECOGNISE), ...LATER, ...games('typing', ...MASTER) };
  const MANY_DAY = dayOf(reviews, ks(NEW));
  const staged = (day: DayRecord) => levelRounds(day, MANY).flatMap((round) => round.stages);
  const swiped = (day: DayRecord) =>
    staged(day).flatMap((s) => (s.game === 'swipe' ? s.cards.map((c) => c.key) : []));

  it('6. Build, Recall and Master reviews and new words never swipe', () => {
    const recognise = new Set(ks(RECOGNISE));
    expect(swiped(MANY_DAY).length).toBeGreaterThan(0);
    expect(swiped(MANY_DAY).filter((key) => !recognise.has(key))).toEqual([]);
  });

  it('7. about half of 200 Recognise words swipe, the same on every call, drawn again another day', () => {
    const today = swiped(MANY_DAY).sort();
    expect(today.length).toBeGreaterThanOrEqual(70);
    expect(today.length).toBeLessThanOrEqual(130);
    expect(swiped(MANY_DAY).sort()).toEqual(today);
    expect(swiped({ ...MANY_DAY, day: '2026-12-25' }).sort()).not.toEqual(today);
  });

  it('13. no card is lost: every review and new word sits in exactly one stage of one round', () => {
    const stages = staged(MANY_DAY);
    expect(stages.some((s) => s.game === 'swipe')).toBe(true);
    const placed = stages.flatMap((s) => s.cards.map((c) => c.key)).sort();
    expect(placed).toEqual([...MANY_DAY.reviews, ...MANY_DAY.newCards].sort());
  });
});

describe('Swipe on Today and in Round (plan step 1)', () => {
  it("8. Today's row names Swipe among the round's games", () => {
    const html = renderToString(<TodayView {...todayProps(stateOf(MAIN))} />);
    // Level practice LP1b: as the eye reads them (hidden words left out).
    const rows = markupOf(html, 'round-row__meta').map((m) => shownText(stripVisuallyHidden(m)));
    // M14 14.3a-2: стол, the one new word, is its own row (Multiple choice, under 4 words)
    // 15.7: the New words row's line in its games' place; 16.8: what's left while the deck runs low
    // Level practice LP1b: then Build, Recall and Master, whose one due card each joined
    // Recognise's round (rounds under 4 cards merge).
    expect(rows).toEqual([
      '7 left in Russian',
      'Choice · Pick the word · Swipe · Spell · Hint · Typing',
      ...Array<string>(3).fill('1 due in Recognise'),
    ]);
  });

  it('9. "Next: Swipe true or false", then each word true and false; both right saves it once, recognised', async () => {
    const { fronts, render } = todayRound(stateOf(dayOf(games('choice', KOT, SOBAKA, DOM))));
    const cat = askedCard(KOT, fronts).back;
    const option = buttons(render()).find((b) => text(b.props.children).trim() === cat);
    option!.props.onClick?.();
    await tap(render, 'Next');
    expect(text(render())).toContain('Next: Swipe true or false');
    await tap(render, 'Start');
    const asked = await swipeAll(render);
    expect(asked.sort()).toEqual(['дом false', 'дом true', 'собака false', 'собака true']);
    const swipeSaves = logged().filter(([key]) => key !== KOT.key);
    expect(swipeSaves.sort()).toEqual([DOM, SOBAKA].map((c) => [c.key, 'recognised', undefined]));
  });

  it('11. after Stop, an answered swipe word still counts: the other swipes, its re-ask too', async () => {
    const day = dayOf(games('choice', SOBAKA, DOM), [], { answered: { [SOBAKA.key]: 'wrong' } });
    expect(stagesAt(day)).toEqual(['swipe: дом собака']);
    const { render } = todayRound(stateOf(day), [SOBAKA.key]);
    const asked = await swipeAll(render);
    expect(asked.map((said) => said.split(' ')[0])).toEqual(['дом', 'дом', 'собака', 'собака']);
    expect(logged()).toEqual([[DOM.key, 'recognised', undefined]]);
  });

  describe('the saved answer (plan step 1; milestone 13.2, 13.7b)', () => {
    beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
    afterEach(async () => {
      const raw = unwrap(await getDb());
      const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
      forceCloseDatabase(raw as never);
      await closed;
      vi.unstubAllGlobals();
    });

    it('10. a false meaning accepted saves wrong with picked (side back), kept by parseBackup in v7', async () => {
      const day = dayOf(games('choice', SOBAKA, DOM));
      const db = await getDb();
      for (const card of CARDS) await db.put('cards', card);
      await db.put('days', day);
      const real = await vi.importActual<typeof import('./todayActions')>('./todayActions');
      vi.mocked(recordAnswer).mockImplementation((dayKey, key, outcome, now, picked) =>
        real.recordAnswer(dayKey, key, outcome, now, picked, [], ['Russian']),
      );
      const { render } = todayRound(stateOf(day));
      let shown = statement(render());
      for (; shown?.truth; shown = statement(render())) await tap(render, 'True');
      expect(shown, 'a false statement').toBeDefined();
      await tap(render, 'True'); // accepts the false meaning
      await vi.waitFor(() => expect(recordAnswer).toHaveBeenCalledTimes(1));
      expect(await vi.mocked(recordAnswer).mock.results[0].value).toMatchObject({ ok: true });
      const parsed = parseBackup(JSON.stringify(await readBackup(NOW)));
      if (!parsed.ok) throw new Error(`backup refused: ${parsed.message}`);
      expect(parsed.backup.version).toBe(8);
      expect(parsed.backup.reviewLog).toEqual([
        expect.objectContaining({
          ...{ cardKey: shown!.card.key, outcome: 'wrong' },
          picked: { side: 'back', text: shown!.meaning },
        }),
      ]);
    });
  });
});
