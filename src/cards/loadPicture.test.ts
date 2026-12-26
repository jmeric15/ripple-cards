import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { loadPicture } from './cardActions';

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  await (await getDb()).put('pictures', { cardKey: 'id:c2', bytes: new ArrayBuffer(3) });
});
afterEach(async () => {
  vi.restoreAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

// The edit form opens without a picture rather than with an unhandled rejection.
it('gives no picture when the read fails', async () => {
  vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(() => {
    throw new DOMException('gone', 'InvalidStateError');
  });
  await expect(loadPicture('id:c2')).resolves.toBeUndefined();
});
