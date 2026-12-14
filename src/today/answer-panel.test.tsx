import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse, values } from '../design/testReading';
import { palette } from '../design/tokens';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';
import { elements, shown, stylesheets } from './fixtures';
import { buttons, text } from './testVnodes';
import { TypeCardView } from './TypeCardView';

// Acceptance for PR 10 Step 1 (plan.md:13-19): AnswerPanel, and the choice and typing views using
// it. request.md:98 "PR 10 should widen the question card and pin actions to the bottom".
const BASE = { key: 'k', tags: [], archived: false, createdAt: 1 };
const CARD: StoredCard = {
  ...BASE,
  front: 'gato',
  back: 'cat',
  example: 'El gato duerme.',
  notes: 'masculine noun',
};

type ChoiceProps = Parameters<typeof ChoiceCardView>[0];
type TypeProps = Parameters<typeof TypeCardView>[0];
type Typed = NonNullable<TypeProps['typed']>;
const choiceProps = (o: Partial<ChoiceProps> = {}): ChoiceProps => ({
  ...{ card: CARD, options: ['dog', 'cat', 'owl', 'fox'], answer: 1 },
  ...{ onPick: () => {}, onNext: () => {}, ...o },
});
const typeProps = (o: Partial<TypeProps> = {}): TypeProps => ({
  ...{ card: CARD, onSubmit: () => {}, onNext: () => {}, ...o },
});

// Each rendered state of the two views, with the tone the plan gives it (plan.md:15).
type Case = { name: string; tone?: 'right' | 'wrong'; line: string; node: () => VNode };
const CHOICE = (picked?: number) => () => <ChoiceCardView {...choiceProps({ picked })} />;
const TYPING = (typed?: Typed) => () => <TypeCardView {...typeProps({ typed })} />;
const BEFORE: Case[] = [
  { name: 'choice, before a pick', line: '', node: CHOICE() },
  { name: 'typing, before a submit', line: '', node: TYPING() },
];
const AFTER: Case[] = [
  { name: 'choice right', tone: 'right', line: 'Correct!', node: CHOICE(1) },
  { name: 'choice wrong', tone: 'wrong', line: 'Not quite — the answer is cat', node: CHOICE(0) },
  {
    name: 'typing right',
    tone: 'right',
    line: 'Correct!',
    node: TYPING({ text: 'cat', result: 'right' }),
  },
  {
    name: 'typing typo',
    tone: 'right',
    line: 'Almost — the answer is cat',
    node: TYPING({ text: 'caat', result: 'typo' }),
  },
  {
    name: 'typing wrong',
    tone: 'wrong',
    line: 'Not quite — the answer is cat',
    node: TYPING({ text: 'dog', result: 'wrong' }),
  },
];

const html = (c: Case) => renderToString(c.node());
const openTag = (outer: string) => /^<[^>]*>/.exec(outer)?.[0] ?? '';
const panel = (markup: string) => elements(markup, 'answer-panel')[0] ?? '';
const statusP = (markup: string) => /<p\b[^>]*id="answer-status"[^>]*>([\s\S]*?)<\/p>/.exec(markup);
// The component's own vnode tree, calling function components (as testVnodes does).
const tree = (c: Case): ComponentChildren => {
  const v = c.node();
  return (v.type as (p: object) => ComponentChildren)(v.props);
};
const NEXT = vi.fn();
const nextButton = (c: Case) => buttons(tree(c)).find((b) => /Next/.test(text(b)));

describe('AnswerPanel placement (plan.md:15 "the card then <AnswerPanel> as siblings")', () => {
  it.each([...BEFORE, ...AFTER].map((c) => [c.name, c] as const))(
    '%s: .answer-panel follows .card and is not inside it',
    (_, c) => {
      const markup = html(c);
      const card = elements(markup, 'card')[0] ?? '';
      expect(card).not.toBe('');
      expect(panel(markup)).not.toBe('');
      expect(card).not.toContain('answer-panel');
      expect(card).not.toContain('answer-status');
      expect(markup.indexOf('answer-panel')).toBeGreaterThan(
        markup.indexOf(card) + card.length - 1,
      );
    },
  );
});

