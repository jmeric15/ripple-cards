import { describeError } from '../import/importActions';
import { saveCard, type CardFields, type SaveResult } from '../storage/cards';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';

export type SaveWordResult =
  { ok: true; card: StoredCard; from?: string } | { ok: false; message: string };

/** What the card form says for each refusal of `saveCard`. */
function refusalMessage(refusal: Exclude<SaveResult, { status: 'saved' }>): string {
  switch (refusal.status) {
    case 'empty':
      return refusal.field === 'front' ? 'Type the word.' : 'Type its meaning.';
    case 'duplicate': {
      const { front, archived } = refusal.card;
      const hint = archived ? " It's archived: paste it with its meaning to bring it back." : '';
      return `There's already a card for "${front}".${hint}`;
    }
    case 'missing':
      return 'This word was changed somewhere else. Go back and open it again.';
  }
}

/** Adds a word (no `key`) or edits the word with `key`, for the card form. Never throws. */
export async function saveWord(
  fields: CardFields,
  now: number,
  key?: string,
): Promise<SaveWordResult> {
  try {
    const result = await saveCard(await getDb(), fields, now, key);
    if (result.status !== 'saved') return { ok: false, message: refusalMessage(result) };
    const { card, from } = result;
    return from ? { ok: true, card, from } : { ok: true, card };
  } catch (error) {
    return { ok: false, message: describeError('save the word', error) };
  }
}
