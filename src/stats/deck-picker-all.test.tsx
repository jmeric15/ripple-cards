import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { StatsView } from './StatsScreen';

const NOW = Date.UTC(2026, 2, 10, 12);
/** A card in `deck`, due an hour ago: one review due today in the forecast. */
const due = (key: string, deck: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
  schedule: {
    ...{ due: NOW - 3_600_000, lastReview: NOW - 86_400_000 },
    ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
  },
});

describe('the Stats deck picker leaves the other figures whole', () => {
  it('with Spanish chosen, the forecast still counts every deck', () => {
    const markup = renderToString(
      <StatsView
        state={{ status: 'ready', days: [], log: [], todayKey: '2026-03-10' }}
        cards={[due('s', 'Spanish'), due('f', 'French')]}
        streak={0}
        now={NOW}
        chosenDeck="Spanish"
        onBack={() => {}}
        onRetry={() => {}}
      />,
    );
    expect(markup).toContain('Cards · Spanish');
    expect(markup).toContain('aria-label="Today: 2 reviews due"');
  });
});
