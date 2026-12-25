import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import { extraRoundAt, levelRounds, openCards, ROUND_NAMES, roundAt } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 14.3a-2 "Today plays rounds by level" (plan.md v2 step 1). request.md:20 "Do again
// but each round corresponds to each level"; :7 "Recognise, Build, Recall and Master Rounds";
// Gate 1 (request.md:85-87): the New words row is named "New words", the old look is kept (rows,
// numbered discs, coral ring, big button), short names unchanged. Status text is part 3's, so no
// test reads it. Each test's source line is in acceptance/index.md.

type Ready = Extract<TodayState, { status: 'ready' }>;
// Keys: r* Recognise, b* Build, c* Recall, m* Master reviews (by stored game), n* new words.
const STORED: Record<string, ReviewGame> = { r: 'choice', b: 'unscramble', c: 'hint', m: 'typing' };
const ks = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

/** A ready day of `counts` cards by key prefix, `answered` right, and Keep going's `extra` list. */
function today(counts: Record<string, number>, answered: string[] = [], extra?: string[]): Ready {
  const reviews = Object.keys(STORED).flatMap((prefix) => ks(prefix, counts[prefix] ?? 0));
  const newCards = ks('n', counts.n ?? 0);
  // A shared meaning gives no word a false one, so none swipes (as level-rounds.acceptance).
  const cards = [...reviews, ...newCards, ...(extra ?? [])].map((key): StoredCard => ({
    ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt: 1 },
  }));
  const day: DayRecord = {
    ...{ day: '2026-10-05', reviews, newCards, ...(extra && { extraRounds: [extra] }) },
    games: Object.fromEntries(reviews.map((key) => [key, STORED[key[0]]])),
    answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
  };
  return { status: 'ready', day, cards, streak: 0 };
}

const FIVE = ['New words', 'Recognise', 'Build', 'Recall', 'Master'];
const FULL = today({ n: 5, r: 10, b: 10, c: 10, m: 10 });
// New words done, 2 of 10 Recognise answered, Build fresh.
const MID = today({ n: 5, r: 10, b: 10 }, [...ks('n', 5), 'r0', 'r1']);

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (state: TodayState) =>
  elements(html(state), 'round-row').filter((row) => row.startsWith('<li'));
const part = (cls: string) => (row: string) => shown(elements(row, cls)[0] ?? '');
const labels = (markup: string) =>
  [...markup.matchAll(/<button\b[^>]*class="round-row__node[^"]*"[^>]*>/g)].map(
    (m) => /aria-label="([^"]*)"/.exec(m[0])?.[1],
  );
const ringed = (markup: string) =>
  labels(markup.replace(/<button\b(?![^>]*round-row__node--now)[^>]*>/g, ''));

// Every <button> vnode, calling function components on the way (as TodayRows.test did).
type Node = VNode<{ onClick?: () => void; children?: ComponentChildren; 'aria-label'?: string }>;
const buttons = (node: ComponentChildren): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as Node;
  if (typeof vnode.type === 'function')
    return buttons((vnode.type as (p: object) => Node)(vnode.props));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};

describe("Today's rows are the level rounds (plan step 1)", () => {
  it('names each row by its level, easiest first, with its number in the disc', () => {
    const rows = rowsOf(FULL);
    expect(rows.map(part('round-row__name'))).toEqual(FIVE);
    expect(rows.map(part('round-row__disc'))).toEqual(['1', '2', '3', '4', '5']);
  });

  it('a level whose cards are all archived has no row, and the rows after it renumber', () => {
    const cards = FULL.cards.map((card) => ({ ...card, archived: card.key.startsWith('b') }));
    const rows = rowsOf({ ...FULL, cards });
    expect(rows.map(part('round-row__name'))).toEqual(FIVE.filter((name) => name !== 'Build'));
    expect(rows.map(part('round-row__disc'))).toEqual(['1', '2', '3', '4']);
  });

  it('ROUND_NAMES gives each level its name', () => {
    expect(ROUND_NAMES).toEqual({
      ...{ new: 'New words', recognise: 'Recognise', sort: 'Sort' },
      ...{ build: 'Build', recall: 'Recall', master: 'Master' },
    });
  });

  it('node buttons read "Start <level>", "Continue <level>" part-done, none once done', () => {
    expect(labels(html(FULL))).toEqual(FIVE.map((name) => `Start ${name}`));
    expect(labels(html(MID))).toEqual(['Continue Recognise', 'Start Build']);
  });

  it.each([
    ['a fresh day with new words', 'Start New words', FULL],
    ['New words done, Recognise part-done', 'Continue Recognise', MID],
  ])('%s: the big button and the coral-ringed node read "%s"', (_, expected, state) => {
    const markup = html(state);
    expect(shown(elements(markup, 'today-start')[0] ?? '')).toBe(expected);
    expect(ringed(markup)).toEqual([expected]);
  });

  it.each([
    [4, 'Matching'],
    [3, 'Choice'],
  ])('%i new words: the "New words" row lists its game, %s, not "New"', (n, game) => {
    const [row] = rowsOf(today({ n, r: 10 }));
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([
      'New words',
      game,
    ]);
  });

  it("tapping a row's node starts that row's round: Build is index 2", () => {
    const onStart = vi.fn();
    const found = buttons(TodayView({ ...props(FULL), onStart })).filter(
      (button) => button.props['aria-label'] === 'Start Build',
    );
    expect(found).toHaveLength(1);
    found[0].props.onClick?.();
    expect(onStart.mock.calls).toEqual([[2]]);
    expect(roundAt(FULL, 2)?.title).toBe('Build');
  });
});

describe('the round Today runs (plan step 1)', () => {
  it("roundAt(state, i) runs levelRounds' round i, titled with its level's name", () => {
    const list = levelRounds(FULL.day!, openCards(FULL));
    expect(list).toHaveLength(FIVE.length);
    list.forEach((round, i) => {
      expect(roundAt(FULL, i)).toMatchObject({ day: FULL.day, round, title: FIVE[i] });
    });
  });

  it('a Keep going round has no title (its result keeps "Round done"); the day\'s has', () => {
    const state = today({ r: 4 }, ks('r', 4), ks('x', 4));
    expect(extraRoundAt(state, 0)?.round.cards).toHaveLength(4);
    expect([roundAt(state, 0)?.title, extraRoundAt(state, 0)?.title]).toEqual([
      'Recognise',
      undefined,
    ]);
  });
});
