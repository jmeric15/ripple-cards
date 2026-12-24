import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import { reverseOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { frontGroups } from './choice';
import { stylesheets } from './fixtures';
import { RoundView } from './Round';
import { playedGame } from './rounds';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// M13 13.6b plan step 1 (wiring; rounds stage Pick the word from 13.6c): a `pick` stage's card
// plays Pick the word while it suits, else Multiple choice; Round deals it before the flip check
// and logs a wrong word's side as front. Harness as RoundGame.test.tsx.
const DAY_KEY = '2026-12-24';
const word = (front: string, back: string, example?: string): StoredCard => ({
  ...{ key: `Russian:${front}`, front, back, deck: 'Russian', ...(example ? { example } : {}) },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const SOBAKA = word('собака', 'dog', 'Моя собака большая.');
const DECK = [SOBAKA, word('кот', 'cat'), word('дом', 'house'), word('книга', 'book')];
const FRONTS = frontGroups(DECK);

describe('playedGame for a Pick the word stage', () => {
  it.each([
    ['a suiting forward word', 'pick', SOBAKA, FRONTS, 'pick'],
    [
      'a word whose deck has too few words',
      'pick',
      SOBAKA,
      frontGroups(DECK.slice(0, 3)),
      'choice',
    ],
    ['a back-to-front card', 'pick', reverseOf(SOBAKA), FRONTS, 'choice'],
    ['a Multiple choice stage, even for a suiting word', 'choice', SOBAKA, FRONTS, 'choice'],
  ] as const)('%s plays %s', (_, game, card, fronts, played) => {
    expect(playedGame(game, card, DAY_KEY, fronts)).toBe(played);
  });
});

type Props = Parameters<typeof RoundView>[0];
const session: Session = { pending: [{ card: SOBAKA, reask: false }], missed: 0 };
const props = (overrides: Partial<Props> = {}): Props => ({
  // Three backs: Multiple choice would be flip cards, yet Pick the word has its words.
  ...{ session, dayKey: DAY_KEY, pool: ['dog', 'cat', 'house'], fronts: FRONTS, game: 'pick' },
  ...{ total: 1, started: { at: 0, cards: 0 }, step: { revealed: false } },
  ...{ onReveal: () => {}, onPick: () => {}, onSubmit: () => {}, onAnswer: () => {} },
  ...{ onGrade: () => {}, onExit: () => {}, ...overrides },
});
const options = (o?: Partial<Props>) =>
  buttons(RoundView(props(o)))
    .filter((b) => text(b) !== 'Stop')
    .slice(0, 4);

describe('RoundView in a Pick the word stage', () => {
  it('deals the sentence with a blank and four words of the deck, under 4 backs too', () => {
    const page = renderToString(<RoundView {...props()} />);
    expect(page).toContain('Моя _____ большая.');
    expect(page).toContain('aria-label="Моя blank большая."');
    expect(
      options()
        .map((b) => text(b).trim())
        .sort(),
    ).toEqual(['дом', 'книга', 'кот', 'собака']);
  });

  it('passes a picked word up with its side, front', () => {
    const onPick = vi.fn();
    const shown = options({ onPick });
    const wrong = shown.findIndex((b) => text(b).trim() !== 'собака');
    shown[wrong].props.onClick?.();
    expect(onPick.mock.calls).toEqual([
      [wrong, false, { side: 'front', text: text(shown[wrong]) }],
    ]);
  });

  it('asks Multiple choice when the word no longer suits (its deck words edited away)', () => {
    const unsuited = { fronts: frontGroups([SOBAKA]), pool: ['dog', 'cat', 'house', 'bird'] };
    expect(renderToString(<RoundView {...props(unsuited)} />)).not.toContain('_____');
    const shown = options(unsuited).map((b) => text(b).trim());
    expect(shown.sort()).toEqual(['bird', 'cat', 'dog', 'house']);
  });
});

describe('Pick the word colour', () => {
  it(".round-progress__fill--pick takes Multiple choice's colour", () => {
    const rules = parse(stylesheets());
    const background = decls(rules, (s) => s === '.round-progress__fill--pick');
    expect(background.map(([, v]) => v)).toContain('var(--color-game-choice)');
  });
});
