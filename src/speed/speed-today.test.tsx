import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { props, ready } from '../today/fixtures';
import { buttons, text, type ButtonNode } from '../today/testVnodes';
import type { TodayState } from '../today/todayActions';
import { screenFor, TodayView } from '../today/TodayScreen';

// M12 10.1a plan step 3 (request: "Speed round … from Keep going. Saves nothing, like Practise
// weak words"): Keep going offers it once enough words are known; it leaves like Practise.
const LABEL = 'Speed round: true or false, 60 seconds';
const T = Date.UTC(2026, 2, 10, 12);
const known = (key: string, back = `back ${key}`): StoredCard => ({
  ...{ key, front: key, back, tags: [], archived: false, createdAt: 1, best: 2 },
  schedule: {
    ...{ due: T + 86_400_000, lastReview: T, stability: 2 },
    ...{ difficulty: 5, reps: 2, lapses: 0 },
  },
});
const done = (cards: StoredCard[]) =>
  ready(
    cards,
    cards.map((c) => c.key),
  );
const speedButton = (state: TodayState, onSpeed = vi.fn()) =>
  (buttons(TodayView({ ...props(state), onSpeed })) as ButtonNode[]).find(
    (b) => text(b).trim() === LABEL,
  );
const FOUR = ['a', 'b', 'c', 'd'].map((k) => known(k));

describe('Keep going: Speed round', () => {
  it('is offered on a done day with four known words of two meanings or more', () => {
    const onSpeed = vi.fn();
    speedButton(done(FOUR), onSpeed)!.props.onClick!();
    expect(onSpeed).toHaveBeenCalledTimes(1);
  });

  it('is not offered with three known words, one meaning, or the day not done', () => {
    expect(speedButton(done(FOUR.slice(0, 3)))).toBeUndefined();
    expect(speedButton(done(['a', 'b', 'c', 'd'].map((k) => known(k, 'same'))))).toBeUndefined();
    expect(speedButton(ready(FOUR, ['a']))).toBeUndefined();
  });

  it('leaves out words in paused decks, as Practise does', () => {
    const inDeck = [...FOUR.slice(0, 3), { ...FOUR[3], deck: 'Travel' }];
    expect(speedButton(done(inDeck))).toBeDefined();
    expect(speedButton({ ...done(inDeck), paused: ['Travel'] } as TodayState)).toBeUndefined();
  });
});

describe('screenFor the Speed round', () => {
  it('plays the known words, and falls back to the checklist without enough', () => {
    const shown = screenFor({ screen: 'speed' }, done(FOUR));
    expect(shown.name).toBe('speed');
    expect('words' in shown && shown.words!.map((w) => w.key)).toEqual(['a', 'b', 'c', 'd']);
    expect(screenFor({ screen: 'speed' }, done(FOUR.slice(0, 3))).name).toBe('today');
  });
});

describe('leaving the Speed round', () => {
  it('goes back to Today as Practise does: no Day complete celebration again', async () => {
    const { readFileSync } = (await import('node:fs' as string)) as {
      readFileSync: (path: URL, encoding: 'utf8') => string;
    };
    const source = readFileSync(new URL('../today/TodayScreen.tsx', import.meta.url), 'utf8');
    const element = source.slice(
      source.indexOf('<SpeedRound'),
      source.indexOf('/>', source.indexOf('<SpeedRound')),
    );
    expect(element).toContain('onExit={backToToday}');
  });
});
