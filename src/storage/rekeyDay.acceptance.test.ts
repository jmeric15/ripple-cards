import { describe, expect, it } from 'vitest';
import type { DayRecord } from './db';
import { rekeyDay } from './rekey';

// Acceptance, plan step 1 (plan.md "### 1. Re-key a day record"). request.md "This PR": "Editing a
// card never cuts it off from its history"; roadmap 5.4 "re-keys its review logs and day records".
const D = '2026-12-22';
const moves = (...pairs: [string, string][]) => new Map(pairs);

describe('rekeyDay', () => {
  // plan.md step 1: "maps every key in `reviews`, `newCards`, `typing`, each `extraRounds` list,
  // and the keys of `answered`"
  it('maps the key in every list and in answered', () => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['r', 'front:a'], newCards: ['front:b', 'n'], typing: ['front:a'] },
      ...{ extraRounds: [['e'], ['front:b', 'e2']], complete: true },
      answered: { 'front:a': 'right', 'front:b': 'wrong', r: 'slow' },
    };
    const out = rekeyDay(day, moves(['front:a', 'id:app-1'], ['front:b', 'id:app-2']));
    expect(out).toEqual({
      ...{ day: D, reviews: ['r', 'id:app-1'], newCards: ['id:app-2', 'n'], typing: ['id:app-1'] },
      ...{ extraRounds: [['e'], ['id:app-2', 'e2']], complete: true },
      answered: { 'id:app-1': 'right', 'id:app-2': 'wrong', r: 'slow' },
    });
  });

  // plan.md step 1: "dedupes each list, keeping the first occurrence"
  it('dedupes each list, keeping the first occurrence', () => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['front:a', 'r', 'id:x'], newCards: [], typing: ['id:x', 'front:a'] },
      ...{ extraRounds: [['front:a', 'e', 'id:x']], answered: {} },
    };
    const out = rekeyDay(day, moves(['front:a', 'id:x']));
    expect(out.reviews).toEqual(['id:x', 'r']);
    expect(out.typing).toEqual(['id:x']);
    expect(out.extraRounds).toEqual([['id:x', 'e']]);
  });

  // plan.md step 1: "drops from `newCards` a key that is also in `reviews` (a collision left by an
  // import re-key before this PR)"
  it('drops from newCards a key that is also in reviews', () => {
    const day: DayRecord = { day: D, reviews: ['id:x'], newCards: ['front:a', 'n'], answered: {} };
    const out = rekeyDay(day, moves(['front:a', 'id:x']));
    expect(out.reviews).toEqual(['id:x']);
    expect(out.newCards).toEqual(['n']);
  });

  // plan.md step 1: "If both the old and new keys are in `answered`, the new key's own outcome is
  // kept"
  it("keeps the new key's own outcome when both keys were answered", () => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['front:a', 'id:x'], newCards: [] },
      answered: { 'front:a': 'wrong', 'id:x': 'right' },
    };
    expect(rekeyDay(day, moves(['front:a', 'id:x'])).answered).toEqual({ 'id:x': 'right' });
  });

  // plan.md step 1: "returns the same object when nothing changed, so callers skip the write"
  it.each([
    ['no moves', moves()],
    ['moves for keys the day lacks', moves(['front:zzz', 'id:app-9'])],
  ])('returns the same object for %s', (_, m) => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['r'], newCards: ['n'], typing: [], extraRounds: [['e']] },
      answered: { r: 'right' },
    };
    expect(rekeyDay(day, m)).toBe(day);
  });
});
