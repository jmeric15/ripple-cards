import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DECK } from '../decks/deck';
import { getDb } from '../storage/connection';
import { text } from '../today/testVnodes';
import { pasteCards } from './importActions';
import { ImportView } from './ImportScreen';

// 17.3 code review round 1 #2: lines a paste joined to the line above are listed in its report.
type Props = Parameters<typeof ImportView>[0];
const noop = () => {};
const SUMMARY = { added: 1, updated: 0, unchanged: 0, missing: [], inOtherDecks: 0 };
const report = (joined?: { line: number; onto: number }[]) =>
  text(
    ImportView({
      ...{ installed: true, onPick: noop, onPaste: noop, onAddDeck: noop },
      ...{ onArchive: noop, onRetry: noop, onDone: noop },
      state: {
        ...{ status: 'done', source: 'paste', deck: DEFAULT_DECK },
        result: { summary: SUMMARY, skipped: [], duplicates: [], fallback: false, joined },
      },
    } as unknown as Props),
  ).replace(/\s+/g, ' ');

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.unstubAllGlobals();
});

describe('the paste report lists joined lines', () => {
  it('shows "Added to the line above" with each line', () => {
    const shown = report([
      { line: 4, onto: 3 },
      { line: 5, onto: 3 },
    ]);
    expect(shown).toContain('Added to the line above');
    expect(shown).toContain('Line 4: added to line 3');
    expect(shown).toContain('Line 5: added to line 3');
  });

  it('shows no such list when nothing was joined', () => {
    expect(report([])).not.toContain('Added to the line above');
    expect(report(undefined)).not.toContain('Added to the line above');
  });

  it("carries pasteCards' joined lines into its result", async () => {
    const storage = { persisted: async () => true, persist: async () => true };
    const outcome = await pasteCards(
      'рыба\tfish\nдом - house',
      1_800_000_000_000,
      DEFAULT_DECK,
      true,
      storage as unknown as StorageManager,
    );
    expect(outcome).toMatchObject({ state: { result: { joined: [{ line: 2, onto: 1 }] } } });
  });
});
