import { describe, expect, it } from 'vitest';
import { readAnkiNotes, type AnkiNote } from './anki';
import { ApkgRefusal } from './refusal';
import {
  collectionEntry,
  dummyEntry,
  exportedPackage,
  metaEntry,
  openPackage,
  type TestCollection,
} from './testAnki';
import type { TestEntry } from './testZip';
import { openZip, type Zip } from './zip';

// Acceptance, 19.1b plan v2 Step 1 (the Anki layer). Sources: request.md:19 "M19 Anki .apkg
// import, all in the browser"; request.md:82-84 (Q7) "first = front, second = back, the rest into
// notes … cloze skipped", so fields go by position and cloze is flagged; milestone:N =
// .git/ripple-m17-20-plan.md line N: 102-112 (R3: both export formats and their tables), 340-349
// (19.1b); plan:N = the part plan v2, line N. Unsettled 1, 2, 4 and 5 are tested as the plan
// recommends (index.md). Refusals are pinned as ApkgRefusal, with a message only where plan Step 2
// quotes one.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL) => Uint8Array<ArrayBuffer>;
};

const NEWER_ANKI =
  "This deck comes from a newer Anki. Export it again with 'Support older Anki versions' ticked.";
const NOT_A_PACKAGE = "This file isn't an Anki deck package.";

/** The ApkgRefusal reading `zip` rejects with; any other outcome fails the test. */
async function refusalOf(zip: Zip): Promise<ApkgRefusal> {
  const outcome = await readAnkiNotes(zip).then(
    (notes) => notes,
    (error: unknown) => error,
  );
  expect(outcome).toBeInstanceOf(ApkgRefusal);
  return outcome as ApkgRefusal;
}

const fixture = async (name: string) =>
  openZip(new Blob([readFileSync(new URL(`./fixtures/${name}`, import.meta.url))]));

// Read from both R3 packages with Python's zipfile, compression.zstd and sqlite3 (checks.md):
// three new notes, due 1, 2, 3 in note id order, every card in Russian::Basics
const R3_NOTES: AnkiNote[] = [
  {
    fields: ['привет', 'hello<br><img src="cat & dog.png"> [sound:privet.mp3]'],
    tags: ['greet', 'ru'],
    deck: 'Russian::Basics',
    cloze: false,
  },
  { fields: ['кошка', 'cat\twith tab'], tags: [], deck: 'Russian::Basics', cloze: false },
  {
    fields: ['{{c1::Москва}} is the capital of {{c2::Russia::country}}', ''],
    tags: [],
    deck: 'Russian::Basics',
    cloze: true,
  },
];

describe('the real Anki 26.11 packages (plan:92-95, milestone:348)', () => {
  // plan:46-47: every export carries a dummy collection.anki2 that must never be imported
  it.each([
    ['anki-latest.apkg', 'the default: meta 3, zstd collection.anki21b, schema 18'],
    ['anki-legacy.apkg', 'older Anki: meta 2, deflated collection.anki21, schema 11'],
  ])('reads %s (%s) as Python does, never the dummy note', async (name) => {
    const notes = await readAnkiNotes(await fixture(name));
    expect(notes).toEqual(R3_NOTES);
    expect(JSON.stringify(notes)).not.toContain('Please update');
  });
});

// Ids in ranges of their own (note types 1xx, decks 2xx, notes 1–9, cards 1xxx), so a reader that
// mixes them up can't match by chance
const BASIC = { id: 101 };
const CLOZE = { id: 102, cloze: true };
// Image Occlusion is kind 1 too, plus original_stock_kind 6 (field 9; Anki's notetypes.proto)
const IMAGE_OCCLUSION = { id: 103, cloze: true, config: Uint8Array.of(0x08, 0x01, 0x48, 0x06) };
const WORDS = { id: 201, name: 'Words' };
const HOME = { id: 202, name: 'Russian::Verbs' };
const FILTERED = { id: 203, name: 'Filtered Deck 1' };
const GONE = 299; // no deck has this id

/** A Basic note in Words with one new card (id 1000 + note id). */
const basicNote = (id: number, fields: string[], tags?: string): TestCollection => ({
  notetypes: [BASIC],
  decks: [WORDS],
  notes: [{ id, mid: BASIC.id, fields, tags }],
  cards: [{ id: 1000 + id, nid: id, did: WORDS.id }],
});
/** The AnkiNote of a note, given what differs from a Basic note in Words with no tags. */
const read = (fields: string[], differs: Partial<AnkiNote> = {}): AnkiNote => ({
  fields,
  tags: [],
  deck: WORDS.name,
  cloze: false,
  ...differs,
});

