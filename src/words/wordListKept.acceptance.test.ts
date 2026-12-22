import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import type { KeptReasks } from '../today/session';
import { keptAfterEdit } from '../today/TodayScreen';

// Acceptance, plan step 4 ("**Kept re-asks:** an edit that moves a word's key ... calls
// `onEdited(from, to)` ... With no round running, `keptAfterEdit` re-keys the kept re-ask, so
// Continue still asks it"). request.md 5.4 (M5 message): "Editing a card never cuts it off from its
// history". Existing behaviour that the list's edit relies on: these may already pass.
const TODAY = '2026-12-22';
const NOW = 1_800_000_000_000;
const HOLA: StoredCard = {
  ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false },
  createdAt: 5,
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  await (await getDb()).put('cards', HOLA);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('a Word list edit that moves a key keeps its re-ask (plan step 4)', () => {
  it('re-keys the kept re-ask when no round is running', async () => {
    const kept: KeptReasks = { day: TODAY, keys: [HOLA.key, 'front:otro'] };
    const saved = await saveWord({ front: 'ola', back: 'hello' }, NOW, HOLA.key);
    if (!saved.ok || !saved.from)
      throw new Error(`expected a re-keyed save: ${JSON.stringify(saved)}`);
    expect(saved.from).toBe(HOLA.key);
    const next = keptAfterEdit(kept, [], saved.from, saved.card.key);
    expect(next.day).toBe(TODAY);
    expect([...next.keys].sort()).toEqual(['front:otro', saved.card.key].sort());
  });

  // No `from`: onEdited isn't called, so the kept re-asks stay as they are.
  it('a list edit that keeps the key reports no move', async () => {
    const saved = await saveWord({ front: 'hola', back: 'hi' }, NOW, HOLA.key);
    expect(saved).toMatchObject({ ok: true, card: { key: HOLA.key, back: 'hi' } });
    expect((saved as { from?: string }).from).toBeUndefined();
  });
});
