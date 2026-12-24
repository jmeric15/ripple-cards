import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { expectedAnswer, gapOf } from './gap';

// Acceptance, plan step 1 (gap.ts). request.md:17 "Only for cards whose `example` contains the
// front exactly as written"; :54 "word-boundary, case-sensitive, NFC both, first match" (v3 R2-1:
// every word-edged occurrence is blanked; pieces between blanks); :57 "start/end of example,
// inside a longer word, missing, accents/case"; :62 "no letter or digit on either side".
const card = (front: string, example?: string): StoredCard => ({
  ...{ key: `k:${front}`, front, back: 'meaning', example },
  ...{ tags: [], archived: false, createdAt: 1 },
});

describe('gapOf (plan step 1)', () => {
  it.each([
    ['gato', 'Un gato ve otro gato.', ['Un ', ' ve otro ', '.']], // every occurrence (plan v3)
    ['gato', 'Los gatos y el gato.', ['Los gatos y el ', '.']], // "gatos" isn't the word (v3)
    ['gato', 'gato come.', ['', ' come.']], // start of example
    ['gato', 'Veo un gato', ['Veo un ', '']], // end of example
    ['gato', '¿Un gato?', ['¿Un ', '?']], // punctuation is no letter
    ['el perro', 'Veo el perro.', ['Veo ', '.']], // a front with a space
  ])('%j in %j gives %j', (front, example, pieces) => {
    expect(gapOf(card(front, example))).toEqual(pieces);
  });

  it.each([
    ['gato', undefined], // missing example
    ['gato', 'Los gatos.'], // only inside a longer word
    ['gato', 'Un gato2.'], // a digit next to it
    ['caf', 'Un café.'], // an accented letter is a letter
    ['Gato', 'Un gato.'], // case-sensitive
    ['gato', 'Un perro.'], // not there
  ])('%j with example %j does not fit', (front, example) => {
    expect(gapOf(card(front, example))).toBeUndefined();
  });

  // request.md:54 "NFC both": a decomposed front still finds a composed example, and back
  it('matches café whatever its Unicode form', () => {
    const nfc = 'café';
    const nfd = 'café';
    expect(gapOf(card(nfd, `Un ${nfc} caliente.`))).toEqual(['Un ', ' caliente.']);
    expect(gapOf(card(nfc, `Un ${nfd} caliente.`))?.length).toBe(2);
  });
});

// request.md:60 "the user types the front"; other games still check against the back
describe('expectedAnswer (plan step 1)', () => {
  const c = card('gato', 'Un gato.');
  it('is the front for gap, the back otherwise', () => {
    expect(expectedAnswer(c, 'gap')).toBe('gato');
    expect(expectedAnswer(c, 'hint')).toBe('meaning');
    expect(expectedAnswer(c, 'typing')).toBe('meaning');
  });
});
