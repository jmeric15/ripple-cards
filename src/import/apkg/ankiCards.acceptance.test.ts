import { describe, expect, it } from 'vitest';
import type { AnkiNote } from './anki';
import { ankiCards } from './ankiCards';

// Acceptance, 19.2 plan v3 Step 1.2 (Anki notes become cards): `ankiCards(notes, {swapped})` →
// {cards, skipped, duplicates, cloze, sounds, deck}. request.md:82-84 (Q7) "first = front, second =
// back, the rest into notes; cloze skipped"; milestone:N = .git/ripple-m17-20-plan.md line N;
// plan:N = the part plan v3. Gate 1.N = request.md's Gate 1 item N (request.md:101-125).
const note = (fields: string[], more: Partial<AnkiNote> = {}): AnkiNote => ({
  ...{ fields, tags: [], deck: 'Russian::Basics', cloze: false },
  ...more,
});
const ACCENT = '\u0301';
const read = (notes: AnkiNote[], swapped = false) => ankiCards(notes, { swapped });
const CAT = note(['кошка', 'cat', 'мяу', '', 'purr'], { tags: ['animal', 'ru'] });

describe('Anki notes become cards (plan Step 1.2)', () => {
  // request.md:82-84; milestone:353, 356-357 "other non-empty fields join the notes; tags kept"
  it('takes field 1 as the front, field 2 as the back, the rest as notes, and the tags', () => {
    const { cards } = read([CAT]);
    expect(cards).toHaveLength(1);
    const [{ front, back, tags, notes }] = cards;
    expect({ front, back, tags }).toEqual({ front: 'кошка', back: 'cat', tags: ['animal', 'ru'] });
    // The empty field adds nothing; Gate 1.2 (request.md:103) joined with a line break
    expect(notes).toBe('мяу\npurr');
  });

  // milestone:359-360 "Swap front and back, for decks that put the meaning first"
  it('swaps front and back when asked, leaving the notes', () => {
    const [card] = read([CAT], true).cards;
    expect([card.front, card.back]).toEqual(['cat', 'кошка']);
    expect(card.notes).toBe('мяу\npurr');
  });

  // milestone:353-357 plain text, and "[sound:…] removed (no audio)" from every field
  it('reads every field as plain text with its sounds removed, and counts sounds', () => {
    const fields = ['<b>приве&#769;т</b>[sound:privet.mp3]', 'hello<br>hi', '[sound:a.mp3]example'];
    const result = read([note(fields)]);
    const front = `приве${ACCENT}т`;
    expect(result.cards).toMatchObject([{ front, back: 'hello\nhi', notes: 'example' }]);
    // milestone:363 "sounds removed"; Gate 1.11 (request.md:118) counts notes that had any
    expect(result.sounds).toBe(1);
    expect(read([note(['кот', 'cat'])]).sounds).toBe(0);
  });

  // Gate 1.6 (request.md:109-110) a back that is only a sound is skipped as "no back"
  it('skips a note whose back is only a sound, still counting the sound', () => {
    const result = read([note(['кот', '[sound:cat.mp3]']), note(['пёс', 'dog[sound:a.mp3]'])]);
    expect(result.skipped).toEqual([{ line: 1, reason: 'no back' }]);
    expect(result.cards.map(({ front, back }) => [front, back])).toEqual([['пёс', 'dog']]);
    expect(result.sounds).toBe(2);
  });

  // milestone:357-358 "cloze and Image Occlusion notes skipped and counted" (both flagged cloze);
  // Gate 1.8 (request.md:114) they count in the numbering; Gate 1.14 (request.md:123-124) they
  // aren't skipped rows
  it('leaves cloze notes out and counts them, numbering every note', () => {
    const cloze = note(['{{c1::Москва}} is the capital', ''], { cloze: true });
    const result = read([cloze, note(['кот', 'cat']), cloze, note(['пёс', ''])]);
    expect(result.cards.map(({ front, line }) => [front, line])).toEqual([['кот', 2]]);
    expect(result.skipped).toEqual([{ line: 4, reason: 'no back' }]);
    expect(result.cloze).toBe(2);
  });

  // milestone:486 (A14) "Image-only notes, empty fronts and duplicate fronts in Anki decks go
  // through the existing import rules (skip, last wins)"; reasons as parseCards.ts:356
  it('skips an image-only front and an empty back, and keeps the last of a repeated front', () => {
    const result = read([
      note(['<img src="cat.jpg">', 'cat']),
      note(['кошка', '']),
      note(['кот', 'cat']),
      note(['кот', 'tomcat']),
    ]);
    expect(result.skipped).toEqual([
      { line: 1, reason: 'no front' },
      { line: 2, reason: 'no back' },
    ]);
    expect(result.cards.map(({ front, back }) => [front, back])).toEqual([['кот', 'tomcat']]);
    expect(result.duplicates).toEqual([{ front: 'кот', lines: [3, 4] }]);
  });

  // milestone:361-362 "The suggested deck name comes from the Anki deck's"; Gate 1.3
  // (request.md:104-105) several decks give their longest common `::` prefix, by whole levels
  it.each([
    [['Russian::Basics', 'Russian::Basics'], 'Russian::Basics'],
    [['Russian::Basics::Verbs', 'Russian::Basics::Nouns'], 'Russian::Basics'],
    [['Russian::Basics', 'Russian::Basics 2'], 'Russian'],
    [['Russian', 'Spanish'], ''],
  ])("names the notes' decks %j as %j", (decks, deck) => {
    const notes = decks.map((name, i) => note([`кот${i}`, 'cat'], { deck: name }));
    expect(read(notes).deck).toBe(deck);
  });

  it('reads no notes as no cards, nothing skipped and nothing counted', () => {
    expect(read([])).toMatchObject({ cards: [], skipped: [], duplicates: [], cloze: 0, sounds: 0 });
  });
});
