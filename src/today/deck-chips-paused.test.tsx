import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

const card = (key: string, deck: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
});

describe('Your words with a paused deck', () => {
  it('still offers the paused deck as a chip and counts it under All', () => {
    const state: TodayState = {
      status: 'ready',
      day: { day: '2026-03-10', reviews: [], newCards: [], answered: {} },
      cards: [card('s', 'Spanish'), card('f', 'French')],
      paused: ['Spanish'],
      streak: 0,
    };
    const [section] = elements(renderToString(<TodayView {...props(state)} />), 'deck-progress');
    expect(shown(section)).toContain('2 words');
    expect(section).toMatch(/aria-pressed="false"[^>]*>Spanish</);
  });
});
