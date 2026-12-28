import { describe, expect, it, vi } from 'vitest';
import type { DayRecord } from '../storage/db';
import { deck, props, ready } from './fixtures';
import { buttons, byClass, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md T1.5a-2 Step 1 "Journey button on Your words": DeckProgress takes onJourney
// and ends with <button type="button" ...>Your journey</button> as the card's last element; the card
// only shows with an active card. Request: Gate 1 "go with your recommendations, remove the path"
// (request.md:104-105, Q-A "where Journey goes": request.md:101), with Journey linked from the Your
// words card (milestone plan ripple-m7-plan.md:228 "Journey's new entry is a link on the Your words
// card").

type ViewProps = Parameters<typeof TodayView>[0];
const view = (state: TodayState, onJourney: () => void) =>
  TodayView({ ...props(state), onJourney } as ViewProps);

const NOTHING_DUE_DAY: DayRecord = { day: '2026-03-10', reviews: [], newCards: [], answered: {} };
const READY = ready(deck(6));
const NOTHING_DUE: TodayState = {
  status: 'ready',
  day: NOTHING_DUE_DAY,
  cards: deck(6),
  streak: 0,
};
const ALL_ARCHIVED: TodayState = {
  ...{ status: 'ready', day: NOTHING_DUE_DAY, cards: deck(6, { archived: true }) },
  streak: 0,
};

/** A button's accessible name: its aria-label, else its text (LT3: less the hidden " ›"). */
const nameOf = (b: ElementNode) =>
  String((b.props['aria-label'] as string | undefined) ?? text(b.props.children))
    .replace(/\s*›$/, '')
    .trim();
const journeyButtons = (root: ReturnType<typeof view>) =>
  (buttons(root) as unknown as ElementNode[]).filter((b) => nameOf(b) === 'Your journey');
const childrenOf = (el: ElementNode) =>
  ([el.props.children].flat(Infinity as 1) as unknown[]).filter(
    (c): c is ElementNode => typeof c === 'object' && c !== null && 'props' in c,
  );

// plan.md Step 1: "ends with <button type="button" ...>Your journey</button> as the card's last
// element, after the hidden levels phrase"; plan.md Acceptance: "the Your words card has one
// 'Your journey' button whose onClick calls onJourney, on a nothing-due day too".
// LT3: Your words went; Words mastered ends with "Your journey ›" (drawn in its head).
describe('the Words mastered card ends with a "Your journey" button (plan Step 1; LT3)', () => {
  it.each([
    ['a ready day', READY],
    ['a nothing-due day', NOTHING_DUE],
  ])('%s: one button, type button, the last element of the card', (_, state) => {
    const root = view(state, () => {});
    const [card] = byClass(root, 'mastered');
    expect(card, '.mastered').toBeDefined();
    const inCard = (buttons(card) as unknown as ElementNode[]).filter(
      (b) => nameOf(b) === 'Your journey',
    );
    expect(inCard).toHaveLength(1);
    expect(inCard[0].props.type).toBe('button');
    expect(childrenOf(card).at(-1)).toBe(inCard[0]);
    // The one such button on the whole screen.
    expect(journeyButtons(root)).toHaveLength(1);
  });

  it.each([
    ['a ready day', READY],
    ['a nothing-due day', NOTHING_DUE],
  ])('%s: its onClick calls onJourney once', (_, state) => {
    const onJourney = vi.fn();
    const [card] = byClass(view(state, onJourney), 'mastered');
    const [button] = (buttons(card) as unknown as ElementNode[]).filter(
      (b) => nameOf(b) === 'Your journey',
    );
    expect(button, 'Your journey button').toBeDefined();
    (button.props.onClick as () => void)();
    expect(onJourney).toHaveBeenCalledTimes(1);
  });

  // plan.md Step 1: "The card only shows with an active card (active > 0)". Guard: passes on main.
  it('every card archived: no Words mastered card and no "Your journey" button', () => {
    const root = view(ALL_ARCHIVED, () => {});
    expect(byClass(root, 'mastered')).toEqual([]);
    expect(journeyButtons(root)).toEqual([]);
  });
});
