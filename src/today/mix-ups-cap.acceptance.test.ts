import { describe, expect, it } from 'vitest';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { mixUps, type MixUp } from './mixUps';

// Acceptance, M16 16.6, plan v2 Step 1: 16.5's deferred review note c2-F2 (mixUps.ts). Sources:
// - plan.md:44-47 (c2-F2) "namesOf builds every contiguous run of a group's parts (n(n+1)/2 joins,
//   cubic overall) … Cap the run length at the most " / "-parts any indexed front has (usually 1,
//   so linear); add a test that a long group still names a two-part front"; plan.md:160-161 (v2
//   F8) "one pick naming a group of 2,000 one-word parts, with a per-test timeout of 1 s (uncapped
//   ≈ 2M joins; capped, linear), plus the two-part-front case".
// Uncapped, the 2,000-part group builds ~2M runs holding ~10 GB of text, and the test worker runs
// out of memory (about 10 s in): so these tests have a file, and a worker, of their own
// (c2-F1's comment checks are in mix-ups-offers.acceptance).

const TODAY = '2026-03-10';
const word = (key: string, front: string): StoredCard => ({
  ...{ key, front, back: `meaning ${front}`, tags: [], archived: false, createdAt: 1 },
});
const ANSWERED = word('id:ans', 'ans');
/** A back-to-front answer to ANSWERED whose wrong option was `text`, a group of fronts. */
const picked = (text: string, day: string): ReviewEntry => ({
  ...{ cardKey: 'rev:id:ans', day, at: Date.parse(`${day}T09:00:00Z`), outcome: 'wrong' },
  picked: { side: 'front', text },
});
// Picked twice (MIX_UP_PICKS), so each word the group names pairs with ANSWERED.
const twice = (text: string) => [picked(text, '2026-03-09'), picked(text, TODAY)];
const PARTS = Array.from({ length: 2000 }, (_, i) => `w${String(i).padStart(4, '0')}`);
// "id:ans" sorts before every other key here, so it is each pair's first word.
const pairWith = (named: StoredCard): MixUp => ({ words: [ANSWERED, named], picks: 2 });

describe('16.5 c2-F2: a long group of fronts costs a pass over its parts (plan v2 F8)', () => {
  // Tied pairs (2 picks, same last pick) come by key: w0000, w1000, w1999.
  it('a 2,000-part group names its first, middle and last part, within 1 s', () => {
    const named = ['w0000', 'w1000', 'w1999'].map((front) => word(`id:${front}`, front));
    const found = mixUps(twice(PARTS.join(' / ')), [ANSWERED, ...named], TODAY);
    expect(found).toEqual(named.map(pairWith));
  }, 1000);

  // c2-F2 "a long group still names a two-part front": "x / y" is two parts of the group.
  it('a two-part front inside a 2,000-part group is still named, within 1 s', () => {
    const xy = word('id:xy', 'x / y');
    const text = [...PARTS.slice(0, 1000), 'x', 'y', ...PARTS.slice(1000)].join(' / ');
    expect(mixUps(twice(text), [ANSWERED, xy], TODAY)).toEqual([pairWith(xy)]);
  }, 1000);
});
