import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import type { Outcome } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { afterEditCancel, submitAnswer, type Step } from './Round';
import { withEditedCard, type Session } from './session';

// Acceptance, plan step 3 ("### 3. Editing inside the round") and "## Testing strategy" (Storage,
// against fake-indexeddb, items 1-2; the saved/cancel rule). request.md:234 "An **Edit** button in
// a round's answer panel. The edit updates the session's copy of the card too."; request.md:237
// "Editing a card never cuts it off from its history".
const NOW = 1_800_000_000_000;
const TODAY = '2026-12-22';
const SCHEDULE = { due: 9, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 };
// A front-keyed card (no id) in today's queue: editing its front moves its key (#60).
const HOLA: StoredCard = {
  ...{ key: 'front:hola', front: 'hola', back: 'hello', tags: [], archived: false },
  ...{ createdAt: 5, schedule: SCHEDULE },
};
const DAY: DayRecord = { day: TODAY, reviews: ['front:hola'], newCards: [], answered: {} };
const SESSION: Session = { pending: [{ card: HOLA, reask: false }], missed: 0 };

const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};
const day = async () => (await getDb()).get('days', TODAY);
const log = async () => (await getDb()).getAll('reviewLog');
/** Saves the form as CardFormScreen would, for the card the round is showing. */
const edit = async (fields: { front: string; back: string }) => {
  const result = await saveWord(fields, NOW, HOLA.key);
  if (!result.ok) throw new Error(`save refused: ${result.message}`);
  return result;
};

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const db = await getDb();
  await db.put('cards', HOLA);
  await db.put('days', DAY);
});
afterEach(async () => {
  await closeShared();
  vi.unstubAllGlobals();
});

describe('Save in the round records the given answer under the new key (plan step 3)', () => {
  // Testing strategy 1: "`saveWord` with a new front gives `from`"
  it('saveWord with a new front moves the card and gives from', async () => {
    const saved = await edit({ front: 'ola', back: 'hello' });
    expect(saved.from).toBe('front:hola');
    expect(saved.card.key).not.toBe('front:hola');
    expect(saved.card.front).toBe('ola');
  });

  // Testing strategy 2: "`withEditedCard`, then `submitAnswer` with the fixed outcome, records under
  // the new key, and the day's `answered` has it"; plan "Decision": "Save saves the card, then
  // records that outcome under the card's (possibly new) key, and moves on, exactly as Next would"
  it.each<Outcome>(['recognised', 'right', 'typo'])(
    'a %s answer lands under the new key',
    async (outcome) => {
      const saved = await edit({ front: 'ola', back: 'hello' });
      const key = saved.from ?? HOLA.key; // plan step 3, onSaved 1
      const next = withEditedCard(SESSION, key, saved.card);
      const result = await submitAnswer(next, outcome, TODAY, NOW);
      expect(result.error).toBeUndefined();
      expect(result.session.pending).toEqual([]); // moves on, as from Next
      expect((await day())?.answered).toEqual({ [saved.card.key]: outcome });
      const entries = await log();
      expect(entries.map((e) => [e.cardKey, e.outcome])).toEqual([[saved.card.key, outcome]]);
    },
  );

  // plan "Facts": "A stale key would be dropped silently, so tests must show the answer lands
  // under the new key" - the session's old copy records nothing, which is why the swap is needed.
  it('without the swap, the old session copy records nothing', async () => {
    await edit({ front: 'ola', back: 'hello' });
    await submitAnswer(SESSION, 'right', TODAY, NOW);
    expect((await day())?.answered).toEqual({});
    expect(await log()).toEqual([]);
  });

  // plan step 3, onSaved 1 "key = from ?? editing.card.key": an edit that keeps the key
  it('an edit of the back only keeps the key and records under it', async () => {
    const saved = await edit({ front: 'hola', back: 'hi' });
    expect(saved.from).toBeUndefined();
    const next = withEditedCard(SESSION, saved.from ?? HOLA.key, saved.card);
    const result = await submitAnswer(next, 'recognised', TODAY, NOW);
    expect(result.error).toBeUndefined();
    expect((await day())?.answered).toEqual({ 'front:hola': 'recognised' });
  });

  // plan "Decision": "A later re-ask of the same card (after a miss) uses the edited card"
  it('a miss is asked again later as the edited card', async () => {
    const saved = await edit({ front: 'ola', back: 'hi' });
    const next = withEditedCard(SESSION, saved.from ?? HOLA.key, saved.card);
    const result = await submitAnswer(next, 'wrong', TODAY, NOW);
    expect(result.session.pending).toEqual([{ card: saved.card, reask: true }]);
    expect((await day())?.answered).toEqual({ [saved.card.key]: 'wrong' });
  });
});

describe('afterEditCancel (plan step 3, testing strategy "the saved/cancel rule")', () => {
  const PICKED: Step = { revealed: false, pick: { index: 2, right: true } };
  const TYPED: Step = { revealed: false, typed: { text: 'helo', result: 'typo' } };

  // plan "Decision": "Cancel returns to the same answer panel, unchanged"
  it.each([
    ['a pick', PICKED],
    ['a typed answer', TYPED],
  ])('keeps the same step after %s when nothing was saved', (_, step) => {
    const editing = { card: HOLA, outcome: 'recognised' as Outcome, at: 0 };
    expect(afterEditCancel(editing, step)).toEqual({ step });
    expect(afterEditCancel(editing, step).step).toBe(step);
  });

  // plan step 3 "Cancel after `saved`: ... reset `step` to `freshStep()`. The edited card is asked
  // again from scratch"
  it.each([
    ['a pick', PICKED],
    ['a typed answer', TYPED],
  ])('starts a fresh step after %s once the card has saved', (_, step) => {
    const editing = {
      card: { ...HOLA, back: 'hi' },
      outcome: 'wrong' as Outcome,
      at: 0,
      saved: true as const,
    };
    expect(afterEditCancel(editing, step)).toEqual({ step: { revealed: false } });
  });
});
