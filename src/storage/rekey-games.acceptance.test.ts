import { describe, expect, it } from 'vitest';
import type { DayRecord } from './db';
import { rekeyDay } from './rekey';

// Acceptance, plan step 4 (rekey.ts). Plan: "remaps the keys of `games` like `answered` (a moved
// key never overwrites the new key's own game), through one small helper … with
// `Object.fromEntries` (so a `"__proto__"` key from a backup can't set a prototype)"; "legacy
// `typing` still remapped".
const D = '2026-12-24';
const moves = (...pairs: [string, string][]) => new Map(pairs);

describe('rekeyDay games (plan step 4)', () => {
  it('maps the moved key in games', () => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['front:a', 'r'], newCards: [], answered: {} },
      games: { 'front:a': 'typing', r: 'choice' },
    };
    expect(rekeyDay(day, moves(['front:a', 'id:x'])).games).toEqual({
      'id:x': 'typing',
      r: 'choice',
    });
  });

  it("keeps the new key's own game when both keys have one", () => {
    const day: DayRecord = {
      ...{ day: D, reviews: ['front:a', 'id:x'], newCards: [], answered: {} },
      games: { 'front:a': 'typing', 'id:x': 'choice' },
    };
    expect(rekeyDay(day, moves(['front:a', 'id:x'])).games).toEqual({ 'id:x': 'choice' });
  });

  it('a "__proto__" key from a backup stays a plain key in games and answered', () => {
    const day = JSON.parse(
      `{"day":"${D}","reviews":["__proto__","front:a"],"newCards":[],` +
        `"answered":{"__proto__":"right","front:a":"wrong"},` +
        `"games":{"__proto__":"typing","front:a":"choice"}}`,
    ) as DayRecord;
    const out = rekeyDay(day, moves(['front:a', 'id:x']));
    for (const [record, want] of [
      [
        out.games,
        [
          ['__proto__', 'typing'],
          ['id:x', 'choice'],
        ],
      ],
      [
        out.answered,
        [
          ['__proto__', 'right'],
          ['id:x', 'wrong'],
        ],
      ],
    ] as const) {
      expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
      expect(Object.entries(record!).sort()).toEqual(want);
    }
  });
});