describe('before an answer (plan.md:14 "div.answer-panel always", "text only when tone is set")', () => {
  it.each(BEFORE.map((c) => [c.name, c] as const))(
    '%s: an empty role=status #answer-status in an untoned panel, no Next',
    (_, c) => {
      const markup = html(c);
      const p = panel(markup);
      const status = statusP(p);
      expect(status?.[0]).toMatch(/role="status"/);
      expect(status?.[0]).toMatch(/class="[^"]*\banswer-panel__status\b/);
      expect(status?.[1].replace(/<[^>]*>/g, '').trim()).toBe('');
      expect(openTag(p)).not.toMatch(/answer-panel--(right|wrong)|screen-enter/);
      expect(p).not.toContain('<svg');
      expect(nextButton(c)).toBeUndefined();
    },
  );
});

describe('after an answer (plan.md:14-15)', () => {
  it.each(AFTER.map((c) => [c.name, c] as const))(
    '%s: tone class, screen-enter, icon and status line',
    (_, c) => {
      const markup = html(c);
      const p = panel(markup);
      const cls = /class="([^"]*)"/.exec(openTag(p))?.[1].split(/\s+/) ?? [];
      expect(cls).toEqual(expect.arrayContaining(['answer-panel', `answer-panel--${c.tone}`]));
      expect(cls).toContain('screen-enter');
      expect(cls).not.toContain(`answer-panel--${c.tone === 'right' ? 'wrong' : 'right'}`);
      const status = statusP(p);
      expect(status?.[0]).toMatch(/role="status"/);
      // The icon leads the status line and is decorative (plan.md:14 "aria-hidden").
      expect(status?.[1]).toMatch(/^\s*<svg\b[^>]*aria-hidden="true"/);
      expect(status?.[1].replace(/<[^>]*>/g, '').trim()).toBe(c.line);
    },
  );

  it.each(AFTER.map((c) => [c.name, c] as const))(
    '%s: Next sits in the panel body, full width, with focus and description hooks',
    (_, c) => {
      const markup = html(c);
      const body = elements(panel(markup), 'answer-panel__body')[0] ?? '';
      const next = /<button\b[^>]*>[\s\S]*?Next[\s\S]*?<\/button>/.exec(body)?.[0] ?? '';
      expect(next).not.toBe('');
      const cls = /class="([^"]*)"/.exec(openTag(next))?.[1].split(/\s+/) ?? [];
      expect(cls).toEqual(expect.arrayContaining(['btn', 'btn--block']));
      expect(next).toMatch(/data-focus="next"/);
      expect(next).toMatch(/aria-describedby="answer-status"/);
      // Exactly one status line and one Next on the page.
      expect(markup.match(/id="answer-status"/g)).toHaveLength(1);
      expect(markup.match(/data-focus="next"/g)).toHaveLength(1);
    },
  );

  it.each<[string, () => VNode]>([
    ['choice right', () => <ChoiceCardView {...choiceProps({ picked: 1, onNext: NEXT })} />],
    ['choice wrong', () => <ChoiceCardView {...choiceProps({ picked: 0, onNext: NEXT })} />],
    ...(['right', 'typo', 'wrong'] as const).map(
      (result) =>
        [
          `typing ${result}`,
          () => <TypeCardView {...typeProps({ typed: { text: 'caat', result }, onNext: NEXT })} />,
        ] as [string, () => VNode],
    ),
  ])('%s: Next calls onNext once', (name, node) => {
    NEXT.mockClear();
    nextButton({ name, line: '', node })?.props.onClick?.();
    expect(NEXT).toHaveBeenCalledTimes(1);
  });

  it.each(AFTER.map((c) => [c.name, c] as const))(
    '%s: example and notes are in the panel body, not the card',
    (_, c) => {
      const markup = html(c);
      const body = shown(elements(panel(markup), 'answer-panel__body')[0] ?? '');
      expect(body).toMatch(/El gato duerme\..*masculine noun/);
      expect(shown(elements(markup, 'card')[0] ?? '')).not.toMatch(/El gato duerme|masculine noun/);
    },
  );

  // plan.md:15 '"You typed: …" stays in the body'; TypeCardView.test.tsx: only when not right.
  it.each([
    ['typo', 'caat', true],
    ['wrong', 'dog', true],
    ['right', 'cat', false],
  ] as const)('typing %s: "You typed" in the panel body: %s', (result, typedText, echo) => {
    const markup = renderToString(
      <TypeCardView {...typeProps({ typed: { text: typedText, result } })} />,
    );
    const body = shown(elements(panel(markup), 'answer-panel__body')[0] ?? '');
    expect(body.includes(`You typed: ${typedText}`)).toBe(echo);
    expect(shown(elements(markup, 'card')[0] ?? '')).not.toContain('You typed');
  });
});

