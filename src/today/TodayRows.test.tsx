import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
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

const D10 = letters(10);
const DONE = 'Day complete!';
const CHEERING = 'aria-label="Pip the brain, cheering"';
const rows = (markup: string) =>
  shown(markup)
    .match(/(✓ )?Round \d+ — (\d+ cards?|\d+ of \d+ left|done)/g)
    ?.join(' · ');
// M3 PR 8: a part-done round's button is Continue; both open the round.
const starts = (markup: string) =>
  markup.match(/aria-label="(Start|Continue) round \d+"/g)?.length ?? 0;

describe('TodayView rounds', () => {
  // The ring sums over rounds; "Day complete!" (and Pip cheering) only when every round is.
  // 10 cards → a c e g i / b d f h j: with a and all of round 2 answered → round 1 "4 of 5 left",
  // round 2 done with no Start, ring 6 of 10
  it.each([
    ['a fresh day', D10, '', 'Round 1 — 5 cards · Round 2 — 5 cards', '0 of 10', 2],
    [
      'one round done',
      D10,
      'a b d f h j',
      'Round 1 — 4 of 5 left · ✓ Round 2 — done',
      '6 of 10',
      1,
    ],
    ['a single round', 'a b c', 'a', 'Round 1 — 2 of 3 left', '1 of 3', 1],
    ['every round done', D10, D10, '✓ Round 1 — done · ✓ Round 2 — done', '10 of 10', 0],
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
    ['round 2 after round 1 is done', 'a c e g i', 'Start round 2', 1],
  ])('%s', (_, answered, label, index) => {
    const onStart = vi.fn();
    click(ready(D10, day(D10, answeredAll(answered))), label, onStart);
    expect(onStart.mock.calls).toEqual([[index]]);
  });

  // plan Step 2: "a round emptied by archiving drops out and later rows renumber". 17 cards dealt
  // a d g j m p / b e h k n q / c f i l o; round 2 archived → the third becomes Round 2; the
  // ring counts 11 live cards
  it('drops an archived middle round and renumbers the rows after it', () => {
    const state = ready(
      'a b! c d e! f g h! i j k! l m n! o p q!',
      day(letters(17), answeredAll('c')),
    );
    const page = html(state);
    expect(rows(page)).toBe('Round 1 — 6 cards · Round 2 — 4 of 5 left');
    expect(page).toContain('aria-label="1 of 11"');
    expect(starts(page)).toBe(2);
    const onStart = vi.fn();
    click(state, 'Continue round 2', onStart);
    expect(onStart.mock.calls).toEqual([[1]]);
  });
});
