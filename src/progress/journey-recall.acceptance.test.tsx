import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { shown } from '../today/fixtures';
import { JourneyScreen } from './JourneyScreen';

// Acceptance, 13.5 plan step 3 ("Journey and docs"): "Journey level 3 "Spell the word", level 4
// "Typing with a hint, Fill the gap or Sentence builder"". Milestone plan 13.5 "Build plays only
// Spell the word (or Multiple choice)"; design table "4 Recall | Typing with a hint; Fill the gap;
// Sentence builder (moved here from Build …)". Harness copied from journey-unscramble.
const page = shown(renderToString(<JourneyScreen cards={[]} day={undefined} onBack={() => {}} />));
/** A level's note after its days: with no cards, each level's count "0 words" follows it. */
const noteAfter = (days: string) => page.match(new RegExp(`${days} · (.*?) 0 words`))?.[1];

describe('Journey word levels after Sentence builder moves to Recall (plan step 3)', () => {
  // plan step 3 "Journey level 3 "Spell the word""; milestone plan 13.5 "Build plays only Spell
  // the word"
  it('Build reads "3 days or more · Spell the word", without Sentence builder', () => {
    expect(noteAfter('3 days or more')).toBe('Spell the word');
  });

  // plan step 3 "level 4 "Typing with a hint, Fill the gap or Sentence builder"" (no test pins
  // level 4's note today)
  it('Recall reads "7 days or more · Typing with a hint, Fill the gap or Sentence builder"', () => {
    expect(noteAfter('7 days or more')).toBe(
      'Typing with a hint, Fill the gap or Sentence builder',
    );
  });
});
