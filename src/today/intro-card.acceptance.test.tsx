import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { elements, shown } from './fixtures';
import type { MatchStep } from './matching';
import { questionKey, roundFocus, type Step } from './Round';
import type { Session } from './session';

// Acceptance, plan.md step 1 (IntroCardView; questionKey/roundFocus take the intro head) and
// "After plan round 1" C2 (optional trailing `intro?: StoredCard` argument) and N2 (the card).
// request.md: "New words: an intro showing word and answer, then matching".

const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1, ...extra },
});
const [A, B] = [card('a'), card('b')];
const session = (...cards: StoredCard[]): Session => ({
  pending: cards.map((c) => ({ card: c, reask: false })),
  missed: 0,
});
const FRESH: Step = { revealed: false, shownAt: 0 };
const BOARD = { step: { board: ['a', 'b'], matched: [] } as MatchStep };

type IntroKey = (s: Session, m: { step: MatchStep } | undefined, intro?: StoredCard) => unknown;
type IntroFocus = (
  s: Session,
  step: Step,
  m: { step: MatchStep } | undefined,
  intro?: StoredCard,
) => unknown;

describe('questionKey and roundFocus with an intro head (plan step 1, C2)', () => {
  // plan step 1 "questionKey / roundFocus take the intro head first: key intro|<card key>"
  it.each([
    ['a question round', undefined],
    ['a matching round (board built at mount)', BOARD],
  ])('%s: the intro head comes first', (_, match) => {
    const s = session(A, B);
    expect((questionKey as IntroKey)(s, match, B)).toBe('intro|b');
  });

  // plan step 1 "focus the front"; C1 the intro front is the focus target
  it.each([
    ['a question round', undefined],
    ['a matching round', BOARD],
  ])('%s: focus goes to the intro front', (_, match) => {
    expect((roundFocus as IntroFocus)(session(A, B), FRESH, match, A)).toEqual({
      key: 'intro|a',
      selector: '[data-focus="question"]',
    });
  });

  // C2 "existing 3-argument calls/tests stay green": no intro means the game's key
  it('without an intro head, the key is the game’s as before', () => {
    expect((questionKey as IntroKey)(session(A, B), undefined, undefined)).toBe('q|a|false');
    expect((roundFocus as IntroFocus)(session(A), FRESH, BOARD, undefined)).toEqual({
      key: 'board|a b',
      selector: '[data-focus="board"]',
    });
  });
});

describe('IntroCardView (plan step 1)', () => {
  const render = async (c: StoredCard) => {
    const { IntroCardView } = await import('./IntroCardView');
    return renderToString(h(IntroCardView as never, { card: c, onNext: () => {} } as never));
  };
  /** The opening tag of the first element whose text starts with `text`. */
  const openTag = (html: string, text: string) =>
    new RegExp(`<[a-z0-9]+\\b[^<>]*>\\s*${text}`).exec(html)?.[0] ?? '';

  // plan step 1 "a .card.intro-card"
  it('is a .card.intro-card', async () => {
    const html = await render(A);
    expect(elements(html, 'intro-card')).toHaveLength(1);
    expect(elements(html, 'intro-card')[0]).toMatch(/^<\w+\b[^>]*class="(?=[^"]*\bcard\b)/);
  });

  // plan step 1 'a small label "New word", the front ..., the back ..., the example and notes if
  // present ..., then .round-actions with one ... button "Got it"'; request.md "word and answer"
  it('shows, in order: New word, the word, the answer, the example, the notes, Got it', async () => {
    const text = shown(await render(card('a', { example: 'an example', notes: 'some notes' })));
    const order = ['New word', 'word a', 'meaning a', 'an example', 'some notes', 'Got it'].map(
      (part) => text.indexOf(part),
    );
    expect(
      order.every((at) => at >= 0),
      `all parts in "${text}"`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((x, y) => x - y));
  });

  // plan step 1 "the example and notes if present": absent ones add nothing
  it('a card with no example or notes shows just the label, word, answer and Got it', async () => {
    expect(shown(await render(A))).toBe('New word word a meaning a Got it');
  });

  // plan step 1 the front carries data-focus="question" (focusable, like the other games' fronts)
  it('the word is the focus target', async () => {
    const tag = openTag(await render(A), 'word a');
    expect(tag).toContain('data-focus="question"');
    expect(tag).toContain('tabindex="-1"');
  });

  // plan step 1 '.round-actions with one full-width primary button "Got it" (data-focus="next")'
  it('"Got it" is the one full-width button in .round-actions, marked as next', async () => {
    const html = await render(A);
    const actions = elements(html, 'round-actions');
    expect(actions).toHaveLength(1);
    const tags = [...actions[0].matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
    expect(tags).toHaveLength(1);
    expect(shown(actions[0])).toBe('Got it');
    expect(tags[0]).toContain('data-focus="next"');
    expect(tags[0]).toMatch(/class="[^"]*\bbtn--block\b/);
    expect(tags[0]).toContain('type="button"');
  });
});
