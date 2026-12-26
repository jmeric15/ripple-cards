import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { buttons, elements, text } from '../today/testVnodes';
import { CardFormView, fieldsToSave, pictureToShow } from './CardForm';
import { pictureAlt } from './CardPicture';

// Acceptance, 18.3 plan v2 Step 3 (The card form's Picture field); lands with Step 3. Sources:
// - request.md:18 "add, show and back up a picture per card"; request.md:62-64 approved the
//   milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 284-285 "The card form gains "Add a picture"
//   (an `image/*` file input: Photo Library, Take Photo or Files on iPhone), a preview, Replace and
//   Remove; saved with the card's Save, never before"; 292 "(null removes)"; 308 alt text "Picture
//   for <meaning>"; 312 "VoiceOver reads the alt text".
// - plan:N = plan.md (v2) line N: 117-124 the view's props, 133-136 the pure helpers (names only).
// The hook (object URLs, the pick, Cancel) has no DOM here: local check L2 in checks.md.
const noop = () => {};
type Props = Parameters<typeof CardFormView>[0];
const FIELDS = { front: 'perro', back: 'dog', example: '', notes: '' };
const props = (over: Partial<Props> = {}): Props => ({
  ...{ heading: 'Edit word', fields: FIELDS, onField: noop, onSave: noop, onCancel: noop },
  ...{ busy: false },
  ...over,
});
const html = (over: Partial<Props> = {}) => renderToString(<CardFormView {...props(over)} />);
const shown = (page: string) => page.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const fileInputs = (page: string) => page.match(/<input\b[^>]*type="file"[^>]*>/g) ?? [];
const PICTURE_URL = 'blob:http://localhost:5173/3f2a';
const CAT = new File([new Uint8Array([0xff, 0xd8])], 'cat.jpg', { type: 'image/jpeg' });

describe('the Picture field (milestone:284-285)', () => {
  // "Photo Library, Take Photo or Files": any image, and no `capture` (straight to the camera)
  it('with no picture, Add a picture opens the picker for any image', () => {
    const page = html();
    expect(shown(page)).toContain('Add a picture');
    expect(fileInputs(page)).toHaveLength(1);
    expect(fileInputs(page)[0]).toContain('accept="image/*"');
    expect(fileInputs(page)[0]).not.toMatch(/\bcapture\b/);
    expect(page).not.toMatch(/<img\b/);
    expect(shown(page)).not.toMatch(/Replace|Remove/);
  });

  it('with a picture, shows the preview, Replace and Remove, and no Add a picture', () => {
    const page = html({ pictureUrl: PICTURE_URL });
    const img = /<img\b[^>]*>/.exec(page)?.[0] ?? '';
    expect(img).toContain(`src="${PICTURE_URL}"`);
    expect(img).toContain('alt="Picture for dog"'); // milestone:308, 312
    expect(shown(page)).toMatch(/Replace/);
    expect(shown(page)).not.toContain('Add a picture');
    expect(fileInputs(page)).toHaveLength(1); // Replace picks a new file
    expect(fileInputs(page)[0]).toContain('accept="image/*"');
    expect(fileInputs(page)[0]).not.toMatch(/\bcapture\b/);
    const all = buttons(CardFormView(props({ pictureUrl: PICTURE_URL })));
    expect(all.filter((b) => /Remove/.test(text(b)))).toHaveLength(1);
  });

  it.each([
    ['Add a picture', undefined],
    ['Replace', PICTURE_URL],
  ])('%s hands the chosen file to onPicture', (_, pictureUrl) => {
    const onPicture = vi.fn();
    const input = elements(CardFormView(props({ pictureUrl, onPicture }))).find(
      (el) => el.type === 'input' && el.props.type === 'file',
    );
    const change = (input?.props.onChange ?? input?.props.onInput) as (e: unknown) => void;
    change({ currentTarget: { files: [CAT], value: 'C:\\fakepath\\cat.jpg' } });
    expect(onPicture).toHaveBeenCalledWith(CAT);
  });

  it('Remove calls onRemovePicture', () => {
    const onRemovePicture = vi.fn();
    const view = CardFormView(props({ pictureUrl: PICTURE_URL, onRemovePicture }));
    buttons(view)
      .find((b) => /Remove/.test(text(b)))
      ?.props.onClick?.();
    expect(onRemovePicture).toHaveBeenCalledTimes(1);
  });
});

describe('pictureAlt (milestone:308 "Picture for <meaning>", 312)', () => {
  it('names the meaning', () => {
    expect(pictureAlt('dog')).toBe('Picture for dog');
  });
});

// milestone:285 "saved with the card's Save, never before": until Save, the preview shows what Save
// would keep: a new pick, nothing after Remove, else the stored picture
describe('pictureToShow', () => {
  const STORED = new Uint8Array([1]).buffer;
  const PICKED = new Uint8Array([2]).buffer;
  it.each<
    [string, ArrayBuffer | undefined, ArrayBuffer | null | undefined, ArrayBuffer | undefined]
  >([
    ['nothing stored, untouched: none', undefined, undefined, undefined],
    ['stored, untouched: the stored one', STORED, undefined, STORED],
    ['nothing stored, removed: none', undefined, null, undefined],
    ['stored, removed: none', STORED, null, undefined],
    ['nothing stored, picked: the pick', undefined, PICKED, PICKED],
    ['stored, picked: the pick', STORED, PICKED, PICKED],
  ])('%s', (_, stored, picked, expected) => {
    expect(pictureToShow(stored, picked) ?? undefined).toBe(expected);
  });
});

// milestone:292 `picture?: ArrayBuffer | null` (null removes); left out keeps (Step 2's tests). The
// text fields and deck go as today: an edit in the same deck sends no deck (CardForm.tsx:128-131).
describe('fieldsToSave', () => {
  const CARD: StoredCard = {
    ...{ key: 'id:c1', id: 'c1', front: 'perro', back: 'dog', deck: 'Spanish' },
    ...{ tags: [], archived: false, createdAt: 1 },
  };
  const TEXT = { front: 'perro', back: 'a dog', example: 'Mi perro', notes: '' };

  it('an untouched picture is left out, so Save keeps the stored one', () => {
    const sent = fieldsToSave(CARD, TEXT, 'Spanish', undefined);
    expect(sent).toEqual(TEXT);
    expect(sent.picture).toBeUndefined();
  });

  it('Remove sends null', () => {
    expect(fieldsToSave(CARD, TEXT, 'Spanish', null)).toEqual({ ...TEXT, picture: null });
  });

  it('a new picture sends its bytes, with a new word’s deck', () => {
    const picked = new Uint8Array([0xff, 0xd8, 7]).buffer;
    const sent = fieldsToSave(undefined, TEXT, 'Spanish', picked);
    expect(sent).toEqual({ ...TEXT, deck: 'Spanish', picture: picked });
    expect(sent.picture).toBe(picked);
  });
});
