import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { SlippingWords } from './SlippingWords';

// Acceptance, LT2a plan step 3b "Stats' copy". request.md:20-21 Practise weak words leaves the app;
// :24-25 "The answer log stays: Stats' slipping words reads it"; :32-33 Stats unchanged otherwise;
// :163 U5 "Stats' slipping words line naming Practise weak words → drop that sentence; reword the
// paused-decks note without "as Practise"".

const DAY = 86_400_000;
const T = Date.UTC(2026, 2, 10, 12);
const word = (key: string, lapses: number, deck?: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck ? { deck } : {}),
  schedule: { due: T + 2 * DAY, lastReview: T, stability: 2, difficulty: 5, reps: 5, lapses },
});
const text = (cards: StoredCard[], paused: string[] = []) =>
  renderToString(<SlippingWords title="Words that keep slipping" cards={cards} paused={paused} />)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&rsquo;/g, '’')
    .replace(/\s+/g, ' ');

describe("Stats' Words that keep slipping no longer names Practise (U5)", () => {
  it('lists the slipping words, with no "Practise weak words starts with these."', () => {
    const shown = text([word('a', 2), word('b', 1), word('c', 5)]);
    expect(shown).toContain('front c');
    expect(shown).toContain('front a');
    expect(shown).not.toContain('front b');
    expect(shown).not.toMatch(/Practise/);
  });

  // U5 "reword the paused-decks note without 'as Practise'": every slipping word is in a paused deck.
  it('the paused-decks note still names paused decks, without "as Practise"', () => {
    const shown = text([word('a', 3, 'Spanish')], ['Spanish']);
    expect(shown).not.toContain('front a');
    expect(shown).toMatch(/paused/i);
    expect(shown).not.toMatch(/Practise/);
  });
});
