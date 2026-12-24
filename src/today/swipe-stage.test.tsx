import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import { reverseOf } from '../cards/reverse';
import { useFocusOnChange } from '../design/focus';
import { playCue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import type { Stage } from './session';
import { buttons, byClass, elements, text } from './testVnodes';
import { recordAnswer, undoAnswer, type UndoToken } from './todayActions';

// Round's swipe stage (13.7c-1), driven without a DOM: a stand-in for preact/hooks keeps Round's own
// state between calls (as log-picks-matching.acceptance.test.tsx); saves, tones and focus are seams.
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
const TOKEN = {} as UndoToken;
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return {
    ...real,
    recordAnswer: vi.fn(async () => ({ ok: true, undo: TOKEN })),
    undoAnswer: vi.fn(async () => ({ ok: true })),
  };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

const DAY = '2026-12-14';
const START = Date.UTC(2026, 11, 14, 9);
const word = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}`, example: `example ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const WORDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(word);
const [K0, K1, K2, K3] = WORDS;

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
  vi.mocked(undoAnswer).mockClear();
  vi.mocked(playCue).mockClear();
  vi.mocked(useFocusOnChange).mockClear();
  vi.useFakeTimers({ now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

type Games = { live: StoredCard[]; game: 'swipe' } | { stages: Stage[] };
type Mount = { words?: StoredCard[]; answered?: DayRecord['answered']; reasks?: string[] };
const onExit = vi.fn();
/** Round over `games`, false meanings from `words`; each call renders it again. */
function mount(games: Games, { words = WORDS, answered = {}, reasks }: Mount = {}) {
  const day: DayRecord = { day: DAY, reviews: WORDS.map((c) => c.key), newCards: [], answered };
  const props = { ...games, day, pool: words.map((c) => c.back), words, reasks, onExit };
  const all = { ...props, sound: true, autoAdvance: false };
  hooks.slots = [];
  onExit.mockClear();
  const render = () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof all) => ComponentChildren)(all);
    } finally {
      hooks.owned = false;
    }
  };
  render(); // opened, and up long enough to take a tap
  vi.advanceTimersByTime(1000);
  return render;
}
type Render = ReturnType<typeof mount>;

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** Past the wait a new statement, Next card or panel has before it takes a tap. */
const wait = () => vi.advanceTimersByTime(1000);
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  found!.props.onClick?.();
  await flush();
  return render();
};
/** The statement on the card: its word and the meaning shown, and whether that is the word's. */
function statement(tree: ComponentChildren) {
  const [front] = byClass(tree, 'swipe-card__word').map((el) => text(el.props.children));
  const [meaning] = byClass(tree, 'swipe-card__meaning').map((el) => text(el.props.children));
  if (front === undefined) return undefined;
  const truth = meaning === `meaning ${front.replace('word ', '')}`;
  return { front, meaning, truth, key: front.replace('word ', '') };
}
/** Says the right (or wrong) thing to the statement shown, then waits out the next one's guard. */
async function say(render: Render, right: boolean) {
  const shown = statement(render());
  expect(shown, 'a statement').toBeDefined();
  const tree = await tap(render, shown!.truth === right ? 'True' : 'False');
  wait();
  return { shown: shown!, tree };
}
const saves = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2], c[4]]);
const savedAt = () => vi.mocked(recordAnswer).mock.calls.map((c) => c[3]);
/** Submits `typed` in the typing question shown. */
function typeIn(render: Render, typed: string) {
  const form = elements(render()).find((el) => el.type === 'form')!;
  const input = { value: typed, blur: () => {} };
  (form.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
}
const done = (tree: ComponentChildren) => byClass(tree, 'round-result__title').length > 0;
const status = (tree: ComponentChildren) =>
  elements(tree)
    .filter((el) => el.props.role === 'status')
    .map((el) => text(el.props.children))
    .join('|');
const TWO: Games = { live: [K0, K1], game: 'swipe' };

describe('a swipe stage in Round', () => {
  it('asks each word true and false, and saves Hard once both are right', async () => {
    const render = mount(TWO, { words: [K0, K1] }); // under 4 meanings: still swiped, no flip cards
    const title = elements(render()).find((el) => el.type === 'h3')!;
    expect(title.props['data-focus']).toBe('question');
    expect(status(render())).toBe(''); // mounted empty, so VoiceOver reads it as it fills in
    const asked: string[] = [];
    for (let n = 0; n < 4; n += 1) {
      const { shown, tree } = await say(render, true);
      asked.push(`${shown.key} ${shown.truth}`);
      const said = shown.truth ? 'means' : "doesn't mean";
      if (n < 3) expect(status(tree)).toBe(`Right — ${shown.front} ${said} ${shown.meaning}`);
      // Saved once a word's second statement is answered, never at its first; the last goes to Round done.
      const twice = asked.map((a) => a.split(' ')[0]).filter((k, i, all) => all.indexOf(k) !== i);
      expect(saves().map(([key]) => key)).toEqual(twice);
    }
    expect(asked.sort()).toEqual(['k0 false', 'k0 true', 'k1 false', 'k1 true']);
    expect(saves().sort()).toEqual([
      ['k0', 'recognised', undefined],
      ['k1', 'recognised', undefined],
    ]);
    expect(vi.mocked(playCue).mock.calls.map(([cue]) => cue)).toEqual([
      ...['right', 'right', 'right', 'right'],
      'done',
    ]);
    expect(done(render())).toBe(true);
  });

  it('saves a false meaning accepted as Again with what was picked', async () => {
    const render = mount(TWO);
    while (statement(render())!.truth) await say(render, true);
    const { shown } = await say(render, false); // True to a false meaning
    expect(saves().at(-1)).toEqual([shown.key, 'wrong', { side: 'back', text: shown.meaning }]);
    expect(vi.mocked(playCue).mock.calls.at(-1)).toEqual(['wrong', expect.anything()]);
  });

  it('saves a true meaning rejected as Again, with nothing picked', async () => {
    const render = mount(TWO);
    while (!statement(render())!.truth) await say(render, true);
    const { shown } = await say(render, false); // False to the word's own meaning
    expect(saves().at(-1)).toEqual([shown.key, 'wrong', undefined]);
  });

  it('holds a miss until Next: the meaning shown, no True or False, nothing more saved', async () => {
    const render = mount(TWO);
    const { shown, tree } = await say(render, false);
    const line = `Not quite — word ${shown.key} means meaning ${shown.key}`;
    expect(status(tree)).toContain(line);
    expect(text(byClass(tree, 'answer-panel__status')[0].props.children)).toContain(line);
    expect(text(tree)).toContain(`${shown.front} means ${shown.meaning}`); // the statement missed
    expect(text(tree)).toContain(`example ${shown.key}`);
    expect(button(tree, 'True')).toBeUndefined();
    expect(button(tree, 'False')).toBeUndefined();
    expect(button(tree, 'Edit word')).toBeUndefined();
    expect(saves()).toHaveLength(1);
    const after = await tap(render, 'Next');
    expect(statement(after)).toBeDefined();
    expect(button(after, 'True')).toBeDefined();
    expect(status(after)).toBe(''); // emptied, so the same miss again would be read out
  });

  it('asks a missed word once more after the first pass, saving nothing more', async () => {
    const render = mount(TWO);
    const stageKey = () => byClass(render(), 'round-stage')[0].key;
    const keys = [stageKey()];
    const { shown: missed } = await say(render, false);
    await tap(render, 'Next');
    wait();
    const asked: string[] = [];
    while (!done(render())) {
      keys.push(stageKey());
      asked.push((await say(render, true)).shown.key);
    }
    // The miss moves the session's head mid-stage, yet the stage, and its status line, stay mounted.
    expect(new Set(keys).size).toBe(1);
    // The other word's pair (or what is left of it), then the missed word's pair again, at the end.
    expect(asked.slice(-2)).toEqual([missed.key, missed.key]);
    const missedSaves = saves().filter(([key]) => key === missed.key);
    expect(missedSaves.map(([, outcome]) => outcome)).toEqual(['wrong']);
  });

  it('a miss on the last statement still waits for Next before Round done', async () => {
    const render = mount({ live: [K0], game: 'swipe' });
    await say(render, true);
    const { tree } = await say(render, false);
    expect(done(tree)).toBe(false);
    await tap(render, 'Next');
    wait();
    await say(render, true);
    vi.mocked(playCue).mockClear();
    const { tree: last } = await say(render, false); // missed again: a re-ask, saved never
    expect(done(last)).toBe(false);
    expect(vi.mocked(playCue).mock.calls.map(([cue]) => cue)).toEqual(['wrong']);
    const end = await tap(render, 'Next');
    expect(done(end)).toBe(true);
    await tap(render, 'Back to today'); // a double tap on Next: Round done's Back waits it out
    expect(onExit).not.toHaveBeenCalled();
    expect(vi.mocked(playCue).mock.calls.map(([cue]) => cue)).toEqual(['wrong', 'done']);
    expect(saves().map(([key, outcome]) => [key, outcome])).toEqual([['k0', 'wrong']]);
  });

  it('keeps a failed miss on screen and retries its save on Next, at the answer’s time', async () => {
    const render = mount(TWO);
    while (statement(render())!.truth) await say(render, true);
    vi.mocked(recordAnswer).mockResolvedValueOnce({ ok: false, message: 'Disk full' });
    const answeredAt = Date.now();
    const { shown, tree } = await say(render, false);
    expect(text(tree)).toContain('Disk full');
    expect(button(tree, 'True')).toBeUndefined();
    vi.advanceTimersByTime(24 * 60 * 60 * 1000); // Next a day later
    const after = await tap(render, 'Next');
    const retry = [shown.key, 'wrong', { side: 'back', text: shown.meaning }];
    expect(saves().slice(-2)).toEqual([retry, retry]);
    expect(savedAt().slice(-2)).toEqual([answeredAt, answeredAt]);
    expect(statement(after)).toBeDefined();
    expect(text(after)).not.toContain('Disk full');
  });

  it('keeps a right statement whose save failed, to be answered again', async () => {
    const render = mount(TWO);
    const { shown: first } = await say(render, true);
    vi.mocked(recordAnswer).mockClear();
    while (statement(render())!.key !== first.key) await say(render, true);
    const twin = statement(render());
    vi.mocked(recordAnswer).mockResolvedValueOnce({ ok: false, message: 'Disk full' });
    const { tree } = await say(render, true);
    expect(text(tree)).toContain('Disk full');
    expect(statement(tree)).toEqual(twin);
    await say(render, true);
    expect(saves().filter(([key]) => key === first.key)).toEqual(
      [0, 1].map(() => [first.key, 'recognised', undefined]),
    );
  });

  it('a resumed day asks a kept re-ask’s pair and saves nothing for it', async () => {
    const render = mount(TWO, { answered: { k0: 'wrong' }, reasks: ['k0'] });
    const asked: string[] = [];
    while (!done(render())) asked.push((await say(render, true)).shown.key);
    expect(asked).toEqual(['k1', 'k1', 'k0', 'k0']);
    expect(saves()).toEqual([['k1', 'recognised', undefined]]);
  });

  it('Stop on a held miss keeps that word to ask again; Stop otherwise keeps none', async () => {
    const render = mount(TWO);
    await tap(render, 'Stop');
    expect(onExit).toHaveBeenLastCalledWith([]);
    const { shown } = await say(render, false);
    await tap(render, 'Stop');
    expect(onExit).toHaveBeenLastCalledWith([shown.key]);
  });
});

describe('a swipe stage between other stages', () => {
  const choiceRight = async (render: Render) => {
    const answer = buttons(render()).find((b) => text(b.props.children) === K0.back);
    answer!.props.onClick?.();
    await tap(render, 'Next');
    wait();
  };
  const STAGED: Games = {
    stages: [
      { game: 'choice', cards: [K0] },
      { game: 'swipe', cards: [K1, K2] },
      { game: 'typing', cards: [K3] },
    ],
  };

  it('plays Multiple choice, the swipe stage, then Typing, each behind its Next card', async () => {
    const render = mount(STAGED);
    await choiceRight(render);
    expect(text(render())).toContain('Next: Swipe true or false');
    await tap(render, 'Start');
    wait();
    for (let shown = statement(render()); shown; shown = statement(render())) {
      await tap(render, shown.truth ? 'True' : 'False'); // the last without waiting after it
      if (statement(render())) wait();
    }
    // A double tap on the last statement lands on Start: Typing's Next card waits it out.
    expect(text(await tap(render, 'Start'))).toContain('Next: Typing');
    wait();
    await tap(render, 'Start');
    typeIn(render, K3.back);
    await tap(render, 'Next');
    const saved = saves().map(([key, outcome]) => `${key} ${outcome}`);
    expect(saved[0]).toBe('k0 recognised');
    expect(saved.slice(1, 3).sort()).toEqual(['k1 recognised', 'k2 recognised']);
    expect(saved.slice(3)).toEqual(['k3 right']);
    expect(done(render())).toBe(true);
  });

  it('Undo before the first swipe goes back to Multiple choice; after a swipe there is none', async () => {
    const render = mount(STAGED);
    await choiceRight(render);
    await tap(render, 'Start');
    wait();
    const first = statement(render());
    expect(button(render(), 'Undo')).toBeDefined();
    await tap(render, 'Undo');
    expect(vi.mocked(undoAnswer)).toHaveBeenCalledTimes(1);
    expect(buttons(render()).some((b) => text(b.props.children) === K0.back)).toBe(true);
    await choiceRight(render);
    await tap(render, 'Start');
    wait();
    expect(statement(render())).toEqual(first); // the stage replays from its start
    const { tree } = await say(render, true);
    expect(button(tree, 'Undo')).toBeUndefined();
  });

  it('a double tap answers once: after a right answer, after Start, after Next, and on Next', async () => {
    const render = mount(STAGED);
    await choiceRight(render);
    // Start, then True at once: the first statement isn't answered unread.
    const first = statement(await tap(render, 'Start'));
    expect(statement(await tap(render, 'True'))).toEqual(first);
    wait();
    // A right first statement saves nothing; a second tap on the next card, clock unmoved, does nothing.
    const right = first!.truth ? 'True' : 'False';
    const second = statement(await tap(render, right));
    expect(second).not.toEqual(first);
    expect(statement(await tap(render, 'True'))).toEqual(second);
    expect(statement(await tap(render, 'False'))).toEqual(second);
    expect(saves()).toHaveLength(1); // Multiple choice's only
    wait();
    // A miss, then Next at once: the panel stays.
    const miss = await tap(render, second!.truth ? 'False' : 'True');
    expect(button(miss, 'Next')).toBeDefined();
    expect(button(await tap(render, 'Next'), 'Next')).toBeDefined();
    wait();
    // Next, then a tap at once: the statement after it waits.
    const next = statement(await tap(render, 'Next'));
    expect(statement(await tap(render, 'True'))).toEqual(next);
    expect(saves()).toHaveLength(2);
  });

  it('moves focus to each statement, to Next while a miss waits, and back after Next', async () => {
    const render = mount({ live: [K0, K1], game: 'swipe' });
    const focus = () => vi.mocked(useFocusOnChange).mock.calls.at(-1)!.slice(1);
    render();
    const start = focus();
    expect(start[1]).toBe('[data-focus="question"]');
    await say(render, true);
    const second = focus();
    expect(second[0]).not.toBe(start[0]);
    expect(second[1]).toBe('[data-focus="question"]');
    await say(render, false);
    expect(focus()[1]).toBe('[data-focus="next"]');
    await tap(render, 'Next');
    const after = focus();
    expect(after[1]).toBe('[data-focus="question"]');
    expect(new Set([start[0], second[0], after[0]]).size).toBe(3);
  });

  it('Edit word on the reverse card re-keys its word in the swipe stage', async () => {
    const edited = { ...K1, key: 'k1b', front: 'word k1b', back: 'meaning k1b' };
    const render = mount({
      stages: [
        { game: 'typing', cards: [reverseOf(K1)] },
        { game: 'swipe', cards: [K1, K2] },
      ],
    });
    typeIn(render, K1.front); // right: the panel waits (auto-advance off)
    await tap(render, 'Edit word');
    const cardForm = findVnode(render(), CardFormScreen);
    await (cardForm.props.onSaved as (card: StoredCard, from: string) => Promise<void>)(
      edited,
      'k1',
    );
    await flush();
    wait();
    await tap(render, 'Start');
    wait();
    const asked: string[] = [];
    while (statement(render())) asked.push((await say(render, true)).shown.front);
    expect(asked.filter((front) => front.startsWith('word k1'))).toEqual(['word k1b', 'word k1b']);
    expect(saves().map(([key, outcome]) => `${key} ${outcome}`)).toEqual(
      expect.arrayContaining(['rev:k1b right', 'k1b recognised']),
    );
    expect(saves().some(([key]) => key === 'k1')).toBe(false);
  });
});

/** The first vnode of component `type` in `tree`, without rendering any component. */
function findVnode(tree: ComponentChildren, type: unknown): VNode<Record<string, unknown>> {
  const walk = (node: ComponentChildren): VNode<Record<string, unknown>> | undefined => {
    if (node == null || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) return node.map(walk).find(Boolean);
    const vnode = node as VNode<{ children?: ComponentChildren }>;
    if (vnode.type === type) return vnode as VNode<Record<string, unknown>>;
    return walk(vnode.props.children);
  };
  const found = walk(tree);
  expect(found, 'the component').toBeDefined();
  return found!;
}
