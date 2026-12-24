import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { getAllCards } from '../storage/db';
import { archiveMissing, importFileInto, readFile } from './importActions';

// Sources: plan.md Step 3 (importActions rules and test list); project-plan PR 5
// (`navigator.storage.persist()` on first import; missing cards offered for archiving).
const NOW = 1_800_000_000_000;
const csv = (text: string) => new File([text], 'cards.csv');
// M10 8.1c: importFile became readFile (the deck step) then importFileInto; one deck: My words.
const importFile = async (file: File, now: number, asked: boolean, storage?: StorageManager) => {
  const state = await readFile(file);
  if (state.status !== 'deck') return { state };
  return importFileInto(state.read, 'My words', now, asked, storage);
};
const THREE = csv('hola,hello\nadiós,goodbye\ngato,cat\n');
// The browser storage API is the external seam (plan Step 3): a fake that grants or denies.
const fakeStorage = (grant: boolean) => {
  const fake = { persisted: vi.fn(async () => false), persist: vi.fn(async () => grant) };
  const asked = () => fake.persisted.mock.calls.length + fake.persist.mock.calls.length;
  return { storage: fake as unknown as StorageManager, asked };
};
const failOpen = () =>
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new Error('open failed');
  });
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
// plan Step 2: tests using getDb() end by force-closing it, dropping the cached handle
afterEach(async () => {
  vi.restoreAllMocks();
  await closeShared();
  vi.unstubAllGlobals();
});

describe('importFile', () => {
  // plan Step 3 test: "import then summary state"
  it('imports the file and returns the done state with its summary', async () => {
    const { state } = await importFile(THREE, NOW, true, fakeStorage(true).storage);
    expect(state).toMatchObject({
      status: 'done',
      result: { summary: { added: 3, updated: 0, unchanged: 0, missing: [] }, fallback: false },
    });
  });

  // plan Step 3: persistence asked only after a non-null summary and only when not asked before
  it.each([
    ['first import, granted', THREE, false, true, 'persisted', 1],
    ['first import, denied', THREE, false, false, 'denied', 1],
    ['already asked', THREE, true, true, undefined, 0],
    ['no usable rows', csv('hola\nadiós\n'), false, true, undefined, 0],
  ])('persistence: %s', async (_, file, asked, grant, expected, calls) => {
    const fake = fakeStorage(grant);
    const { persistence } = await importFile(file, NOW, asked, fake.storage);
    expect(persistence).toBe(expected);
    expect(fake.asked() > 0).toBe(calls > 0);
  });

  // review r1: a refused persistence request must not turn a stored import into an error
  it('still reports the import when the persistence request fails', async () => {
    const storage = { persisted: () => Promise.reject(new Error('no')), persist: vi.fn() };
    const { state } = await importFile(THREE, NOW, false, storage as unknown as StorageManager);
    expect(state.status).toBe('done');
  });

  // plan Step 3: "an error returns { state: { status: 'error', message } }"
  it('returns the error state when the database cannot be opened', async () => {
    failOpen();
    const { state } = await importFile(THREE, NOW, true, fakeStorage(true).storage);
    expect(state).toEqual({ status: 'error', message: expect.stringMatching(/\S/) });
  });
});

// M10 8.1c review: a database that fails to open after the deck step must not leave a stuck screen.
it('importFileInto returns the error state when the database cannot be opened', async () => {
  const state = await readFile(THREE);
  if (state.status !== 'deck') throw new Error(`expected the deck step, got ${state.status}`);
  await closeShared();
  failOpen();
  const { state: after } = await importFileInto(state.read, 'My words', NOW, true);
  expect(after).toEqual({ status: 'error', message: expect.stringMatching(/\S/) });
});

describe('archiveMissing', () => {
  // plan Step 3: archive archives exactly the missing keys and returns N
  it('archives exactly the missing cards', async () => {
    const storage = fakeStorage(true).storage;
    await importFile(THREE, NOW, true, storage);
    const { state } = await importFile(csv('hola,hello\n'), NOW + 1, true, storage);
    const missing = state.status === 'done' ? (state.result.summary?.missing ?? []) : [];
    expect(missing.map((c) => c.front).sort()).toEqual(['adiós', 'gato']);
    expect(await archiveMissing(missing)).toBe(2);
    const cards = await getAllCards(await getDb());
    expect(
      cards
        .filter((c) => c.archived)
        .map((c) => c.front)
        .sort(),
    ).toEqual(['adiós', 'gato']);
  });
});
