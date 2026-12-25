import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { MixUp } from './mixUps';
import { props } from './fixtures';
import { byClass, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M16 16.6 "Words you mix up tile and round", plan v2 Step 1 (TodayScreen.tsx: Keep
// going takes a list of offers). Sources:
// - design ripple-m13-16-design.md:73-76: Keep going's tiles, in order: Review ahead, Learn 5 more
//   words, Practise weak words, Words you mix up; plan.md:106-110 (v1 Step 3) TodayView's `mixUps`.
// - plan.md:12-18 (16.4b c1-F3 handoff): one offer per tile, "so … no tile can have half its triple
//   wired"; plan.md:71-76 (v1 Step 1): offers in design order, each only when it has something to
//   offer; existing tests guard the tiles' names, lines and minutes (keep-going-tiles,
//   review-ahead-tile, practice-today).
// - plan.md:157-159 (v2 F10): "Each offer carries a stable `key` ('ahead', 'learn', 'practise',
//   'mixUps') used as the tile's Preact key, so a tile disappearing never moves focus onto another."
// So this file checks what Step 1 adds, each tile's Preact key beside its name, with Step 3's tile.
// (16.5's c2-F1 comment wording is left to review; c2-F2's cap is in mix-ups-cap.acceptance.)

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12); // 10 Mar 12:00 UTC
const MAR = (d: number, h: number) => Date.UTC(2026, 2, d, h);
const sched = (due: number, days: number): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3, lapses: 0 },
});
const card = (key: string, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(schedule && { schedule }),
});
// Today's one review, answered and next due in ten days: the day is complete. It is reviewed, so
// Practise always has it.
const R = card('r', sched(MAR(20, 9), 9));
const AHEAD = card('a00', sched(MAR(11, 9), 2)); // due tomorrow, outside the lists: Review ahead's
const NEW = card('n00'); // never answered, in no list: Learn's
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
const done = (...cards: StoredCard[]): TodayState => ({
  ...{ status: 'ready', day: DONE, cards: [R, ...cards], streak: 3 },
});

type Node = VNode<{ class?: string; children?: ComponentChildren }>;
/**
 * Each Keep going tile as [its Preact key, its name]. The key is the nearest one on the tile's
 * button or above it, so a key on the tile component and one on the button both count.
 */
const tiles = (node: ComponentChildren, key?: unknown): [unknown, string][] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap((child) => tiles(child, key));
  const vnode = node as Node;
  const own = vnode.key ?? key;
  if (typeof vnode.type === 'function') {
    return tiles((vnode.type as (p: object) => ComponentChildren)(vnode.props), own);
  }
  if (
    vnode.type === 'button' &&
    String(vnode.props.class).split(' ').includes('keep-going__tile')
  ) {
    const name = byClass(vnode, 'keep-going__tile-name').map((el) => text(el).trim());
    return [[own, name.join(' ')]];
  }
  return tiles(vnode.props.children, own);
};
const viewProps = (state: TodayState, mixUps?: MixUp[]) => ({
  ...props(state),
  ...{ onLearnMore: () => {}, onPractise: () => {}, mixUps },
});
const AHEAD_LEARN_PRACTISE: [string, string][] = [
  ['ahead', 'Review 1 card ahead'],
  ['learn', 'Learn 1 more word'],
  ['practise', 'Practise 2 weak words'],
];

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("Keep going's tiles are keyed by their offer (plan v2 F10)", () => {
  // plan.md:157-159 the keys; design :74-76 the order. A tile that goes leaves the others' keys as
  // they were, rather than each tile taking the key of its place.
  // The fourth row's pair, AHEAD and R, differ in word and meaning, so the round can ask it (v2 F9).
  it.each<[string, TodayState, MixUp[], [string, string][]]>([
    ['the first three, in design order', done(AHEAD, NEW), [], AHEAD_LEARN_PRACTISE],
    [
      'and Words you mix up last (plan v1 Step 3)',
      done(AHEAD, NEW),
      [{ words: [AHEAD, R], picks: 2 }],
      [...AHEAD_LEARN_PRACTISE, ['mixUps', 'Words you mix up']],
    ],
    [
      'no card ahead: Learn and Practise keep theirs',
      done(NEW),
      [],
      [AHEAD_LEARN_PRACTISE[1], ['practise', 'Practise 1 weak word']],
    ],
    [
      'no new word: Practise keeps its own',
      done(AHEAD),
      [],
      [AHEAD_LEARN_PRACTISE[0], AHEAD_LEARN_PRACTISE[2]],
    ],
  ])('%s', (_, state, mixUps, want) => {
    expect(tiles(TodayView(viewProps(state, mixUps)))).toEqual(want);
  });
});
