import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { StatsView } from './StatsScreen';

// M11 9.1e: the forecast counts a deck's back-to-front reviews once the deck is switched on.
const NOW = Date.UTC(2026, 2, 10, 12);
const HOUR = 3_600_000;
const schedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - 24 * HOUR },
  ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
// The word due in two days; its back-to-front card due an hour ago.
const WORD: StoredCard = {
  ...{ key: 'id:1', id: '1', front: 'perro', back: 'dog', tags: [], archived: false },
  ...{ createdAt: 1, deck: 'Spanish', schedule: schedule(NOW + 48 * HOUR) },
  reverse: { schedule: schedule(NOW - HOUR), best: 2 },
};
const view = (reverseDecks?: string[]) =>
  renderToString(
    <StatsView
      state={{ status: 'ready', days: [], log: [], todayKey: '2026-03-10' }}
      cards={[WORD]}
      streak={0}
      reverseDecks={reverseDecks}
      now={NOW}
      onBack={() => {}}
      onRetry={() => {}}
    />,
  );

describe('the Stats forecast with back-to-front decks', () => {
  it("counts a switched-on deck's reverse review on its day", () => {
    expect(view(['Spanish'])).toContain('aria-label="Today: 1 review due"');
  });

  it('leaves it out while the deck is off', () => {
    expect(view([])).toContain('aria-label="Today: 0 reviews due"');
    expect(view()).toContain('aria-label="Today: 0 reviews due"');
  });
});