describe.each(['latest', 'legacy'] as const)('a %s export built in memory', (format) => {
  const readNotes = async (collection: TestCollection) =>
    readAnkiNotes(await exportedPackage(format, collection));

  // plan:19 "fields' HTML in the note type's order (flds split at 0x1f), unchanged"; plan:100
  it('splits fields at 0x1f, keeping HTML, a tab, a newline and an empty last one', async () => {
    const fields = ['<b>кошка</b>&nbsp;', 'cat\twith tab', 'one<br>\ntwo', ''];
    expect(await readNotes(basicNote(1, fields))).toEqual([read(fields)]);
  });

  // plan:21, 73-74 "split at spaces and U+3000 (as Anki's split_tags) … empties dropped", "in
  // stored order"; plan:100
  it('splits tags at spaces and U+3000, drops the empties, keeps their stored order', async () => {
    const notes = await readNotes(basicNote(1, ['кошка'], '  zebra\u3000\u3000apple  verb\u3000'));
    expect(notes).toEqual([read(['кошка'], { tags: ['zebra', 'apple', 'verb'] })]);
  });

  // plan:22-24 "levels joined with '::'", plan:66-67; milestone:346 "0x1f in names read as ::"
  it('reads a nested deck’s name with :: between its levels', async () => {
    const deck = { id: 204, name: 'Russian::Basics::Verbs' };
    const notes = await readNotes({
      ...basicNote(1, ['идти']),
      decks: [WORDS, deck],
      cards: [{ id: 1001, nid: 1, did: deck.id }],
    });
    expect(notes).toEqual([read(['идти'], { deck: deck.name })]);
  });

  // plan:22, 68, 71-72: the lowest ord, since in R3 an ord-1 card has the lower id; plan:98
  it('takes the deck of the card with the lowest ord, stored between higher ones', async () => {
    const notes = await readNotes({
      ...basicNote(1, ['кошка', 'cat']),
      decks: [WORDS, HOME],
      cards: [
        { id: 1001, nid: 1, did: HOME.id, ord: 2 },
        { id: 1002, nid: 1, did: WORDS.id, ord: 0 },
        { id: 1003, nid: 1, did: HOME.id, ord: 1 },
      ],
    });
    expect(notes).toEqual([read(['кошка', 'cat'])]);
  });

  // plan:23 "the card's original deck when it is in a filtered deck", plan:68-71; plan:99
  it.each([
    ['its home deck (odid) while it sits in a filtered deck', HOME.id, HOME.name],
    ['the filtered deck when odid names a deck the package lacks', GONE, FILTERED.name],
  ])('takes %s', async (_, odid, deck) => {
    const notes = await readNotes({
      ...basicNote(1, ['кошка']),
      decks: [HOME, FILTERED],
      cards: [{ id: 1001, nid: 1, did: FILTERED.id, odid }],
    });
    expect(notes).toEqual([read(['кошка'], { deck })]);
  });

  // plan:24 "'' when the note has no card or the deck is gone" (Unsettled 2); plan:102
  it('gives deck "" to a note whose card’s deck is gone and to one with no card', async () => {
    const notes = await readNotes({
      ...basicNote(1, ['кошка']),
      notes: [
        { id: 1, mid: BASIC.id, fields: ['кошка'] },
        { id: 2, mid: BASIC.id, fields: ['собака'] },
      ],
      cards: [{ id: 1001, nid: 1, did: GONE }],
    });
    expect(notes).toEqual([read(['кошка'], { deck: '' }), read(['собака'], { deck: '' })]);
  });

  // plan:75-76 "a missing note type reads as not cloze" (Unsettled 1); plan:101
  it('keeps a note whose note type is missing, as not cloze', async () => {
    const notes = await readNotes({
      ...basicNote(1, ['кошка']),
      notetypes: [CLOZE],
      notes: [{ id: 1, mid: 777, fields: ['кошка'] }],
    });
    expect(notes).toEqual([read(['кошка'])]);
  });

  // milestone:346-349 "Cloze and Image Occlusion types are flagged", "a package with only cloze
  // notes"; plan:25-26, 58-62; plan:97
  it('flags every note of a package of Cloze and Image Occlusion notes as cloze', async () => {
    const notes = await readNotes({
      notetypes: [CLOZE, IMAGE_OCCLUSION],
      decks: [WORDS],
      notes: [
        { id: 1, mid: CLOZE.id, fields: ['{{c1::Москва}}', ''] },
        { id: 2, mid: IMAGE_OCCLUSION.id, fields: ['{{c1::image-occlusion:rect}}', '<img>'] },
      ],
      cards: [
        { id: 1001, nid: 1, did: WORDS.id, due: 1 },
        { id: 1002, nid: 2, did: WORDS.id, due: 2 },
      ],
    });
    expect(notes).toEqual([
      read(['{{c1::Москва}}', ''], { cloze: true }),
      read(['{{c1::image-occlusion:rect}}', '<img>'], { cloze: true }),
    ]);
  });

  // milestone:349 "an empty deck"; plan:97 "an empty deck (no notes) → []"
  it('reads a deck with no notes as no notes', async () => {
    expect(await readNotes({ notetypes: [BASIC, CLOZE], decks: [WORDS] })).toEqual([]);
  });

  // plan:28, 76-79: notes whose first card is new by that card's due, then the rest; ties and the
  // rest by note id (Unsettled 4); plan:98-99. Card ids run against both orders.
  it('lists notes whose first card is new by its due, ties by note id, then the rest', async () => {
    const card = (id: number, nid: number, ord: number, type: number, due: number) => {
      return { id, nid, did: WORDS.id, ord, type, due };
    };
    const notes = await readNotes({
      notetypes: [BASIC],
      decks: [WORDS],
      notes: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, mid: BASIC.id, fields: [`note ${id}`] })),
      cards: [
        card(1010, 1, 0, 2, 3), // in review
        card(1020, 2, 0, 0, 30),
        card(1040, 3, 0, 0, 10),
        card(1030, 4, 0, 0, 10), // due as note 3's: note id first
        card(1051, 5, 0, 1, 1), // learning; its later card is new, due 0
        card(1050, 5, 1, 0, 0),
        // note 6 has no card
        card(1071, 7, 0, 0, 20), // new; its later card is in review
        card(1070, 7, 1, 2, 5),
      ],
    });
    expect(notes.map((note) => note.fields[0])).toEqual(
      [3, 4, 7, 2, 1, 5, 6].map((id) => `note ${id}`),
    );
  });
});

