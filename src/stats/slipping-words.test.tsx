import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { StatsView } from './StatsScreen';

// M12 10.4: Stats' Words that keep slipping.
const DAY = 86_400_000;
const T = Date.UTC(2026, 2, 10, 12);
const word = (key: string, lapses: number, deck?: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck ? { deck } : {}),
  schedule: { due: T + 2 * DAY, lastReview: T, stability: 2, difficulty: 5, reps: 5, lapses },
});
const view = (cards: StoredCard[], extra: { paused?: string[]; chosenDeck?: string } = {}) =>
  renderToString(
    <StatsView
      state={{ status: 'ready', days: [], log: [], todayKey: '2026-03-10' }}
      cards={cards}
      streak={0}
      now={T}
      onBack={() => {}}
      onRetry={() => {}}
      {...extra}
    />,
  );
const card = (html: string) => {
  const start = html.indexOf('Words that keep slipping');
  return start < 0 ? '' : html.slice(start, html.indexOf('</section>', start));
};
const rows = (html: string) =>
  [...card(html).matchAll(/class="slipping__word">([^<]*)</g)].map((m) => m[1]);

describe('Stats: Words that keep slipping', () => {
  it('lists words missed twice or more, most slips first, with their meaning and count', () => {
    const html = card(view([word('a', 2), word('b', 1), word('c', 5)]));
    expect(rows(view([word('a', 2), word('b', 1), word('c', 5)]))).toEqual(['front c', 'front a']);
    expect(html).toContain('back c');
    expect(html).toContain('5 slips');
    expect(html).toContain('2 slips');
    // LT2a: Practise weak words went, so the line no longer points at it.
    expect(html).toContain('A slip is a miss after a word’s first answer.');
    // VoiceOver pauses between word, meaning and count.
    const spoken = (row: string) => row.replace(/<[^>]*>/g, '');
    const firstRow = card(html).match(/<li class="slipping__row">.*?<\/li>/)![0];
    expect(spoken(firstRow)).toBe('front c, back c, 5 slips');
  });

  it('shows 10, then "and N more"', () => {
    const cards = Array.from({ length: 13 }, (_, i) => word(`w${String(i).padStart(2, '0')}`, 2));
    const html = view(cards);
    expect(rows(html)).toHaveLength(10);
    expect(card(html)).toContain('and 3 more');
    expect(card(view(cards.slice(0, 10)))).not.toContain('more');
  });

  it('says none has slipped yet when no word has', () => {
    expect(card(view([word('a', 1)]))).toContain('No word has slipped twice yet.');
    expect(card(view([]))).toContain('No word has slipped twice yet.');
  });

  it("leaves a paused deck's words out, and says so when they're all there is", () => {
    const cards = [word('a', 3, 'Spanish'), word('b', 2, 'French')];
    expect(rows(view(cards, { paused: ['Spanish'] }))).toEqual(['front b']);
    const html = card(view(cards, { paused: ['Spanish'], chosenDeck: 'Spanish' }));
    expect(html).toContain('Words in paused decks are left out.');
  });

  it('follows the deck picker', () => {
    const cards = [word('a', 3, 'Spanish'), word('b', 2, 'French')];
    const html = view(cards, { chosenDeck: 'French' });
    expect(html).toContain('Words that keep slipping · French');
    expect(rows(html)).toEqual(['front b']);
  });
});
