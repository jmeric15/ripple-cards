import { describe, expect, it } from 'vitest';
import { renderToString } from 'preact-render-to-string';
import type { StoredCard } from '../storage/db';
import { CardFormView, fieldsFrom } from './CardForm';

const CARD: StoredCard = {
  ...{ key: 'id:app-1', id: 'app-1', front: 'perro', back: 'dog', notes: 'masc.' },
  ...{ tags: ['a1'], archived: false, createdAt: 1 },
};

describe('fieldsFrom', () => {
  // Edit mode starts from the card; a missing example becomes '' so saving it stays blank.
  it('takes the four fields of a card, and nothing else', () => {
    expect(fieldsFrom(CARD)).toEqual({ front: 'perro', back: 'dog', example: '', notes: 'masc.' });
  });

  it('starts an add blank', () => {
    expect(fieldsFrom()).toEqual({ front: '', back: '', example: '', notes: '' });
  });
});

describe('CardFormView while saving', () => {
  const props = { heading: 'Add a word', fields: fieldsFrom(CARD), onField: () => {} };
  const view = (busy: boolean, error?: string) =>
    renderToString(
      <CardFormView {...props} onSave={() => {}} onCancel={() => {}} busy={busy} error={error} />,
    );

  // Disabling the focused field would close the iOS keyboard when Return saves.
  it('keeps the fields enabled while busy', () => {
    expect(view(true)).not.toMatch(/<(input|textarea)\b[^>]*\bdisabled\b/);
  });

  it('points every field at the error while there is one', () => {
    const page = view(false, 'Type its meaning.');
    const fields = page.match(/<(input|textarea)\b[^>]*>/g) ?? [];
    expect(fields).toHaveLength(5); // Word, Meaning, Example, Notes and (M10 8.5) Deck
    for (const field of fields) expect(field).toContain('aria-describedby="card-form-error"');
    expect(page).toContain('id="card-form-error"');
    expect(view(false)).not.toContain('aria-describedby');
  });
});