describe('AnswerPanel itself (plan.md:14)', () => {
  // Loaded at run time so the view tests above still run while the module is missing.
  const load = async () =>
    (await import(/* @vite-ignore */ `./${'AnswerPanel'}`)) as {
      AnswerPanel: (p: {
        tone?: 'right' | 'wrong';
        status?: string;
        onNext: () => void;
        children?: ComponentChildren;
      }) => VNode;
    };

  it('untoned: status empty, no body, no Next, children not shown', async () => {
    const { AnswerPanel } = await load();
    const markup = renderToString(
      <AnswerPanel status="Correct!" onNext={() => {}}>
        <p>hidden detail</p>
      </AnswerPanel>,
    );
    expect(openTag(markup)).toMatch(/^<div\b[^>]*class="answer-panel"/);
    expect(
      statusP(markup)?.[1]
        .replace(/<[^>]*>/g, '')
        .trim(),
    ).toBe('');
    expect(markup).not.toMatch(/answer-panel__body|Next|hidden detail/);
  });

  it.each(['right', 'wrong'] as const)('%s: status text, children and Next', async (tone) => {
    const { AnswerPanel } = await load();
    const onNext = vi.fn();
    const el = (
      <AnswerPanel tone={tone} status="Line" onNext={onNext}>
        <p>detail</p>
      </AnswerPanel>
    );
    const markup = renderToString(el);
    expect(openTag(markup)).toMatch(new RegExp(`answer-panel--${tone}`));
    expect(
      statusP(markup)?.[1]
        .replace(/<[^>]*>/g, '')
        .trim(),
    ).toBe('Line');
    expect(shown(elements(markup, 'answer-panel__body')[0] ?? '')).toContain('detail');
    buttons(el)
      .find((b) => /Next/.test(text(b)))
      ?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('panel CSS (plan.md:16)', () => {
  const rules = parse(stylesheets());
  it('.answer-panel is full width and pinned with margin-top: auto', () => {
    expect(values(rules, '.answer-panel', 'margin-top')).toContain('auto');
    expect(values(rules, '.answer-panel', 'width')).toContain('100%');
  });
  it('.btn--block is full width', () => {
    expect(values(rules, '.btn--block', 'width')).toContain('100%');
  });
  it.each(['right', 'wrong'])('.answer-panel--%s has a tinted background', (tone) => {
    const bg = decls(rules, (s) => s === `.answer-panel--${tone}`).filter(([p]) =>
      p.startsWith('background'),
    );
    expect(bg.map(([, v]) => v).join(' ')).toMatch(
      tone === 'right' ? /success-soft|successSoft/i : /danger-soft|dangerSoft/i,
    );
  });
});

describe('text on the tints (plan.md:18; request.md:82 "contrast")', () => {
  const THEMES = ['light', 'dark'] as const;
  const colour = (theme: (typeof THEMES)[number], key: string) =>
    (palette[theme] as Record<string, string>)[key].toLowerCase();
  it.each(
    THEMES.flatMap((t) =>
      ['text', 'textMuted'].flatMap((fg) =>
        ['successSoft', 'dangerSoft'].map((bg) => [t, fg, bg] as const),
      ),
    ),
  )('%s: %s on %s is at least 4.5:1', (theme, fg, bg) => {
    expect(contrast(colour(theme, fg), colour(theme, bg))).toBeGreaterThanOrEqual(4.5);
  });
});
