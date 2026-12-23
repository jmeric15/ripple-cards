import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { elements } from './fixtures';
import { TodayView } from './TodayScreen';

// Sources: plan.md Step 2 (one checklist row per round, its labels, Start's aria-label and
// onStart(index), the day-level ring, renumbering) and M4 PR 3b (rounds dealt in turn: 10 cards →
// a c e g i / b d f h j; 17 → three); request.md "a small celebration when the day is complete".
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

const D20 = letters(20);
const ROUND_1 = 'a c e g i k m o q s';
const ROUND_2 = 'b d f h j l n p r t';
const DONE = 'Day complete!';
// M7 T1.5b-1: the count moved to the Today's job card's head, "11 of 20 cards · about N min left".
const countOf = (markup: string) => /class="today-job__count">(\d+ of \d+) cards/.exec(markup)?.[1];
// M7 T1.5b-1: each row's name, then its status on the right (a done row: "done, N of M right").
const rows = (markup: string) =>
  elements(markup, 'round-row')
    .filter((row) => row.startsWith('<li'))
    .map((row) => {
      const [name, status] = ['round-row__name', 'round-row__status'].map((c) =>
        shown(elements(row, c)[0]).trim(),
      );
      return `${name} — ${status.replace(' ,', ',')}`;
    })
    .join(' · ');
// M3 PR 8: a part-done round's button is Continue; both open the round.
const starts = (markup: string) =>
  markup.match(/aria-label="(Start|Continue) round \d+"/g)?.length ?? 0;

describe('TodayView rounds', () => {
  // The count sums over rounds (on the job card, still there once the day is done, M7 T1.5b-1);
  // "Day complete!"
  // only when every round is.
  // 20 cards → a c e … s / b d f … t: with a and all of round 2 answered → round 1 "9 of 10 left",
  // round 2 done with no Start, count 11 of 20
  it.each([
    ['a fresh day', D20, '', 'Round 1 — 10 cards · Round 2 — 10 cards', '0 of 20', 2],
    [
      'one round done',
      D20,
      `a ${ROUND_2}`,
      'Round 1 — 9 of 10 left · Round 2 — done, 10 of 10 right',
      '11 of 20',
      1,
    ],
    ['a single round', 'a b c', 'a', 'Round 1 — 2 of 3 left', '1 of 3', 1],
    [
      'every round done',
      D20,
      D20,
      'Round 1 — done, 10 of 10 right · Round 2 — done, 10 of 10 right',
      '20 of 20',
      0,
    ],
  ])('%s', (_, queue, answered, want, count, startCount) => {
    const page = html(ready(queue, day(queue, answeredAll(answered))));
    expect(rows(page)).toBe(want);
    expect(countOf(page)).toBe(count);
    expect(starts(page)).toBe(startCount);
    expect(shown(page).includes(DONE)).toBe(answered === queue);
  });

  // plan Step 2: Start (aria-label "Start round N") calls onStart(index); any round not yet done
  // can be started, in any order
  it.each([
    ['round 1 of a fresh day', '', 'Start round 1', 0],
    ['round 2 after round 1 is done', ROUND_1, 'Start round 2', 1],
  ])('%s', (_, answered, label, index) => {
    const onStart = vi.fn();
    click(ready(D20, day(D20, answeredAll(answered))), label, onStart);
    expect(onStart.mock.calls).toEqual([[index]]);
  });

  // plan Step 2: "a round emptied by archiving drops out and later rows renumber". 30 cards dealt
  // k0 k3 … / k1 k4 … / k2 k5 …; round 2 archived → the third becomes Round 2; the count is out of
  // 20 live cards
  it('drops an archived middle round and renumbers the rows after it', () => {
    const queue = Array.from({ length: 30 }, (_, i) => `k${i}`);
    const stored = queue.map((k, i) => (i % 3 === 1 ? `${k}!` : k)).join(' ');
    const state = ready(stored, day(queue.join(' '), answeredAll('k2')));
    const page = html(state);
    expect(rows(page)).toBe('Round 1 — 10 cards · Round 2 — 9 of 10 left');
    expect(countOf(page)).toBe('1 of 20');
    expect(starts(page)).toBe(2);
    const onStart = vi.fn();
    click(state, 'Continue round 2', onStart);
    expect(onStart.mock.calls).toEqual([[1]]);
  });
});
