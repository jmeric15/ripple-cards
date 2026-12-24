import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { shown } from '../today/fixtures';
import { JourneyScreen } from './JourneyScreen';

// Acceptance, plan step 4: JourneyScreen LEVEL_NOTES 3 "3 days or more · Unscramble".
// request.md roadmap M9 table "3 | Build | 3–7 days | **Unscramble**".
const page = shown(renderToString(<JourneyScreen cards={[]} day={undefined} onBack={() => {}} />));

describe('Journey word levels (plan step 4)', () => {
  it('Build says it plays unscramble', () => {
    expect(page).toContain('3 days or more · Spell the word'); // M13 13.4: shown as Spell the word
    expect(page).not.toContain('3 days or more · Multiple choice');
  });
});
