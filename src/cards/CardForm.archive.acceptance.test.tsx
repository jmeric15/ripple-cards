import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, classes, text } from '../today/testVnodes';
import { CardFormScreen, CardFormView } from './CardForm';

// Acceptance, plan step 4 ("**Edit:** ... The form's new `onArchive?` prop adds an **Archive word**
// ghost button under Cancel, in edit mode only."). request.md "This PR": "Archive and unarchive
// from here"; 5.5 "Delete = archive ... from the word list and its edit form".
const noop = () => {};
type Props = Parameters<typeof CardFormView>[0];
const FIELDS = { front: 'perro', back: 'dog', example: '', notes: '' };
const props = (over: Partial<Props> = {}): Props => ({
  ...{ heading: 'Edit word', fields: FIELDS, onField: noop, onSave: noop, onCancel: noop },
  ...{ busy: false },
  ...over,
});
const PERRO: StoredCard = {
  ...{ key: 'front:perro', front: 'perro', back: 'dog', tags: [], archived: false },
  createdAt: 5,
};
const labels = (over: Partial<Props>) =>
  buttons(CardFormView(props(over))).map((b) => text(b).trim());
const strip = (html: string) => html.replace(/<[^>]*>/g, ' ');

describe('Archive word in the card form (plan step 4)', () => {
  it('is a ghost button right under Cancel when onArchive is given', () => {
    const found = labels({ onArchive: noop });
    expect(found.slice(-2)).toEqual(['Cancel', 'Archive word']);
    const archive = buttons(CardFormView(props({ onArchive: noop }))).at(-1)!;
    expect(classes(archive as never)).toContain('btn--ghost');
  });

  it('is absent without onArchive', () => {
    expect(labels({})).not.toContain('Archive word');
  });

  it('calls onArchive when tapped', () => {
    const onArchive = vi.fn();
    const archive = buttons(CardFormView(props({ onArchive }))).find(
      (b) => text(b).trim() === 'Archive word',
    );
    archive?.props.onClick?.();
    expect(onArchive).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['editing a word', PERRO, true],
    ['adding a word', undefined, false],
  ])('CardFormScreen %s: Archive word shown is %s', (_, card, shown) => {
    const html = renderToString(
      <CardFormScreen card={card} decks={[]} onSaved={noop} onCancel={noop} onArchive={noop} />,
    );
    expect(strip(html).includes('Archive word')).toBe(shown);
  });
});
