import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayGames } from '../schedule/stage';
import { getDb } from '../storage/connection';
import { levelRounds } from '../today/rounds';
import { loadToday } from '../today/todayActions';
import { readBackup, restoreBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { BACKUP_VERSION, parseBackup, type Backup } from './format';

// Acceptance, plan step 5 (format.ts v4). request.md: "7.2 changes the day schema and the backup
// format (a new backup version; older backups must still restore)"; "After 7.2, check that an
// older backup still restores". Plan: "`BACKUP_VERSION = 4` … `games` absent or a record
// (`days[i].games: expected a record`) whose values are in REVIEW_GAMES (`days[i].games["front:hola"]:
// expected a game (choice, unscramble, hint, typing)`); no check that its keys are in `reviews`
// … checked in files of any version … `typing` still accepted. v1 fixture, v2 and v3 files still
// restore; version 5 refused with the newer-version message."
const NOW = Date.UTC(2026, 11, 13, 3); // 12:00 on 2026-12-13 in Tokyo
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';
const NOT_A_RECORD = 'days[0].games: expected a record';
const BAD_GAME = 'days[0].games["front:hola"]: expected a game (choice, unscramble, hint, typing)';

type Loose = Record<string, unknown> & { version: number; days: Record<string, unknown>[] };
const fromFixture = (version: number) => {
  const backup = structuredClone(fixture) as unknown as Loose;
  backup.version = version;
  return backup;
};
const v4 = (games: unknown = { 'front:hola': 'typing' }) => {
  const backup = fromFixture(4);
  backup.days[0].games = games;
  return backup;
};
/** A v3 file whose today (2026-12-13) is a legacy day: hola plays typing by its `typing` list. */
const v3Today = () => {
  const backup = fromFixture(3);
  backup.days.push({
    ...{ day: '2026-12-13', reviews: ['front:hola'], newCards: [], typing: ['front:hola'] },
    ...{ answered: {}, stepsAtStart: 2 },
  });
  return backup;
};
const refusal = (backup: unknown) => parseBackup(JSON.stringify(backup));
const parsed = (backup: unknown): Backup => {
  const result = parseBackup(JSON.stringify(backup));
  if (!result.ok) throw new Error(result.message);
  return result.backup;
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', undefined);
});
afterEach(async () => {
  vi.restoreAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('backup version 4 (plan step 5)', () => {
  it('BACKUP_VERSION is 8 (M18 18.2), and readBackup writes it', async () => {
    expect(BACKUP_VERSION).toBe(8);
    expect(await readBackup(NOW)).toMatchObject({ format: 'ripple-backup', version: 8 }); // M18 18.2: the version moves on
  });

  it('a v4 file with every game reads to itself and round-trips through restore', async () => {
    const backup = v4({ 'front:hola': 'choice', a: 'unscramble', b: 'hint', 'id:c2': 'typing' });
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
    await restoreBackup(parsed(backup));
    expect(await readBackup(NOW)).toEqual({ ...backup, version: 8, exportedAt: NOW, pictures: [] }); // M10 8.1a, M11 9.1b, M13 13.2
  });

  it('version 9 is refused as newer (M18 18.2: 8 is current)', () => {
    expect(refusal({ ...v4(), version: 9 })).toEqual({ ok: false, message: NEWER });
  });

  it.each([
    ['games a list', ['front:hola'], NOT_A_RECORD],
    ['games text', 'typing', NOT_A_RECORD],
    ['games null', null, NOT_A_RECORD],
    ...['flip', 'matching', 'Typing', 1].map((g) => [
      `the game ${g}`,
      { 'front:hola': g },
      BAD_GAME,
    ]),
  ] as [string, unknown, string][])('refuses %s with the exact message', (_, games, message) => {
    expect(refusal(v4(games))).toEqual({ ok: false, message });
  });

  it('a v3 file with a bad game is refused the same way', () => {
    const backup = v4({ 'front:hola': 'flip' });
    backup.version = 3;
    expect(refusal(backup)).toEqual({ ok: false, message: BAD_GAME });
  });
});

describe('older backups still restore (plan step 5)', () => {
  it.each([
    ['the v1 fixture', () => fromFixture(1)],
    ['a v2 file', () => fromFixture(2)],
    ['a v3 file with a typing list', v3Today],
  ])('%s parses and restores as it is', async (_, file) => {
    const backup = file();
    await restoreBackup(parsed(backup));
    expect((await readBackup(NOW)).days).toEqual(backup.days);
  });

  it("after a v3 restore, today's legacy typing plays and the record isn't rewritten", async () => {
    const backup = v3Today();
    await restoreBackup(parsed(backup));
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const state = await loadToday(NOW, { minutes: 15 });
    if (state.status !== 'ready' || !state.day) throw new Error(JSON.stringify(state));
    expect(state.day).toEqual(backup.days[2]);
    expect(put.mock.contexts.filter((s) => (s as IDBObjectStore).name === 'days')).toHaveLength(0);
    expect(dayGames(state.day)).toEqual({ 'front:hola': 'typing' });
    const [round] = levelRounds(state.day, state.cards);
    expect(round.stages.map((s) => [s.game, s.cards.map((c) => c.key)])).toEqual([
      ['typing', ['front:hola']],
    ]);
  });
});