// plan:57-59 "keyed by the object key …; a model's own id isn't read, since genanki writes it as a
// string"; plan:66 decks by key too; genanki writes no meta and one collection.anki2 (plan:48)
it('matches JSON note types and decks by key, though their ids are strings (genanki)', async () => {
  const models = JSON.stringify({ 1607392319: { id: '1607392319', name: 'Cloze', type: 1 } });
  const decks = JSON.stringify({ 2059400110: { id: '2059400110', name: 'Words' } });
  const zip = await openPackage([
    collectionEntry('collection.anki2', {
      notes: [{ id: 1, mid: 1607392319, fields: ['{{c1::кошка}}', ''] }],
      cards: [{ id: 1001, nid: 1, did: 2059400110 }],
      sql: `UPDATE col SET models = '${models}', decks = '${decks}'`,
    }),
  ]);
  expect(await readAnkiNotes(zip)).toEqual([read(['{{c1::кошка}}', ''], { cloze: true })]);
});

describe('notetypes.config, a protobuf whose field 1 is kind (plan:59-65)', () => {
  const MINUS_ONE = [...new Array<number>(9).fill(0xff), 0x01]; // as a varint: 10 bytes
  // plan:103 "a config with fields 10 and 255 and no field 1 (not cloze), a 10-byte varint skipped"
  it.each([
    // original_id (field 10) and other (field 255, whose tag takes two bytes)
    ['fields 10 and 255 but no kind: not cloze', [0x50, 0x01, 0xfa, 0x0f, 0x02, 0xab, 0xcd], false],
    ['original_id −1 (10 bytes), then kind 1', [0x50, ...MINUS_ONE, 0x08, 0x01], true],
    // Fields 20 (wire type 1: 8 bytes) and 21 (wire type 5: 4 bytes), unknown to Anki 26.11
    [
      '64- and 32-bit fields, then kind 1',
      [0xa1, 0x01, 1, 2, 3, 4, 5, 6, 7, 8, 0xad, 0x01, 1, 2, 3, 4, 0x08, 0x01],
      true,
    ],
    // plan:60 "absent = 0 = normal"
    ['no fields at all: not cloze', [], false],
  ])('reads a config of %s', async (_, bytes, cloze) => {
    const config = Uint8Array.from(bytes);
    const collection = { ...basicNote(1, ['кошка']), notetypes: [{ id: BASIC.id, config }] };
    const notes = await readAnkiNotes(await exportedPackage('latest', collection));
    expect(notes).toEqual([read(['кошка'], { cloze })]);
  });
});

