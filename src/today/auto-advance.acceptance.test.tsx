import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, readSettings, saveSettings, type Settings } from '../settings/settings';
import { SettingsView } from '../settings/SettingsScreen';
import type { LevelRise } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import {
  ADVANCE_LEVEL_UP_MS,
  ADVANCE_MS,
  AnswerPanel,
  advanceDelay,
  scheduleAdvance,
} from './AnswerPanel';
import { questionFor } from './choice';
import { ChoiceCardView } from './ChoiceCardView';
import { afterEditCancel, RoundView, withPick, type Step } from './Round';
import type { Session } from './session';
import { byClass, buttons, classes, elements, text, type ElementNode } from './testVnodes';
import { TypeCardView } from './TypeCardView';

// Acceptance, PR 6.9 plan Step 1 (setting, pure rule, scheduleAdvance, panel onHold, Round's
// step.held / pick.right, TodayScreen threading). request.md "The user's spec in this run":
//   L1 "a right answer (including a typo) moves on after about 1 s;"
//   L2 "a wrong answer waits for Next;"
//   L3 "a tap on the panel during the pause stops it, so Edit word stays reachable;"
//   L4 "with VoiceOver on, it waits for Next."
// ADVANCE_MS 1200 and ADVANCE_LEVEL_UP_MS 2200 are plan values (Design; r1 C4), not request.md's.
// The setting's default (true), its label and the onHold seam are the plan's (Design; r1 B1, C3; r2 F5).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const CARD: StoredCard = {
  ...{ key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
};
const RISE: LevelRise = { from: 1, to: 2 };
const rule = (o: Partial<Parameters<typeof advanceDelay>[0]>) =>
  advanceDelay({ tone: 'right', levelUp: undefined, on: true, held: false, ...o });

describe('advanceDelay, the pure rule (plan r1 C4)', () => {
  // request.md L1 "about 1 s"; plan Design "ADVANCE_MS = 1200"
  it('ADVANCE_MS is 1200 (plan), about a second (request)', () => {
    expect(ADVANCE_MS).toBe(1200);
    expect(ADVANCE_MS).toBeGreaterThanOrEqual(500);
    expect(ADVANCE_MS).toBeLessThanOrEqual(2000);
  });

  // plan r1 C4 "ADVANCE_LEVEL_UP_MS 2200 when the answer raised a level"
  it('ADVANCE_LEVEL_UP_MS is 2200 (plan)', () => {
    expect(ADVANCE_LEVEL_UP_MS).toBe(2200);
  });

  // request.md L1: a right answer moves on
  it('a right answer with the setting on moves on after ADVANCE_MS', () => {
    expect(rule({})).toBe(1200);
  });

  // plan r1 C4: a level-up gets time to read the chip
  it('a right answer that raised a level waits ADVANCE_LEVEL_UP_MS', () => {
    expect(rule({ levelUp: RISE })).toBe(2200);
  });

  // request.md L2 "a wrong answer waits for Next"
  it.each([undefined, RISE])('a wrong answer never moves on (levelUp %j)', (levelUp) => {
    expect(rule({ tone: 'wrong', levelUp })).toBeUndefined();
  });

  // request.md L3 "a tap on the panel during the pause stops it"
  it('a held panel never moves on', () => {
    expect(rule({ held: true })).toBeUndefined();
    expect(rule({ held: true, levelUp: RISE })).toBeUndefined();
  });

  // request.md L4 (VoiceOver waits) via plan's switch: off → every answer waits
  it.each(['right', 'wrong'] as const)('with the setting off a %s answer waits', (tone) => {
    expect(rule({ tone, on: false })).toBeUndefined();
    expect(rule({ tone, on: false, levelUp: RISE })).toBeUndefined();
  });
});

