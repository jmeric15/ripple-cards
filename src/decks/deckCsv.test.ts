import { describe, expect, it } from 'vitest';
import { cardKey } from '../cards/cardKey';
import { parseCards } from '../cards/parseCards';
import type { StoredCard } from '../storage/db';
import { mergeImport } from '../storage/merge';
import { deckCsv } from './deckCsv';

const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => {
  const made = { front, back: `back ${front}`, tags: [], archived: false, createdAt: 1, ...extra };
  return { ...made, key: cardKey(made) };
};
const DECK = [
  card('perro', { deck: 'Spanish', tags: ['animals'] }),
  card('gato', { deck: 'Spanish', id: 'app-1', notes: 'line one\nline two' }),
  card('casa', { deck: 'Spanish', example: 'Mi casa, tu casa' }),
];

describe('deckCsv bytes', () => {
  it('starts with a UTF-8 BOM, ends rows with CRLF and is typed text/csv', async () => {
    const file = deckCsv(DECK, 'Spanish');
    const bytes = new Uint8Array(await file.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(text.startsWith('﻿id,front,back,example,notes,tags\r\n')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(file.type).toBe('text/csv');
  });

  it('a deck with no active words is just the header', async () => {
    const file = deckCsv([card('viejo', { deck: 'Old', archived: true })], 'Old');
    expect(await file.text()).toBe('id,front,back,example,notes,tags\r\n');
  });
});

describe('re-importing an exported deck into it', () => {
  it('changes nothing: no card added, updated or missing', async () => {
    const bytes = await deckCsv(DECK, 'Spanish').arrayBuffer();
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    const parsed = parseCards(text, 'Spanish.csv');
    expect(parsed.skipped).toEqual([]);
    const plan = mergeImport(DECK, parsed.cards, 2, 'Spanish');
    expect(plan).toMatchObject({ added: 0, updated: 0, unchanged: 3, missing: [], rekeyed: [] });
    expect(plan.put).toEqual([]);
  });
});
