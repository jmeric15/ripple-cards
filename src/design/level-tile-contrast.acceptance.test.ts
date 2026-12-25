import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { palette } from './tokens';

// Acceptance, plan.md T1.5b-2 Step 1 "Tiles" (count ink). request.md:25 "all text WCAG AA" in
// light and dark; request.md:162 the count sits on the level's colour. plan.md: counts are
// --text-lg bold (large text, so 3:1); ink is onTile on every level but Master, which takes
// onAccent. Guards: these pass on today's tokens (plan: no new token); they pin the pairs the CSS
// rules in level-tiles.acceptance.test.tsx use.
const LARGE_TEXT_MIN = 3; // WCAG 1.4.3 large text
const THEMES = ['light', 'dark'] as const;
// M14 14.3b-1: Meet's tile takes levelMeet; Sort's circle (14.3b-3) a white mark on levelSort.
const PAIRS = [
  ['Meet', 'onTile', 'levelMeet'],
  ['Sort', 'onTile', 'levelSort'],
  ['Recognise', 'onTile', 'levelRecognise'],
  ['Build', 'onTile', 'levelBuild'],
  ['Recall', 'onTile', 'levelRecall'],
  ['Master', 'onAccent', 'levelMaster'],
] as const;

describe('level tile count ink (plan Step 1)', () => {
  it.each(
    THEMES.flatMap((theme) =>
      PAIRS.map(([level, ink, tile]) => [theme, level, ink, tile] as const),
    ),
  )('%s %s count (%s on %s) is at least 3:1', (theme, _, ink, tile) => {
    const colours = palette[theme] as Record<string, string>;
    expect(contrast(colours[ink], colours[tile])).toBeGreaterThanOrEqual(LARGE_TEXT_MIN);
  });
});