describe('which collection a package is read from (plan:42-48, milestone:342-344)', () => {
  /** A collection whose one note says where it was read from. */
  const from = (where: string) => basicNote(1, [where]);
  const wordsIn = async (entries: TestEntry[]) =>
    (await readAnkiNotes(await openPackage(entries))).map((note) => note.fields[0]);

  // Anki 2.0: no meta and only collection.anki2 (plan:48, 95-96)
  it('reads collection.anki2 when there is no meta and nothing else', async () => {
    expect(await wordsIn([collectionEntry('collection.anki2', from('anki2'))])).toEqual(['anki2']);
  });

  // Anki 2.1 before 2.1.50: no meta, collection.anki21 beside the dummy (plan:48, 96)
  it('reads collection.anki21 before the dummy anki2 when there is no meta', async () => {
    const entries = [collectionEntry('collection.anki21', from('anki21')), dummyEntry()];
    expect(await wordsIn(entries)).toEqual(['anki21']);
  });

  // plan:43-45 "1 → collection.anki2, 2 → collection.anki21, 3 → collection.anki21b"
  it.each([
    [1, 'collection.anki2'],
    [2, 'collection.anki21'],
    [3, 'collection.anki21b'],
  ] as const)(
    'reads the collection meta version %i names, beside the other two',
    async (version, name) => {
      const words = await wordsIn([
        metaEntry(version),
        collectionEntry('collection.anki21b', from('collection.anki21b')),
        collectionEntry('collection.anki21', from('collection.anki21')),
        collectionEntry('collection.anki2', from('collection.anki2')),
      ]);
      expect(words).toEqual([name]);
    },
  );

  // plan:62-65: meta goes through the same protobuf reader, which skips fields it doesn't know
  it('finds meta’s version after a field it doesn’t know', async () => {
    const meta = { name: 'meta', data: Uint8Array.of(0x12, 0x01, 0x78, 0x08, 0x03) };
    const anki21b = collectionEntry('collection.anki21b', from('anki21b'));
    expect(await wordsIn([meta, anki21b, dummyEntry()])).toEqual(['anki21b']);
  });
});

