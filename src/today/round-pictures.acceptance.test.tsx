import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { frontGroups } from './choice';
import { elements } from './fixtures';
import type { MatchStep } from './matching';
import { pictureKeysOf, RoundView } from './Round';
import type { Session } from './session';
import type { Swipe } from './SwipeCard';
import type { SwipeQuestion } from './swipe';

// Acceptance, 18.4 plan v3 Step 3 (Rounds and Test it first load their pictures); lands with Step 3.
// Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md:80-81 (Q6) "Pictures show":
//   "with the meaning only"; request.md:62-64 approved the milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 296-299 where it shows ("under the meaning on
//   Meet's intro card, in the answer panel after every answer, on Flip's back. A back-to-front card
//   shows it with its prompt … Never with a forward card's prompt, where it would give the answer
//   away among the options"); 302-303 "A back-to-front card reads its word's by `baseKeyOf`"; 305-306
//   "A round loads only its own cards' pictures … Which pictures a round needs is a pure function
//   (tested)"; 307-308 Alt text "Picture for <meaning>".
// - plan:Step 3 gives the names: Round.tsx `pictureKeysOf(cards)`, RoundView's optional `pictures`
//   (object URLs by the word's key).
// - gate1:N = request.md line N, "## Gate 1 (2026-12-26)": every Unsettled item took the plan's
//   behaviour; 107 "U10 pictureKeysOf first-seen order" (so the keys compare in order, not sorted).
// Loading, revoking and re-reading after an edit run in effects: checks.md L2, L4.
const noop = () => {};
const DAY_KEY = '2026-03-10';
const word = (front: string, back: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back, tags: [], archived: false, createdAt: 1 },
});
const KOSHKA = word('кошка', 'cat');
const SOBAKA = word('собака', 'dog');
const DOM = word('дом', 'house');
const PTITSA = word('птица', 'bird');
const DECK = [KOSHKA, SOBAKA, DOM, PTITSA];
const POOL = DECK.map((card) => card.back);
const KOSHKA_URL = 'blob:http://localhost:5173/a1';
const SOBAKA_URL = 'blob:http://localhost:5173/b2';

const session = (...cards: StoredCard[]): Session => ({
  pending: cards.map((card) => ({ card, reask: false })),
  missed: 0,
});
type Props = Parameters<typeof RoundView>[0];
const props = (over: Partial<Props>): Props => ({
  ...{ session: session(KOSHKA, SOBAKA), dayKey: DAY_KEY, pool: POOL, game: 'choice', total: 2 },
  ...{ started: { at: 0, cards: 0 }, step: { revealed: false }, onReveal: noop, onPick: noop },
  ...{ onSubmit: noop, onAnswer: noop, onGrade: noop, onExit: noop },
  ...over,
});
const html = (over: Partial<Props>) => renderToString(<RoundView {...props(over)} />);
const imgs = (markup: string) => markup.match(/<img\b[^>]*>/g) ?? [];
const only = (markup: string, cls: string) => {
  const found = elements(markup, cls);
  if (found.length !== 1) throw new Error(`expected one .${cls}, found ${found.length}`);
  return found[0];
};
const ANSWERED = { revealed: false, pick: { index: 0, right: false }, answeredAt: 0 };

describe('pictureKeysOf (milestone:305-306 "Which pictures a round needs is a pure function")', () => {
  it('a round of no words needs none', () => {
    expect(pictureKeysOf([])).toEqual([]);
  });

  it('needs each of its own words once', () => {
    expect(pictureKeysOf([KOSHKA, SOBAKA, KOSHKA])).toEqual(['front:кошка', 'front:собака']);
  });

  // milestone:303 "A back-to-front card reads its word's by `baseKeyOf`": one picture per word.
  it('a back-to-front card needs its word’s picture, shared with the forward card', () => {
    expect(pictureKeysOf([reverseOf(DOM)])).toEqual(['front:дом']);
    expect(pictureKeysOf([KOSHKA, reverseOf(KOSHKA), reverseOf(SOBAKA)])).toEqual([
      'front:кошка',
      'front:собака',
    ]);
  });

  // gate1:107 U10: in the order the words are first seen, a reverse card counting as its word.
  it('lists the words in the order first seen, not sorted', () => {
    const cards = [PTITSA, DOM, reverseOf(PTITSA), reverseOf(KOSHKA), DOM, KOSHKA];
    expect(pictureKeysOf(cards)).toEqual(['front:птица', 'front:дом', 'front:кошка']);
  });
});