describe('a typo counts as right for moving on (request.md L1)', () => {
  // The tone the panel shows is the one the rule reads (plan r2 F1).
  const panelTone = (result: 'right' | 'typo' | 'wrong', text: string) => {
    const tree = TypeCardView({
      card: CARD,
      typed: { text, result },
      onSubmit: () => {},
      onNext: () => {},
    });
    const root = byClass(tree, 'answer-panel')[0];
    if (!root) throw new Error('no answer panel');
    return classes(root).includes('answer-panel--wrong') ? ('wrong' as const) : ('right' as const);
  };

  it.each([
    ['right', 'cat', 1200],
    ['typo', 'caat', 1200],
    ['wrong', 'dog', undefined],
  ] as const)('typed %s (%j): delay %j', (result, typed, delay) => {
    expect(rule({ tone: panelTone(result, typed) })).toBe(delay);
  });
});

describe('scheduleAdvance (plan r1 C8, r2 F3)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires once, after the delay and not before', () => {
    const fire = vi.fn();
    scheduleAdvance(1200, fire);
    vi.advanceTimersByTime(1199);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  // request.md L3: a hold (or Next, or leaving) cancels the pause
  it('never fires once cancelled before the delay', () => {
    const fire = vi.fn();
    const cancel = scheduleAdvance(1200, fire);
    vi.advanceTimersByTime(600);
    cancel();
    vi.advanceTimersByTime(10_000);
    expect(fire).not.toHaveBeenCalled();
  });

  it('cancelling after it fired is harmless', () => {
    const fire = vi.fn();
    const cancel = scheduleAdvance(1200, fire);
    vi.advanceTimersByTime(1200);
    expect(() => cancel()).not.toThrow();
    expect(fire).toHaveBeenCalledTimes(1);
  });
});

type Handlers = { onPointerDown?: (e: unknown) => void; onKeyDown?: (e: unknown) => void };
const handlersOf = (root: ElementNode | undefined) => {
  if (!root) throw new Error('no answer panel');
  return root.props as Handlers;
};
const RIGHT = { tone: 'right', status: 'Correct!' } as const;
const WRONG = { tone: 'wrong', status: 'Not quite — the answer is cat' } as const;

