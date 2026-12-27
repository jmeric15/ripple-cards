import { describe, expect, it } from 'vitest';
import { reverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { DUE_TODAY, keysOf, schedule, today, word } from './levelFixtures';
import { levelWords, openCards } from './rounds';

// Acceptance, level practice LP1b, plan.md Step 2's model fix (plan.md:118-121, from LP1b plan
// round 2): `waitingWords(day, open)` counts only the day's unanswered keys still live in `open`,
// "so a reverse key left in the day after Back to front is switched off holds no word out of
// practice, its count or G12". Expected behaviour from request.md's LP1b Gate 1 (:224-226): "count
// only waiting cards still live in today's rounds (Back to front switched off mid-day) … Picked:
// adopt both". Through levelWords, the words a level's Practise row counts and plays.
describe("a reverse card left in the day holds its word out only while it's live (plan Step 2)", () => {
  // es-perro: a Master word in Spanish whose reverse card waits, unanswered, in Recognise's list;
  // m0: a Master word with no card in the day.
  const perro: StoredCard = {
    ...word('es-perro', 'master', { deck: 'Spanish', stability: 40 }),
    reverse: { schedule: schedule('recognise', DUE_TODAY) },
  };
  const due = { recognise: [{ ...perro, key: reverseKey('es-perro') }] };
  const masterWords = (reverseDecks: string[]) => {
    const state = today(due, [perro, word('m0', 'master')], {}, { reverseDecks });
    return keysOf(levelWords(state.day!, openCards(state), 'master'));
  };

  // Hardest first (request.md:24): m0 (stability 5) before es-perro (40).
  it('rev:es-perro unanswered: es-perro held out while Spanish is back to front, practised once off', () => {
    expect(masterWords(['Spanish'])).toEqual(['m0']);
    expect(masterWords([])).toEqual(['m0', 'es-perro']);
  });
});