describe('RoundView shows the head’s picture from `pictures`', () => {
  const pictures = { [KOSHKA.key]: KOSHKA_URL };

  // milestone:296 "under the meaning on Meet's intro card"
  it("shows a new word's picture on its intro card", () => {
    const page = html({ pictures, intro: { card: KOSHKA, onNext: noop } });
    const intro = only(page, 'intro-card');
    expect(imgs(page)).toHaveLength(1);
    expect(imgs(intro)).toHaveLength(1);
    expect(imgs(intro)[0]).toContain(`src="${KOSHKA_URL}"`);
    expect(imgs(intro)[0]).toContain('alt="Picture for cat"');
  });

  // milestone:296-299: a forward multiple choice asks for the meaning, so only the panel shows it.
  it('a forward multiple choice shows none before the answer, then the picture in the panel', () => {
    expect(imgs(html({ pictures }))).toHaveLength(0);
    const answered = html({ pictures, step: ANSWERED });
    expect(imgs(answered)).toHaveLength(1);
    const panel = imgs(only(answered, 'answer-panel'));
    expect(panel).toHaveLength(1);
    expect(panel[0]).toContain(`src="${KOSHKA_URL}"`);
    expect(panel[0]).toContain('alt="Picture for cat"');
  });

  it('shows another word’s picture only for that word, and none for a word without one', () => {
    const both = { [SOBAKA.key]: SOBAKA_URL };
    const sobaka = html({ pictures: both, session: session(SOBAKA, KOSHKA), step: ANSWERED });
    expect(imgs(sobaka)).toHaveLength(1);
    expect(imgs(sobaka)[0]).toContain(`src="${SOBAKA_URL}"`);
    expect(imgs(sobaka)[0]).toContain('alt="Picture for dog"');
    // кошка has no picture: no frame, and not собака's
    expect(imgs(html({ pictures: both, step: ANSWERED }))).toHaveLength(0);
  });

  // milestone:297-298, 303: the reverse head `rev:front:кошка` finds the word's picture by its base key.
  it('a back-to-front multiple choice shows its word’s picture with its prompt', () => {
    const page = html({
      pictures,
      session: session(reverseOf(KOSHKA), SOBAKA),
      fronts: frontGroups(DECK),
    });
    const prompt = imgs(only(page, 'flip-card'));
    expect(prompt).toHaveLength(1);
    expect(prompt[0]).toContain(`src="${KOSHKA_URL}"`);
    expect(prompt[0]).toContain('alt="Picture for cat"');
  });

  // milestone:297 "in the answer panel after every answer"; 298-299 never on the statement.
  it('a swipe statement shows none; a miss held for Next shows the picture in its panel', () => {
    const swipe: Swipe = {
      ...{ turn: 'front:кошка|0', dx: 0, dragging: false, answer: noop },
      handlers: {
        ...{ onPointerDown: noop, onPointerMove: noop, onPointerUp: noop },
        ...{ onPointerCancel: noop, onLostPointerCapture: noop },
      },
    };
    const question: SwipeQuestion = { card: KOSHKA, truth: true, wrong: 'dog' };
    const swipeStage = (held: boolean) => ({
      ...{ swipe, question, held, onNext: noop },
      ...(held && { last: { question, right: false } }),
    });
    expect(imgs(html({ pictures, game: 'swipe', swipeStage: swipeStage(false) }))).toHaveLength(0);
    const missed = html({ pictures, game: 'swipe', swipeStage: swipeStage(true) });
    const panel = imgs(only(missed, 'answer-panel'));
    expect(imgs(missed)).toHaveLength(1);
    expect(panel).toHaveLength(1);
    expect(panel[0]).toContain(`src="${KOSHKA_URL}"`);
  });

  // milestone:298-299 "where it would give the answer away among the options": a matching board
  // pairs words with meanings, so it shows none, though the round has every picture.
  it('a matching board shows no picture, while the same round’s answer panel does', () => {
    const all = { [KOSHKA.key]: KOSHKA_URL, [SOBAKA.key]: SOBAKA_URL };
    const step: MatchStep = { board: [KOSHKA.key, SOBAKA.key], matched: [] };
    const matching = { step, cards: DECK, onTap: noop, onNext: noop, nextLabel: 'Next board' };
    expect(imgs(html({ pictures: all, game: 'matching', matching }))).toHaveLength(0);
    expect(imgs(html({ pictures: all, step: ANSWERED }))).toHaveLength(1);
  });
});
