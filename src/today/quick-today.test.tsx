import { describe, expect, it, vi } from 'vitest';
import { deck, props, ready } from './fixtures';
import { quickKeys } from './rounds';
import { buttons, text, type ButtonNode } from './testVnodes';
import { screenFor, TodayView } from './TodayScreen';
import type { TodayState } from './todayActions';

// M12 10.2 (milestone plan v2): "I have 5 minutes" on Today while more than 5 minutes are left;
// its pick is kept in the mode, so the round stays the same as answers land.
const LABEL = 'I have 5 minutes';
const quickButton = (state: TodayState, onQuick = vi.fn()) =>
  (buttons(TodayView({ ...props(state), onQuick })) as ButtonNode[]).find(
    (b) => text(b).trim() === LABEL,
  );

describe('the I have 5 minutes button', () => {
  // Multiple-choice reviews are guessed at 8 s: 37 are about 5 min, 38 about 6.
  it('shows only while more than 5 minutes are left', () => {
    expect(quickButton(ready(deck(38)))).toBeDefined();
    expect(quickButton(ready(deck(37)))).toBeUndefined();
    const cards = deck(40);
    expect(
      quickButton(
        ready(
          cards,
          cards.map((c) => c.key),
        ),
      ),
    ).toBeUndefined(); // day done
  });

  it("hands over today's pick", () => {
    const state = ready(deck(40));
    const onQuick = vi.fn();
    quickButton(state, onQuick)!.props.onClick!();
    const { day, cards } = state as Extract<TodayState, { status: 'ready' }>;
    expect(onQuick.mock.calls).toEqual([[quickKeys(day!, cards)]]);
    expect(onQuick.mock.calls[0][0]).toHaveLength(37);
  });
});

describe('screenFor the 5-minute round', () => {
  const cards = deck(40);
  const keys = quickKeys((ready(cards) as Extract<TodayState, { status: 'ready' }>).day!, cards);

  it('runs the kept pick, and keeps it as answers land', () => {
    const before = screenFor({ screen: 'quick', keys }, ready(cards));
    const after = screenFor({ screen: 'quick', keys }, ready(cards, keys.slice(0, 5)));
    const stagesOf = (s: typeof before) =>
      'running' in s ? s.running!.round.stages.map((st) => st.cards.map((c) => c.key)) : [];
    expect(before.name).toBe('quick');
    expect(stagesOf(before).flat()).toHaveLength(37);
    expect(stagesOf(after)).toEqual(stagesOf(before));
  });

  it('falls back to the checklist when none of it is left', () => {
    expect(screenFor({ screen: 'quick', keys: ['gone'] }, ready(cards)).name).toBe('today');
  });
});
