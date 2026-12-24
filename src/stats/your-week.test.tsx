import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';
import { StatsView } from './StatsScreen';

// M12 10.3: the Your week card at the top of Stats. Today: Thursday 12 March 2026.
const TODAY = '2026-03-12';
const T = Date.parse(`${TODAY}T12:00:00Z`);
const DAY = 86_400_000;
const record = (day: string, outcomes: Outcome[]): DayRecord => ({
  ...{ day, reviews: [], newCards: [] },
  answered: Object.fromEntries(outcomes.map((o, i) => [`k${i}`, o])),
});
const word = (key: string, deck?: string): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
  ...(deck ? { deck } : {}),
});
const learntOn = (cardKey: string, day: string): ReviewEntry => {
  const at = Date.parse(`${day}T12:00:00Z`);
  return { cardKey, day, at, outcome: 'right', due: at + 30 * DAY };
};
const view = (days: DayRecord[], log: ReviewEntry[], cards: StoredCard[], chosenDeck?: string) =>
  renderToString(
    <StatsView
      state={{ status: 'ready', days, log, todayKey: TODAY }}
      cards={cards}
      streak={0}
      now={T}
      chosenDeck={chosenDeck}
      onBack={() => {}}
      onRetry={() => {}}
    />,
  );
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const recap = (html: string) =>
  text(html.slice(html.indexOf('Your week'), html.indexOf('Words learnt are words')));

describe('Stats: Your week', () => {
  it('comes first, with this week and last week', () => {
    const html = view([], [], []);
    expect(html.indexOf('Your week')).toBeLessThan(html.indexOf('Streak'));
    expect(recap(html)).toMatch(/This week .* Last week/);
  });

  it('shows words learnt, accuracy and the best day by name, "Today" for today', () => {
    const days = [
      record('2026-03-03', ['right', 'wrong']),
      record('2026-03-10', ['right']),
      record(TODAY, ['right', 'right', 'wrong']),
    ];
    const cards = [word('a'), word('b')];
    const log = [learntOn('a', '2026-03-10'), learntOn('b', '2026-03-04')];
    expect(recap(view(days, log, cards))).toBe(
      'Your week This week 1 Words learnt 75% Accuracy Today Best day 3 answers ' +
        'Last week 1 Words learnt 50% Accuracy Tue Best day 2 answers ',
    );
  });

  it('shows dashes for a week without answers', () => {
    expect(recap(view([], [], []))).toBe(
      'Your week This week 0 Words learnt — Accuracy — Best day ' +
        'Last week 0 Words learnt — Accuracy — Best day ',
    );
  });

  it('stays whole when the Deck picker narrows the rest', () => {
    const cards = [word('a', 'Spanish'), word('b', 'French')];
    const log = [learntOn('a', '2026-03-10'), learntOn('b', '2026-03-11')];
    expect(recap(view([], log, cards, 'French'))).toContain('This week 2 Words learnt');
  });
});
