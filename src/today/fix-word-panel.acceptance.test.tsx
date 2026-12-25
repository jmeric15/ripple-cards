import { Fragment, h, type ComponentChildren, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import { decls, parse } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { ChoiceCardView } from './ChoiceCardView';
import { elements as outerHtml, shown as flatText, stylesheets } from './fixtures';
import { Round, RoundView } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';
import { TypeCardView } from './TypeCardView';
import { puzzleFor } from './unscramble';
import { UnscrambleView } from './UnscrambleView';

// Acceptance, 16.1 plan v3 Step 2 (the panel: the note and Fix this word beside Next).
// Sources (abbreviations used below):
// - request.md:25-27 (stuck words; "ok show me mock up then") → design.md:62-63 "After a word's
//   **4th miss** … its answer offers **Fix this word** (opens the edit form: add an example, a hint
//   or a note), with Next beside it (mock-up "6 · A stuck word")"; request.md:34-35 "dark mode
//   designed".
// - ms = ripple-m13-16-plan.md:155-157: 'the miss shows "This is your 4th miss of this word · An
//   example, a hint or a note often makes it stick." and **Fix this word** beside Next (the edit
//   form)'.
// - The mock-up as read (plan.md :13-16; decisions.md "Mock-up read"): the miss's result, then a
//   card bordered in coral holding the two lines, then a row of two equal buttons, **Fix this word**
//   (outlined, left) and **Next** (primary, right).
// - plan = pr-cycle/feat__fix-word/plan.md v3 Step 2 (:40-64), "Tests" (:90-94): names, ids,
//   classes, tokens, and the ordinal ("4th, 5th, … 11th, 12th, 13th, 21st, 22nd, 23rd").
// The leech-panel.acceptance cases (changed for 16.1) cover the note's place and the 3/2-lapse
// edges in a round; this file covers the rest.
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

const STICK = 'An example, a hint or a note often makes it stick.'; // ms:157
const WRONG = { tone: 'wrong', status: 'Not quite — the answer is cat' } as const;
const NOW = Date.UTC(2026, 11, 23, 12);

const buttonTags = (markup: string) =>
  [...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({
    attrs,
    label: flatText(inner),
  }));
const attr = (attrs: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];
const labels = (node: ComponentChildren) => buttons(node).map((b) => text(b.props.children).trim());
const stuckPanel = (stuckMiss: number, o: { onNext?: () => void; onEdit?: () => void } = {}) =>
  renderToString(
    <AnswerPanel
      result={WRONG}
      onNext={o.onNext ?? (() => {})}
      onEdit={o.onEdit ?? (() => {})}
      stuckMiss={stuckMiss}
    />,
  );

describe('AnswerPanel: the note and its row (plan Step 2)', () => {
  // ms:156 "This is your 4th miss of this word"; plan Step 2 (:49-50) the ordinal of stuckMiss
  // ("4th, 5th, … 11th, 12th, 13th, 21st, 22nd, 23rd"); plan "Tests" (:90) adds 101st and 111th.
  // English ordinals: -th for 11–13 of each hundred, else -st/-nd/-rd after 1/2/3.
  it.each([
    [4, '4th'],
    [5, '5th'],
    [10, '10th'],
    [11, '11th'],
    [12, '12th'],
    [13, '13th'],
    [21, '21st'],
    [22, '22nd'],
    [23, '23rd'],
    [101, '101st'],
    [111, '111th'],
    [112, '112th'],
    [113, '113th'],
  ])('miss %i reads "This is your %s miss of this word"', (miss, ordinal) => {
    const [note] = outerHtml(stuckPanel(miss), 'answer-panel__stuck');
    expect(note, 'an .answer-panel__stuck note').toBeDefined();
    expect(flatText(note)).toContain(`This is your ${ordinal} miss of this word`);
    expect(flatText(note)).toContain(STICK);
  });

  // The mock-up: "a row of two equal buttons … Fix this word (outlined, left) and Next (primary,
  // right)"; design.md:63 "with Next beside it"; plan Step 2 (:51-53) one row, answer-panel__actions
  it('Fix this word and Next share one row, Fix this word first', () => {
    const [row] = outerHtml(stuckPanel(4), 'answer-panel__actions');
    expect(row, 'an .answer-panel__actions row').toBeDefined();
    expect(buttonTags(row).map((b) => b.label)).toEqual(['Fix this word', 'Next']);
  });

  // The mock-up "Fix this word (outlined …) and Next (primary …)"; plan Step 2 (:51-53) "btn
  // btn--ghost, the outlined style Edit word uses" and Next "primary, data-focus="next", so focus
  // still lands on Next"
  it('Fix this word is an outlined (ghost) button; Next is the primary one and takes focus', () => {
    const tags = buttonTags(stuckPanel(4));
    const fix = tags.find((b) => b.label === 'Fix this word');
    const next = tags.find((b) => b.label === 'Next');
    expect(attr(fix!.attrs, 'type')).toBe('button');
    expect(attr(fix!.attrs, 'class')?.split(/\s+/)).toEqual(
      expect.arrayContaining(['btn', 'btn--ghost']),
    );
    expect(attr(next!.attrs, 'class')?.split(/\s+/)).toContain('btn');
    expect(attr(next!.attrs, 'class')?.split(/\s+/)).not.toContain('btn--ghost');
    expect(attr(next!.attrs, 'data-focus')).toBe('next');
  });

  // plan Step 2 (:54-55) "Next's aria-describedby adds answer-stuck, so focus on Next reads the
  // result, any level chip (never both: a miss raises nothing) and the note"; plan "Tests" (:91-92)
  it('Next is described by the status, then the note', () => {
    const markup = stuckPanel(4);
    const next = buttonTags(markup).find((b) => b.label === 'Next');
    expect(attr(next!.attrs, 'aria-describedby')?.split(/\s+/)).toEqual([
      'answer-status',
      'answer-stuck',
    ]);
    expect(markup).toMatch(/\bid="answer-status"/);
    expect(markup).toMatch(/\bid="answer-stuck"/);
  });

  // plan Step 2 (:55) "No separate Edit word on that miss: Fix this word is it"; plan "Tests" (:92-93)
  it('shows no Edit word on that miss: Fix this word and Next are the only buttons', () => {
    expect(
      labels(AnswerPanel({ result: WRONG, onNext: () => {}, onEdit: () => {}, stuckMiss: 4 })),
    ).toEqual(['Fix this word', 'Next']);
  });

  // design.md:62-63 Fix this word "opens the edit form"; plan Step 2 (:52) "Fix this word … (onEdit)"
  it('Fix this word calls onEdit and not onNext; Next calls onNext and not onEdit', () => {
    const [onNext, onEdit] = [vi.fn(), vi.fn()];
    const tree = AnswerPanel({ result: WRONG, onNext, onEdit, stuckMiss: 4 });
    const press = (label: string) =>
      buttons(tree)
        .find((b) => text(b.props.children).trim() === label)!
        .props.onClick?.();
    press('Fix this word');
    expect([onEdit.mock.calls.length, onNext.mock.calls.length]).toEqual([1, 0]);
    press('Next');
    expect([onEdit.mock.calls.length, onNext.mock.calls.length]).toEqual([1, 1]);
  });

  // plan Step 2 (:48) the note sits under the result's body, and the panel shows a body only with
  // a result (control: passes at base, guards against a note before an answer)
  it('shows no note and no buttons before an answer', () => {
    const markup = renderToString(
      <AnswerPanel onNext={() => {}} onEdit={() => {}} stuckMiss={4} />,
    );
    expect(markup).not.toContain('miss of this word');
    expect(buttonTags(markup)).toEqual([]);
  });
});

describe('the views pass stuckMiss through (plan Step 2)', () => {
  const CARD: StoredCard = {
    ...{ key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false, createdAt: 1 },
  };
  // plan Step 2 (:41-47): ChoiceCardView, TypeCardView and UnscrambleView pass it (multiple choice
  // and Pick the word, the typing games, Spell the word and Sentence builder: the panels with
  // Edit word)
  const views: [string, () => ComponentChildren][] = [
    [
      'ChoiceCardView (a wrong pick)',
      () => (
        <ChoiceCardView
          card={CARD}
          options={['dog', 'cat', 'owl', 'fox']}
          answer={1}
          picked={0}
          onPick={() => {}}
          onNext={() => {}}
          onEdit={() => {}}
          stuckMiss={4}
        />
      ),
    ],
    [
      'TypeCardView (a typed miss)',
      () => (
        <TypeCardView
          card={CARD}
          typed={{ text: 'dog', result: 'wrong' }}
          onSubmit={() => {}}
          onNext={() => {}}
          onEdit={() => {}}
          onOverrule={() => {}}
          stuckMiss={4}
        />
      ),
    ],
    [
      'UnscrambleView (a wrong build)',
      () => {
        const puzzle = puzzleFor('gato', 'seed');
        return (
          <UnscrambleView
            card={CARD}
            puzzle={puzzle}
            placed={[0, 1, 2, 3]}
            result="wrong"
            onPlace={() => {}}
            onRemove={() => {}}
            onCheck={() => {}}
            onNext={() => {}}
            onEdit={() => {}}
            stuckMiss={4}
          />
        );
      },
    ],
  ];
  it.each(views)('%s shows the note, Fix this word and Next, and no Edit word', (_, view) => {
    const markup = renderToString(h(Fragment, null, view()));
    expect(flatText(markup)).toContain('This is your 4th miss of this word');
    expect(flatText(markup)).toContain(STICK);
    const names = buttonTags(markup).map((b) => b.label);
    expect(names).toContain('Fix this word');
    expect(names).toContain('Next');
    expect(names).not.toContain('Edit word');
  });
});

describe('in a round: the 4th miss, and Fix this word opens the form (plan Step 2)', () => {
  // A round of k0 (lapses as given) then k1; harness: leech-panel / unscramble-round acceptance.
  type Game = 'choice' | 'typing' | 'unscramble';
  const card = (key: string, lapses: number): StoredCard => ({
    ...{
      key,
      front: `word ${key}`,
      back: `meaning ${key}`,
      tags: [],
      archived: false,
      createdAt: 1,
    },
    schedule: { due: NOW, stability: 2, difficulty: 7, reps: lapses + 3, lapses, lastReview: NOW },
  });
  const mount = (game: Game, lapses: number) => {
    const live = [card('k0', lapses), card('k1', 0)];
    const day: DayRecord = { day: '2026-12-23', reviews: ['k0', 'k1'], newCards: [], answered: {} };
    const pool = [...live.map((c) => c.back), ...['k2', 'k3', 'k4'].map((k) => `meaning ${k}`)];
    const props = { day, live, pool, game, onExit: () => {} };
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
  const findVnode = (node: ComponentChildren, type: unknown): VNode | undefined => {
    if (node == null || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) return node.map((n) => findVnode(n, type)).find(Boolean);
    const vnode = node as VNode<{ children?: ComponentChildren }>;
    if (vnode.type === type) return vnode;
    const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
    return walk ? findVnode(vnode.props.children, type) : undefined;
  };
  const flush = async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  };
  const roundView = (render: Render) =>
    findVnode(render(), RoundView) as VNode<{ onSubmit: (s: string) => void }>;
  const shown = (render: Render) =>
    flatText(renderToString(h(RoundView, roundView(render).props as never)));
  const tap = async (render: Render, label: string) => {
    const found = buttons(render()).find((b) => text(b.props.children).trim() === label);
    expect(found, `a "${label}" button`).toBeDefined();
    found!.props.onClick?.();
    await flush();
  };
  /** A wrong answer for k0 in each game: a wrong option, a wrong word, a wrong build. */
  const missK0 = async (render: Render, game: Game) => {
    if (game === 'typing') return roundView(render).props.onSubmit('zzz');
    if (game === 'choice') {
      const choice = elements(render()).find((el) => classes(el).includes('choice'));
      return buttons(choice)
        .find((b) => text(b.props.children) !== 'meaning k0')!
        .props.onClick?.();
    }
    // Spell the word deals the front, "word k0" (unscramble-round.acceptance); "drowk0" is wrong.
    for (const letter of 'drowk0') {
      const tile = elements(render()).find(
        (el) => el.props['aria-label'] === `Letter ${letter}` && !el.props.disabled,
      );
      expect(tile, `a tile for ${letter}`).toBeDefined();
      (tile!.props.onClick as () => void)();
    }
    await tap(render, 'Check');
  };
  const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
  beforeEach(() => vi.mocked(recordAnswer).mockClear());

  // plan "Tests" (:94) "A round (Type, Choice, Unscramble): the 4th miss shows the note"; design.md:62
  it.each<Game>(['unscramble', 'typing', 'choice'])(
    '%s: a miss at 3 stored lapses shows the note, with Fix this word beside Next',
    async (game) => {
      const render = mount(game, 3);
      await missK0(render, game);
      expect(shown(render)).toContain('This is your 4th miss of this word');
      expect(shown(render)).toContain(STICK);
      const names = labels(render());
      expect(names).toEqual(expect.arrayContaining(['Fix this word', 'Next']));
      expect(names).not.toContain('Edit word');
    },
  );

  // plan "Tests" (:94) "Fix this word opens the form"; design.md:62-63 "opens the edit form"; plan
  // Step 3 README "opens the same form as Edit word", whose Save keeps the answer given (README
  // "Edit word … Save keeps the answer you gave"; plan A6): the miss is saved as wrong
  it.each<Game>(['unscramble', 'typing', 'choice'])(
    '%s: Fix this word opens the card form for the word; Save records the miss',
    async (game) => {
      const render = mount(game, 3);
      await missK0(render, game);
      await tap(render, 'Fix this word');
      const form = findVnode(render(), CardFormScreen) as
        VNode<{ card?: StoredCard; onSaved: (c: StoredCard) => Promise<void> }> | undefined;
      expect(form, 'the card form').toBeDefined();
      expect(form!.props.card?.key).toBe('k0');
      expect(recordAnswer).not.toHaveBeenCalled();
      await form!.props.onSaved(card('k0', 3));
      await flush();
      expect(saved()).toEqual([['k0', 'wrong']]);
    },
  );

  // plan A6 "Cancel returns to the held answer" (README "Cancel goes back to the answer panel"):
  // back on the miss, the note and Fix this word are still there
  it('typing: Cancel on the form goes back to the miss, note and all', async () => {
    const render = mount('typing', 3);
    await missK0(render, 'typing');
    await tap(render, 'Fix this word');
    const form = findVnode(render(), CardFormScreen) as VNode<{ onCancel: () => void }>;
    expect(form, 'the card form').toBeDefined();
    form.props.onCancel();
    expect(findVnode(render(), CardFormScreen)).toBeUndefined();
    expect(shown(render)).toContain('This is your 4th miss of this word');
    expect(labels(render())).toContain('Fix this word');
    expect(recordAnswer).not.toHaveBeenCalled();
  });
});

describe('the note and row in app.css (plan Step 2)', () => {
  const rules = parse(stylesheets());
  const on = (match: (selector: string) => boolean) =>
    decls(rules, match).map(([p, v]): [string, string] => [p, v.replace(/\s+/g, ' ')]);

  // The mock-up "a card bordered in coral"; plan Step 2 (:58-59) "--color-surface, --radius-md
  // corners, a 2px --color-primary border: coral, as the mock-up" (dark mode from the tokens,
  // request.md:34-35)
  it('.answer-panel__stuck is a card with a 2px coral (--color-primary) border', () => {
    const stuck = on((s) => s === '.answer-panel__stuck');
    expect(stuck.length, 'an .answer-panel__stuck rule').toBeGreaterThan(0);
    const border = stuck.filter(
      ([p]) => p === 'border' || p === 'border-color' || p === 'border-width',
    );
    const all = border.map(([, v]) => v).join(' ');
    expect(all).toMatch(/var\(--color-primary\)/);
    expect(all).toMatch(/\b2px\b/);
    expect(stuck).toContainEqual(['background', 'var(--color-surface)']);
    expect(stuck).toContainEqual(['border-radius', 'var(--radius-md)']);
  });

  // The mock-up "a row of two equal buttons"; plan Step 2 (:60-64) "display: flex; flex-wrap: wrap;
  // gap: var(--space-3), each button flex: 1 1 9rem", so they sit side by side from 375 pt and stack
  // at 320 pt or with large text (the widths themselves are local checks: checks.md)
  it('.answer-panel__actions is a wrapping flex row whose buttons share one flex basis', () => {
    const row = on((s) => s === '.answer-panel__actions');
    expect(row).toContainEqual(['display', 'flex']);
    expect(row).toContainEqual(['flex-wrap', 'wrap']);
    expect(row.some(([p]) => p === 'gap')).toBe(true);
    const children = on(
      (s) => s.startsWith('.answer-panel__actions ') || s.startsWith('.answer-panel__actions>'),
    );
    expect(children.filter(([p]) => p === 'flex').map(([, v]) => v)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^1 1 \d+(\.\d+)?rem$/)]),
    );
  });

  // plan Step 2 (:56-57) "The old nudge line (`LEECH_NUDGE`, `.answer-panel__leech`) goes"
  it('drops the old .answer-panel__leech rule', () => {
    expect(on((s) => s.includes('answer-panel__leech'))).toEqual([]);
  });
});
