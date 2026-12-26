import { describe, expect, it } from 'vitest';
import { renderToString } from 'preact-render-to-string';
import type { StoredCard } from '../storage/db';
import { CardFormView, fieldsFrom } from './CardForm';
import { pictureAlt } from './CardPicture';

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
  const view = (
    busy: boolean,
    error?: string,
    more: { pictureUrl?: string; shrinking?: boolean } = {},
  ) =>
    renderToString(
      <CardFormView
        {...props}
        {...more}
        onSave={() => {}}
        onCancel={() => {}}
        busy={busy}
        error={error}
      />,
    );
  const typed = (page: string) =>
    (page.match(/<(input|textarea)\b[^>]*>/g) ?? []).filter((tag) => !tag.includes('type="file"'));

  // Disabling the focused field would close the iOS keyboard when Return saves; a file input holds
  // no keyboard, so the picture's pickers may wait (18.3).
  it('keeps the typed fields enabled while busy', () => {
    const fields = typed(view(true));
    expect(fields).toHaveLength(5);
    for (const field of fields) expect(field).not.toMatch(/\bdisabled\b/);
  });

  it('holds the picture buttons while busy, so a pick or Remove waits for the save', () => {
    const page = view(true, undefined, { pictureUrl: 'blob:x' });
    expect(page).toMatch(/<input\b[^>]*type="file"[^>]*\bdisabled\b/);
    expect(page).toMatch(/<button\b[^>]*\bdisabled\b[^>]*>\s*Remove picture/);
  });

  // Gate 1 answer 3: the meaning trimmed; a blank one leaves "Picture", never "Picture for".
  it('names the picture after its trimmed meaning, or just Picture', () => {
    expect(pictureAlt('  dog ')).toBe('Picture for dog');
    expect(pictureAlt('  ')).toBe('Picture');
  });

  // A slow or stuck decode mustn't trap the owner in the form (18.3 code review c1-6).
  it('holds Save and the picture buttons while shrinking, but never Cancel', () => {
    const page = view(false, undefined, { pictureUrl: 'blob:x', shrinking: true });
    expect(page).toMatch(/<button type="submit"[^>]*\bdisabled\b/);
    expect(page).toMatch(/<input\b[^>]*type="file"[^>]*\bdisabled\b/);
    expect(page).toMatch(/<button\b[^>]*\bdisabled\b[^>]*>\s*Remove picture/);
    expect(page).not.toMatch(/<button\b[^>]*\bdisabled\b[^>]*>\s*Cancel/);
  });

  it('says a picked picture is being made small only while it is', () => {
    const status = (page: string) => /<p class="muted" role="status">([^<]*)<\/p>/.exec(page)?.[1];
    expect(status(view(true, undefined, { shrinking: true }))).toBe('Making the picture small…');
    expect(status(view(false))).toBe('');
  });

  it('points every field at the error while there is one', () => {
    const page = view(false, 'Type its meaning.');
    const fields = page.match(/<(input|textarea)\b[^>]*>/g) ?? [];
    expect(fields).toHaveLength(6); // Word, Meaning, Example, Notes, (M10 8.5) Deck, (18.3) Picture
    for (const field of fields) expect(field).toContain('aria-describedby="card-form-error"');
    expect(page).toContain('id="card-form-error"');
    expect(view(false)).not.toContain('aria-describedby');
  });
});
