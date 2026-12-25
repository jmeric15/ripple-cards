import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import {
  GAME_NAMES,
  GAME_SHORT_NAMES,
  STAGE_LINES,
  playedGame,
  levelRounds,
  type Game,
} from './rounds';

// M13 13.5: playedGame takes the day (a Recall card's choice is seeded by day and card).
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const PLAY_DAY = '2026-12-24';

// Acceptance, plan step 2 (Game/stage plumbing). request.md:39 "Cards with a fitting example play
// Sentence builder at Build (instead of unscramble) … Other cards keep their usual game"; :54
// "copy 'Tap the words into order.'"; :58 "`suitsSentence` 2–12 words not all equal (else
// unscramble, else choice), `sentence` Game + stage"; :63-64 "PLAYED_STAGES is the played order;
// deal by stored game, split per round (as isRecall); 9.3 adds `sentence` the same way under
// unscramble". Plan: names "Sentence builder"/"Sentence", SECONDS sentence 15, PLAYED_STAGES
// choice, unscramble, sentence, hint, gap, typing; v2 F3 choice stage = stored-choice cards then
// Build cards that play choice, and an edit never moves a card's round; CSS takes unscramble's colour.
const card = (key: string, fields: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...fields,
});
const sentence = (key: string) => card(key, { example: 'Veo el perro hoy.' });
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: [], newCards: [], answered: {} },
  ...fields,
});

describe('the sentence game (plan step 2)', () => {
  it('is named "Sentence builder", short "Sentence", and asks to tap the words', () => {
    expect([GAME_NAMES.sentence, GAME_SHORT_NAMES.sentence]).toEqual([
      'Sentence builder',
      'Sentence',
    ]);
    expect(STAGE_LINES.sentence).toBe('Tap the words into order.');
    expect(STAGE_LINES.unscramble).toBe('Tap the letters to spell the word.'); // M13 13.4: shown as Spell the word
  });

  // request.md:39, :58; plan: playedGame both ways, per question. M13 13.5: Sentence builder is a
  // Recall game (stored hint); a Recall card whose example makes no sentence plays the hint (none of
  // these examples holds its word, so Fill the gap doesn't fit).
  it.each([
    ['a 4-word example', 'hint', sentence('s'), 'sentence'],
    ['its example removed', 'sentence', card('s', { front: 'perro' }), 'hint'],
    ['no example', 'sentence', card('s', { front: 'aa' }), 'hint'],
    ['a 1-word example', 'hint', card('s', { front: 'perro', example: '¡Hola!' }), 'hint'],
    ['one word repeated', 'hint', card('s', { front: 'perro', example: 'sí sí sí' }), 'hint'],
    ['a Build review', 'unscramble', sentence('s'), 'choice'], // M13 13.5: front "s" spells nothing
    ['a choice review', 'choice', sentence('s'), 'choice'], // other levels keep their game
    ['a typing review', 'typing', sentence('s'), 'typing'],
  ] as const)('%s: stored %s plays %s', (_, stored, c, played) => {
    expect(playedGame(stored as Game, c, PLAY_DAY, {})).toBe(played);
  });

  it('is its own stage after unscramble, before hint; Build cards playing choice join choice', () => {
    // M13 13.4: p's front spells; x's front ("aa") doesn't, so it plays choice. M13 13.5: s is a
    // Recall card (stored hint) whose example suits only Sentence builder; g's 10-word example
    // suits only Fill the gap.
    const deck = [
      card('c'),
      card('p', { front: 'perro' }),
      sentence('s'),
      card('x', { front: 'aa' }),
      card('h'),
      card('g', { example: 'Veo g hoy en la casa de mi buen amigo.' }),
      card('t'),
    ];
    const games = { c: 'choice', p: 'unscramble', s: 'hint', x: 'unscramble' } as const;
    const all = { ...games, h: 'hint', g: 'hint', t: 'typing' } as const;
    const [round] = levelRounds(day({ reviews: deck.map((c) => c.key), games: all }), deck);
    expect(round.stages.map((s) => [s.game, s.cards.map((c) => c.key)])).toEqual([
      ['choice', ['c', 'x']],
      ['unscramble', ['p']],
      ['sentence', ['s']],
      ['hint', ['h']],
      ['gap', ['g']],
      ['typing', ['t']],
    ]);
  });

  it('guesses 15 seconds a card', () => {
    const reviews = ['a', 'b'];
    const [round] = levelRounds(
      day({ reviews, games: { a: 'hint', b: 'hint' } }), // M13 13.5: a Recall game
      reviews.map(sentence),
    );
    expect(round.estimate).toBe(30);
  });

  // plan v2 F3: a card's round comes from its stored game, so an edit never moves it. M13 13.5:
  // Recall cards (stored hint), which play Sentence builder or the hint. 14.3a-1: Recall and Master
  // halves make two rounds (a Recognise word may move to Sort, as levelRounds says).
  it('keeps every Recall and Master card in its round through an example or back edit', () => {
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    const stored = day({
      reviews: keys,
      games: Object.fromEntries(keys.map((k, i) => [k, i % 2 ? 'typing' : 'hint'])),
    });
    const sets = (deck: StoredCard[]) =>
      levelRounds(stored, deck).map((r) => r.cards.map((c) => c.key).sort());
    const plain = keys.map((k) => card(k));
    // Every other Recall card (even keys) has an example that suits, so its round has both kinds.
    const mixed = keys.map((k, i) => (i % 4 < 2 ? sentence(k) : card(k)));
    expect(levelRounds(stored, mixed)[0].stages.map((s) => s.game)).toEqual(['sentence', 'hint']);
    expect(sets(plain)).toHaveLength(2);
    expect(sets(mixed)).toEqual(sets(plain));
    const edited = plain.map((c) => (c.key === 'k1' ? { ...c, back: 'aa' } : c));
    expect(sets(edited)).toEqual(sets(plain));
  });
});

describe('sentence stage colour (plan step 2: shares unscramble colour)', () => {
  const rules = parse(stylesheets());
  it.each(['.round-progress__fill--sentence', '.round-row__node--sentence .round-row__disc'])(
    '%s takes --color-game-unscramble',
    (selector) => {
      const background = decls(rules, (s) => s === selector).filter(([p]) => p === 'background');
      expect(background.map(([, v]) => v)).toContain('var(--color-game-unscramble)');
    },
  );
});