describe('refusals (plan:28-30, 44-52, 63-65, 80-84)', () => {
  const anki21b = () => collectionEntry('collection.anki21b', basicNote(1, ['кошка']));
  const anki21 = () => collectionEntry('collection.anki21', basicNote(1, ['кошка']));

  // plan:44-47: any version but 1, 2 or 3, as Anki refuses it (Unsettled 5)
  it.each([
    ['version 4', metaEntry(4)],
    ['version 0', metaEntry(0)],
    ['with no version (empty)', { name: 'meta', data: new Uint8Array() }],
  ])('refuses meta %s as from a newer Anki, though collections are there', async (_, meta) => {
    const zip = await openPackage([meta, anki21b(), anki21(), dummyEntry()]);
    expect((await refusalOf(zip)).message).toBe(NEWER_ANKI);
  });

  // plan:48-49 "No meta → collection.anki21 if present, else collection.anki2. The named file
  // missing → refused"
  it.each([
    ['meta 3 and only the dummy anki2', () => [metaEntry(3), dummyEntry()]],
    ['meta 2 beside anki21b and the dummy', () => [metaEntry(2), anki21b(), dummyEntry()]],
    ['no meta and only collection.anki21b', () => [anki21b()]],
    ['no meta and no collection', () => [{ name: 'media', data: '{}' }]],
  ])('refuses a package with %s as not an Anki deck package', async (_, entries) => {
    const zip = await openPackage(entries());
    expect((await refusalOf(zip)).message).toBe(NOT_A_PACKAGE);
  });

  // plan:49-52 "every error fzstd throws (ZstdError, or a RangeError from a corrupted content-size
  // field) → damaged; empty bytes … sqlite.ts then refuses them"; plan:104
  const frame = anki21b().data as Uint8Array;
  // A single-segment header (descriptor 0xA0) claiming 2^31 bytes in a 4-byte content size
  const hugeSize = frame.slice();
  hugeSize.set([0xa0, 0x00, 0x00, 0x00, 0x80], 4);
  const noMagic = frame.slice();
  noMagic[0] ^= 0xff;
  it.each([
    ['cut off halfway', frame.slice(0, Math.floor(frame.length / 2))],
    ['whose header claims a 2 GiB content size', hugeSize],
    ['without the zstd magic number', noMagic],
    ['of no bytes', new Uint8Array()],
  ])('refuses a collection.anki21b %s as damaged', async (_, data) => {
    await refusalOf(await openPackage([metaEntry(3), { name: 'collection.anki21b', data }]));
  });

  // plan:63-65 "wire types 3, 4, 6, 7 or a field running past the end → damaged"; plan:104-105
  it.each([
    ['a varint cut short', [0x08]],
    ['a varint whose last byte says more follows', [0x50, 0xff]],
    ['a length running past the end', [0x1a, 0x05, 0x2e]],
    ['a 64-bit field cut short', [0xa1, 0x01, 0x01, 0x02, 0x03]],
    ['a 32-bit field cut short', [0xad, 0x01, 0x01]],
    ['wire type 3', [0x13, 0x08, 0x01]],
    ['wire type 4', [0x14, 0x08, 0x01]],
    ['wire type 6', [0x16, 0x08, 0x01]],
    ['wire type 7', [0x17, 0x08, 0x01]],
  ])('refuses a notetype config with %s as damaged', async (_, bytes) => {
    const config = Uint8Array.from(bytes);
    const collection = { ...basicNote(1, ['кошка']), notetypes: [{ id: BASIC.id, config }] };
    await refusalOf(await exportedPackage('latest', collection));
  });

  it('refuses a meta cut short as damaged', async () => {
    await refusalOf(await openPackage([{ name: 'meta', data: Uint8Array.of(0x08) }, anki21b()]));
  });

  // plan:80-84: strings, numbers, a Uint8Array, JSON objects of objects with a string name and
  // (models) a numeric type; anything else → damaged. Column affinity keeps each value as written.
  it.each([
    ['latest', 'flds a blob', "UPDATE notes SET flds = X'6B6F'"],
    ['latest', 'tags a blob', "UPDATE notes SET tags = X'20'"],
    ['latest', 'notes.mid text', "UPDATE notes SET mid = 'basic'"],
    ['latest', 'cards.nid text', "UPDATE cards SET nid = 'one'"],
    ['latest', 'cards.did text', "UPDATE cards SET did = 'words'"],
    ['latest', 'cards.odid text', "UPDATE cards SET odid = 'home'"],
    ['latest', 'cards.ord text', "UPDATE cards SET ord = 'first'"],
    ['latest', 'cards.due text', "UPDATE cards SET due = 'soon'"],
    ['latest', 'cards.type text', "UPDATE cards SET type = 'new'"],
    ['latest', 'notetypes.config text', "UPDATE notetypes SET config = 'kind'"],
    ['latest', 'decks.name a blob', "UPDATE decks SET name = X'00'"],
    ['legacy', 'col.models not JSON', "UPDATE col SET models = 'not json'"],
    ['legacy', 'col.models JSON null', "UPDATE col SET models = 'null'"],
    ['legacy', 'a model that isn’t an object', `UPDATE col SET models = '{"101": 1}'`],
    ['legacy', 'a model with no name', `UPDATE col SET models = '{"101": {"type": 0}}'`],
    [
      'legacy',
      'a model whose type is text',
      `UPDATE col SET models = '{"101": {"name": "Basic", "type": "0"}}'`,
    ],
    ['legacy', 'col.decks not JSON', "UPDATE col SET decks = '{'"],
    ['legacy', 'a deck whose name is a number', `UPDATE col SET decks = '{"201": {"name": 201}}'`],
  ] as const)('refuses a %s collection with %s as damaged', async (format, _, sql) => {
    await refusalOf(await exportedPackage(format, { ...basicNote(1, ['кошка']), sql }));
  });
});
