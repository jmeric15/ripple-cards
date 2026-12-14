import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Sources: plan.md Step 2 (one checklist row per round, its labels, Start's aria-label and
// onStart(index), the day-level ring, renumbering) and Step 1 (rounds: 9 cards → 5 + 4,
// 17 → 6 + 6 + 5); request.md "a small celebration when the day is complete".
// Notation: 'a b' = cards a, b; 'x!' = archived.
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    return { key, front: key, back: key, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
const letters = (n: number) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(' ');
const answeredAll = (list: string, outcome: Outcome = 'right') =>
  Object.fromEntries(words(list).map((k) => [k, outcome]));
const day = (queue: string, answered: Record<string, Outcome> = {}): DayRecord => ({
  ...{ day: '2026-03-10', reviews: words(queue), newCards: [] },
  answered,
});
const ready = (stored: string, record: DayRecord): TodayState => ({
  status: 'ready',
  day: record,
  cards: cards(stored),
  streak: 0,
});

type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, onStart: Props['onStart'] = () => {}): Props => ({
  ...{ state, onStart, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
  ...{ backupDue: false, onBackup: () => {}, onSettings: () => {} },
});
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const shown = (markup: string) => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

// Walks the vnode tree, calling function components, to find a button by its aria-label.
type Node = VNode<{ onClick?: () => void; children?: ComponentChildren; 'aria-label'?: string }>;
const buttons = (node: ComponentChildren): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as Node;
  if (typeof vnode.type === 'function')
    return buttons((vnode.type as (p: object) => Node)(vnode.props));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};
const click = (state: TodayState, label: string, onStart: Props['onStart']) => {
  const found = buttons(TodayView(props(state, onStart))).filter(
    (b) => b.props['aria-label'] === label,
  );
  if (found.length !== 1) throw new Error(`expected one button labelled ${label}`);
  found[0].props.onClick?.();
};

const D9 = letters(9);
const DONE = 'Day complete!';
const CHEERING = 'aria-label="Pip the brain, cheering"';
const rows = (markup: string) =>
  shown(markup)
    .match(/(✓ )?(Review|New words) — (\d+ (of \d+ )?left|done)/g)
    ?.join(' · ');
// M3 PR 8: a part-done round's button is Continue; both open the round.
const starts = (markup: string) =>
  markup.match(/aria-label="(Start|Continue) round \d+"/g)?.length ?? 0;

describe('TodayView rounds', () => {
  // Step 1 sizes, Step 2 labels; the ring sums over rounds; "Day complete!" (and Pip cheering)
  // only when every round is. 9 cards → 5 + 4: with a and all of f–i answered → round 1
  // "4 left", round 2 done with no Start, ring 5 of 9
  it.each([
    ['a fresh day', D9, '', 'Review — 5 left · Review — 4 left', '0 of 9', 2],
    ['one round done', D9, 'a f g h i', 'Review — 4 of 5 left · ✓ Review — done', '5 of 9', 1],
    ['a single round', 'a b c', 'a', 'Review — 2 of 3 left', '1 of 3', 1],
    ['every round done', D9, D9, '✓ Review — done · ✓ Review — done', '9 of 9', 0],
  ])('%s', (_, queue, answered, want, ring, startCount) => {
    const page = html(ready(queue, day(queue, answeredAll(answered))));
    expect(rows(page)).toBe(want);
    expect(page).toContain(`aria-label="${ring}"`);
    expect(starts(page)).toBe(startCount);
    const complete = answered === queue;
    expect([shown(page).includes(DONE), page.includes(CHEERING)]).toEqual([complete, complete]);
  });

  // plan Step 2: Start (aria-label "Start round N") calls onStart(index); any round not yet done
  // can be started, in any order
  it.each([
    ['round 1 of a fresh day', '', 'Start round 1', 0],
    ['round 2 after round 1 is done', 'a b c d e', 'Start round 2', 1],
  ])('%s', (_, answered, label, index) => {
    const onStart = vi.fn();
    click(ready(D9, day(D9, answeredAll(answered))), label, onStart);
    expect(onStart.mock.calls).toEqual([[index]]);
  });

  // plan Step 2: "a round emptied by archiving drops out and later rows renumber". 17 cards cut
  // 6 + 6 + 5; g–l archived → rows a–f, m–q as rounds 1 and 2; the ring counts 11 live cards
  it('drops an archived middle round and renumbers the rows after it', () => {
    const state = ready(
      'a b c d e f g! h! i! j! k! l! m n o p q',
      day(letters(17), answeredAll('m')),
    );
    const page = html(state);
    expect(rows(page)).toBe('Review — 6 left · Review — 4 of 5 left');
    expect(page).toContain('aria-label="1 of 11"');
    expect(starts(page)).toBe(2);
    const onStart = vi.fn();
    click(state, 'Continue round 2', onStart);
    expect(onStart.mock.calls).toEqual([[1]]);
  });
});
