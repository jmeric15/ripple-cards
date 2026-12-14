import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { tapTile, type MatchStep, type TapResult, type Tile } from './matching';
import type { Session } from './session';

// Sources: request.md:108 ("12 matching polish (miss shake, stagger)"); plan.md:25-31 (step 1:
// `MatchStep.missed?: Tile[]`, the two tiles of the last miss, `[selected, tile]`; the selection
// and match paths clear it; a tap on a matched tile returns the step unchanged; `last` unchanged);
// plan.md:53-54 (step 5: "tapTile sets `missed` on a miss and clears it on the next selection and
// on a match"). Helpers copied from matching.test.ts.
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const words = (list: string) => list.split(' ').filter(Boolean);
const deck = (list: string) => words(list).map(card);
const session = (list: string): Session => ({
  pending: words(list).map((w) => ({ card: card(w), reask: false })),
  missed: 0,
});
// 'Fa' = a's front tile, 'Bb' = b's back tile.
const tile = (t: string): Tile => ({ side: t[0] === 'F' ? 'front' : 'back', key: t[1] });
const START: MatchStep = { board: words('a b c d'), matched: [] };
const play = (taps: string, start = START) =>
  words(taps).reduce((r, t) => tapTile(r.step, session('a b c d'), deck('a b c d'), tile(t)), {
    step: start,
  } as TapResult).step;

describe('tapTile records which tiles missed (plan.md:25-31)', () => {
  // plan.md:26-27 "tapTile's miss sets `missed: [selected, tile]`"
  it.each([
    ['front, then a wrong back', 'Fa Bb', ['Fa', 'Bb']],
    ['back, then a wrong front', 'Bc Fd', ['Bc', 'Fd']],
  ])('a miss (%s) stores the selected tile, then the tapped one', (_, taps, want) => {
    expect(play(taps).missed).toEqual(want.map(tile));
  });

  // plan.md:30-31 "`last` is unchanged (the status line)"; the miss still clears the selection
  it('keeps last: miss and clears the selection on a miss', () => {
    const after = play('Fa Bb');
    expect([after.last, after.selected]).toEqual(['miss', undefined]);
  });

  // plan.md:27-28 "the selection ... path[s] set `missed: undefined`"; plan.md:29-30 "between two
  // misses there's always a render without it"
  it('clears missed on the next selection', () => {
    expect(play('Fa Bb Fc').missed).toBeUndefined();
  });

  // plan.md:27-28 "the ... match path[s] set `missed: undefined`"
  it('clears missed on a match', () => {
    const after = play('Fa Bb Fc Bc');
    expect([after.last, after.missed]).toEqual(['match', undefined]);
  });

  // plan.md:28-29 "A tap on an already matched tile returns the step unchanged (keeps `missed`)"
  it('leaves a step with missed unchanged on a tap on a matched tile', () => {
    const start: MatchStep = {
      ...{ ...START, matched: ['c'], last: 'miss' },
      missed: [tile('Fa'), tile('Bb')],
    };
    expect(play('Bc', start)).toEqual(start);
  });

  // plan.md:25-26 missed is "the two tiles of the last miss": a later miss replaces the pair
  it('a second miss replaces the first pair', () => {
    expect(play('Fa Bb Fc Bd').missed).toEqual([tile('Fc'), tile('Bd')]);
  });
});
