import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { shown } from '../today/fixtures';
import { JourneyScreen } from './JourneyScreen';

// Acceptance, plan step 4: JourneyScreen LEVEL_NOTES 4 "7 days or more · Typing with a hint".
// request.md roadmap M9 table "4 | Recall | 7–21 days | Hint typing", "5 | Master | 21+ days |
// typing with no hint".
const page = shown(renderToString(<JourneyScreen cards={[]} day={undefined} onBack={() => {}} />));

describe('Journey word levels (plan step 4)', () => {
  it('Recall says it plays typing with a hint', () => {
    expect(page).toContain('7 days or more · Typing with a hint');
  });
});