describe('AnswerPanel onHold (plan r1 B1, r2 F5)', () => {
  const root = (o: Partial<Parameters<typeof AnswerPanel>[0]>) =>
    byClass(AnswerPanel({ onNext: () => {}, ...o }), 'answer-panel')[0];

  // request.md L3 "a tap on the panel during the pause stops it"
  it.each([
    ['right', RIGHT],
    ['wrong', WRONG],
  ] as const)('a pointerdown on a %s result calls onHold, not onNext', (_, result) => {
    const [onHold, onNext] = [vi.fn(), vi.fn()];
    handlersOf(root({ result, onHold, onNext })).onPointerDown?.({});
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
  });

  // plan r1 B1: keyboard (and VoiceOver/switch control) holds too
  it('a keydown on a result calls onHold', () => {
    const onHold = vi.fn();
    handlersOf(root({ result: RIGHT, onHold })).onKeyDown?.({ key: 'Tab' });
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  // plan r2 F5 "onHold is wired only when the panel shows a result"
  it('before a result, pointerdown and keydown do not call onHold', () => {
    const onHold = vi.fn();
    const h = handlersOf(root({ onHold }));
    h.onPointerDown?.({});
    h.onKeyDown?.({ key: 'Tab' });
    expect(onHold).not.toHaveBeenCalled();
  });

  // request.md L3 "so Edit word stays reachable"
  it('Edit word is still there and calls onEdit', () => {
    const onEdit = vi.fn();
    const edit = buttons(
      AnswerPanel({ result: RIGHT, onNext: () => {}, onEdit, onHold: () => {} }),
    ).find((b) => text(b).trim() === 'Edit word');
    edit?.props.onClick?.();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  // plan Design "No visual countdown"
  it('shows no countdown', () => {
    expect(text(AnswerPanel({ result: RIGHT, onNext: () => {}, onHold: () => {} }))).not.toMatch(
      /\d\s*s\b/,
    );
  });
});

describe('the choice and typing views pass onHold to the panel (plan r1 B1)', () => {
  const panelOf = (tree: Parameters<typeof byClass>[0]) => byClass(tree, 'answer-panel')[0];

  it('choice: a pointerdown on the answered panel calls onHold', () => {
    const onHold = vi.fn();
    const tree = ChoiceCardView({
      ...{ card: CARD, options: ['dog', 'cat', 'owl', 'fox'], answer: 1, picked: 1 },
      ...{ onPick: () => {}, onNext: () => {}, onHold },
    });
    handlersOf(panelOf(tree)).onPointerDown?.({});
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('typing: a pointerdown on the answered panel calls onHold', () => {
    const onHold = vi.fn();
    const tree = TypeCardView({
      ...{ card: CARD, typed: { text: 'caat', result: 'typo' } },
      ...{ onSubmit: () => {}, onNext: () => {}, onHold },
    });
    handlersOf(panelOf(tree)).onPointerDown?.({});
    expect(onHold).toHaveBeenCalledTimes(1);
  });
});

describe('RoundView passes onHold to the answer panel (plan r1 B1)', () => {
  const DAY_KEY = '2026-12-22';
  const POOL = ['cat', 'dog', 'owl', 'fox'];
  const SESSION: Session = { pending: [{ card: CARD, reask: false }], missed: 0 };
  type Props = Parameters<typeof RoundView>[0];
  const props = (o: Partial<Props>): Props => ({
    ...{ session: SESSION, dayKey: DAY_KEY, pool: POOL, game: 'choice', total: 1 },
    started: { at: 0, cards: 0 },
    ...{ step: { revealed: false }, onReveal: () => {}, onPick: () => {} },
    ...{ onSubmit: () => {}, onAnswer: () => {}, onGrade: () => {}, onExit: () => {}, ...o },
  });
  const rightIndex = () => {
    const q = questionFor(CARD, POOL, `${DAY_KEY}|${CARD.key}`, false);
    if (q.kind !== 'choice') throw new Error('expected a choice question');
    return q.answer;
  };

  it('choice: a pointerdown on the answered panel calls onHold, not onAnswer', () => {
    const [onHold, onAnswer] = [vi.fn(), vi.fn()];
    const step: Step = {
      revealed: false,
      pick: { index: rightIndex(), right: true },
      answeredAt: 5,
    };
    const tree = RoundView(props({ step, onHold, onAnswer }));
    handlersOf(byClass(tree, 'answer-panel')[0]).onPointerDown?.({});
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe("Round's step: the pick's outcome and the hold (plan r1 B1, r2 F1/F2)", () => {
  // plan r2 F1 "withPick(step, index, now, right) stores pick: {index, right}"
  it.each([true, false])('withPick records right = %s with the answer time', (right) => {
    expect(withPick({ revealed: false }, 2, 1000, right)).toEqual({
      revealed: false,
      pick: { index: 2, right },
      answeredAt: 1000,
    });
  });

  it('only the first pick counts', () => {
    const first = withPick({ revealed: false }, 2, 1000, true);
    expect(withPick(first, 0, 2000, false)).toEqual(first);
  });

  // plan r1 B1 "kept by afterEditCancel … so Edit word → Cancel doesn't start a new pause"
  it('Cancel in the card form before a save keeps the hold', () => {
    const step: Step = {
      revealed: false,
      pick: { index: 1, right: true },
      answeredAt: 1000,
      held: true,
    };
    const editing = { card: CARD, outcome: 'recognised' as const, at: 1000 };
    expect(afterEditCancel(editing, step).step.held).toBe(true);
  });

  it('Cancel after the card saved asks afresh, with no hold', () => {
    const step: Step = {
      revealed: false,
      pick: { index: 1, right: true },
      answeredAt: 1000,
      held: true,
    };
    const editing = { card: CARD, outcome: 'recognised' as const, at: 1000, saved: true as const };
    expect(afterEditCancel(editing, step).step.held).toBeUndefined();
  });
});

describe('Settings.autoAdvance (plan Design, r1 C3)', () => {
  const KEY = 'ripple.settings';
  const fakeStore = (raw?: string) => {
    const map = new Map<string, string>(raw === undefined ? [] : [[KEY, raw]]);
    return {
      map,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    };
  };

  // request.md L1 (moves on) is the default; plan Design "default true"
  it('is on by default', () => {
    expect(DEFAULT_SETTINGS.autoAdvance).toBe(true);
    expect(readSettings(fakeStore()).autoAdvance).toBe(true);
  });

  // plan Design "Existing stored settings without the field read as on (fixed forward)"
  it('reads settings saved before this PR as on, keeping their other fields', () => {
    const old = '{"newPerDay":3,"accentsMustMatch":true,"sound":true,"welcomed":true}';
    expect(readSettings(fakeStore(old))).toEqual({
      // 15.5b: the old count 3 reads as the 10-minute goal (plan-gate answer 3: 0–4 → 10)
      ...{ dailyGoal: { minutes: 10 }, accentsMustMatch: true, sound: true, welcomed: true },
      autoAdvance: true,
      pausedDecks: [], // M10 8.2b-1
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    });
  });

  // plan Design "validated like sound": a non-boolean reads as the default
  it.each(['false', 0, 'off', null, {}])(
    'reads a stored autoAdvance of %j as on',
    (autoAdvance) => {
      expect(readSettings(fakeStore(JSON.stringify({ autoAdvance }))).autoAdvance).toBe(true);
    },
  );

  it.each([true, false])('reads back a saved autoAdvance of %s', (autoAdvance) => {
    const store = fakeStore();
    const settings: Settings = { ...DEFAULT_SETTINGS, dailyGoal: { minutes: 15 }, autoAdvance };
    saveSettings(settings, store);
    expect(readSettings(store)).toEqual(settings);
  });
});

describe('the "Move on after a right answer" row (plan Design)', () => {
  const LABEL = 'Move on after a right answer';
  const view = (settings: Settings) => {
    const onChange = vi.fn();
    const tree = SettingsView({ settings, onChange, onBack: () => {} });
    const row = byClass(tree, 'settings-row').find((r) => text(r).includes(LABEL));
    const sw = row && elements(row).find((el) => el.props.role === 'switch');
    return { row, sw, onChange };
  };

  it('is a settings row with the label, a VoiceOver hint and a switch', () => {
    const { row, sw } = view(DEFAULT_SETTINGS);
    expect(row).toBeDefined();
    expect(text(row)).toMatch(/VoiceOver/); // request.md L4
    expect(sw).toBeDefined();
  });

  it.each([true, false])('the switch reflects autoAdvance %s', (autoAdvance) => {
    const { sw } = view({ ...DEFAULT_SETTINGS, autoAdvance });
    expect(String(sw?.props['aria-checked'])).toBe(String(autoAdvance));
  });

  it.each([true, false])('a tap from %s flips only autoAdvance', (autoAdvance) => {
    const settings: Settings = {
      ...{ ...DEFAULT_SETTINGS, dailyGoal: { minutes: 20 } },
      ...{ sound: true, autoAdvance },
    };
    const { sw, onChange } = view(settings);
    (sw?.props.onClick as (() => void) | undefined)?.();
    expect(onChange.mock.calls).toEqual([[{ ...settings, autoAdvance: !autoAdvance }]]);
  });
});

// TodayScreen only starts a round after an async load, so (as round-settings.test.ts does) this
// reads the source. plan Design "TodayScreen passes autoAdvance={settings.autoAdvance} to both Rounds".
describe('Today passes autoAdvance to every round (plan Design)', () => {
  const source = readFileSync(new URL('./TodayScreen.tsx', import.meta.url), 'utf8');
  const rounds = source
    .split('<Round\n')
    .slice(1)
    .map((s) => s.slice(0, s.indexOf('/>')));

  // LT2a: Practise weak words and Words you mix up went, leaving the day round and a level's practice.
  it("the day round and a level's practice both get it", () => {
    expect(rounds).toHaveLength(2);
    for (const round of rounds) expect(round).toContain('autoAdvance={settings.autoAdvance}');
  });

  // M7 T2.3a: only a round of the day is named on its result. M14 14.3a-2: the name comes with the
  // round (roundAt's title; level-rows.acceptance). LT2a: the unnamed Practise weak words round went;
  // a level's practice is named by its level (levelPracticeAt), so both rounds pass their title.
  it('names each round by its own title', () => {
    for (const round of rounds) expect(round).toMatch(/title=\{[a-z.]+\.title\}/);
  });
});
