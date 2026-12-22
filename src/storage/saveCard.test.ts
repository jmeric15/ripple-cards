import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveCard } from './cards';
import { getDb } from './connection';
import type { StoredCard } from './db';

// Behaviour settled at Gate 1 and in the description that the acceptance cases don't pin.
const NOW = 1_800_000_000_000;
const SCHEDULE = { due: 9, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
const PERRO: StoredCard = {
  ...{ key: 'id:7', id: '7', front: 'perro', back: 'dog', example: 'El perro ladra' },
  ...{ notes: 'masc.', tags: ['a1'], archived: true, createdAt: 1, schedule: SCHEDULE },
};
const noId = () => 'app-unused';

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  await (await getDb()).put('cards', PERRO);
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

// Gate 1: "an archived card can be edited and stays archived"
it('keeps an archived card archived, with its tags and progress', async () => {
  const result = await saveCard(
    await getDb(),
    { front: 'perro', back: 'hound' },
    NOW,
    'id:7',
    noId,
  );
  const want = { ...PERRO, back: 'hound' };
  expect(result).toEqual({ status: 'saved', card: want });
  expect(await (await getDb()).get('cards', 'id:7')).toEqual(want);
});

// Gate 1: "an edit that changes nothing still writes the same card"
it('saves an edit that changes nothing as the same card', async () => {
  const fields = { front: 'perro', back: 'dog', example: 'El perro ladra', notes: 'masc.' };
  expect(await saveCard(await getDb(), fields, NOW, 'id:7', noId)).toEqual({
    status: 'saved',
    card: PERRO,
  });
});

// CardFields: "An example or notes left out keeps the stored one; a blank one is removed."
it.each([
  ['left out keeps', {}, { example: 'El perro ladra', notes: 'masc.' }],
  ['blank removes', { example: ' ', notes: '' }, { example: undefined, notes: undefined }],
])('an example or notes %s the stored one', async (_, extra, want) => {
  const fields = { front: 'perro', back: 'dog', ...extra };
  await saveCard(await getDb(), fields, NOW, 'id:7', noId);
  const stored = await (await getDb()).get('cards', 'id:7');
  expect({ example: stored?.example, notes: stored?.notes }).toEqual(want);
});
