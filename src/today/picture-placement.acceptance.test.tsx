import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { LevelRise } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';
import { elements } from './fixtures';
import { FlipCardView } from './FlipCardView';
import { gapOf } from './gap';
import { IntroCardView } from './IntroCardView';
import type { Swipe } from './SwipeCard';
import type { SwipeQuestion } from './swipe';
import { SwipeStageView } from './SwipeStageView';
import { TypeCardView } from './TypeCardView';
import { puzzleOf } from './unscramble';
import { UnscrambleView } from './UnscrambleView';

// Acceptance, 18.4 plan v3 Step 2 (Round views show a picture); lands with Step 2. Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md:80-81 (Q6) "Pictures show":
//   "with the meaning only"; request.md:62-64 approved the milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 229 "The picture goes with the meaning (Q6)";
//   296-297 "under the meaning on Meet's intro card, in the answer panel after every answer, on
//   Flip's back"; 297-298 "A back-to-front card shows it with its prompt (the meaning is the prompt
//   there)"; 298-299 "Never with a forward card's prompt, where it would give the answer away among
//   the options"; 307-308 Alt text "Picture for <meaning>".
// - plan:Step 2 gives each view's optional `picture` prop (an object URL).
// - gate1:N = request.md line N, "## Gate 1 (2026-12-26)": every Unsettled item took the plan's
//   behaviour; 101 "U1 once per screen (a back-to-front prompt's picture not repeated in the
//   panel)"; 101-102 "U2 Fill the gap, Pick the word, Spell the word and Sentence builder show it on
//   the prompt by the meaning"; 102-103 "U3 panel order chip → the view's own lines → picture →
//   example → notes"; 105-106 "U8 intro picture before the example, after both lines on a
//   back-to-front intro"; 108-109 "U13 a right swipe has no panel, so no picture".
// U5 (Test it first shows it in its panel) needs the screen's effects: checks.md C1.
// Flip renders both faces at once (the turned one only inert and aria-hidden): asserted per face.
const noop = () => {};
const PICTURE = 'blob:http://localhost:5173/5e0c';
const KOSHKA: StoredCard = {
  ...{ key: 'front:кошка', front: 'кошка', back: 'cat', example: 'Моя кошка спит.' },
  ...{ notes: 'feminine noun', tags: [], archived: false, createdAt: 1 },
};
/** The back-to-front card: its prompt is the meaning "cat", its answer the word. */
const BACK_TO_FRONT = reverseOf(KOSHKA);
const MEANINGS = ['dog', 'cat', 'house', 'bird'];
const WORDS = ['собака', 'кошка', 'дом', 'птица'];
const TYPED = { text: 'cat', result: 'right' as const };

/** The picture's img tags in `markup`; each must be this word's, named for its meaning. */
const pictures = (markup: string) => {
  const tags = markup.match(/<img\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    expect(tag).toContain(`src="${PICTURE}"`);
    expect(tag).toContain('alt="Picture for cat"'); // milestone:307-308
  }
  return tags;
};
const only = (markup: string, cls: string) => {
  const found = elements(markup, cls);
  if (found.length !== 1) throw new Error(`expected one .${cls}, found ${found.length}`);
  return found[0];
};
/** The question's card (`.flip-card`) and the answer panel. */
const promptOf = (markup: string) => only(markup, 'flip-card');
const panelOf = (markup: string) => only(markup, 'answer-panel');

describe("Meet's intro card (milestone:296 'under the meaning on Meet's intro card')", () => {
  it.each([
    ['a new word', KOSHKA],
    ['a word new back to front', BACK_TO_FRONT],
  ])('%s shows its picture under its meaning', (_, card) => {
    const page = renderToString(<IntroCardView card={card} onNext={noop} picture={PICTURE} />);
    const intro = only(page, 'intro-card');
    expect(pictures(page)).toHaveLength(1);
    expect(pictures(intro)).toHaveLength(1);
    const meaning = intro.indexOf('>cat</p>');
    expect(meaning).toBeGreaterThan(-1);
    expect(intro.indexOf('<img')).toBeGreaterThan(meaning);
  });

  // gate1:105-106 U8: picture, then the example, then the notes.
  it('a new word: the meaning, then the picture, then the example and the notes', () => {
    const page = renderToString(<IntroCardView card={KOSHKA} onNext={noop} picture={PICTURE} />);
    const intro = only(page, 'intro-card');
    const at = ['>cat</p>', '<img', '>Моя кошка спит.</p>', '>feminine noun</p>'].map((s) =>
      intro.indexOf(s),
    );
    expect(at.every((i) => i > -1)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  // gate1:105-106 U8: on a back-to-front intro the meaning comes first and the word under it; the
  // picture follows both lines, before the example.
  it('a word new back to front: the picture after both lines, before the example', () => {
    const page = renderToString(
      <IntroCardView card={BACK_TO_FRONT} onNext={noop} picture={PICTURE} />,
    );
    const intro = only(page, 'intro-card');
    const lineEnd = (cls: string) => {
      const [line] = elements(intro, cls);
      return intro.indexOf(line) + line.length;
    };
    const img = intro.indexOf('<img');
    expect(img).toBeGreaterThanOrEqual(lineEnd('intro-card__front'));
    expect(img).toBeGreaterThanOrEqual(lineEnd('intro-card__back'));
    expect(intro.indexOf('>Моя кошка спит.</p>')).toBeGreaterThan(img);
  });
});

// The meaning is the answer here, so the prompt never shows it; the panel does once answered.
describe('forward questions: never on the prompt, in the answer panel once answered (milestone:296-299)', () => {
  const forward: [string, (answered: boolean) => string][] = [
    [
      'Multiple choice',
      (answered) =>
        renderToString(
          <ChoiceCardView
            {...{ card: KOSHKA, options: MEANINGS, answer: 1, onPick: noop, onNext: noop }}
            picked={answered ? 0 : undefined}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Type',
      (answered) =>
        renderToString(
          <TypeCardView
            {...{ card: KOSHKA, onSubmit: noop, onNext: noop }}
            typed={answered ? TYPED : undefined}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Hint',
      (answered) =>
        renderToString(
          <TypeCardView
            {...{ card: KOSHKA, hint: 'cat', onSubmit: noop, onNext: noop }}
            typed={answered ? TYPED : undefined}
            picture={PICTURE}
          />,
        ),
    ],
  ];

  it.each(forward)(
    '%s: no picture before the answer; once answered, in the panel only',
    (_, at) => {
      expect(pictures(at(false))).toHaveLength(0);
      const answered = at(true);
      expect(pictures(answered)).toHaveLength(1);
      expect(pictures(panelOf(answered))).toHaveLength(1);
      expect(pictures(promptOf(answered))).toHaveLength(0);
    },
  );
});

describe('back-to-front questions: the picture comes with the prompt (milestone:297-298)', () => {
  const backToFront: [string, (answered: boolean) => string][] = [
    [
      'Multiple choice',
      (answered) =>
        renderToString(
          <ChoiceCardView
            {...{ card: BACK_TO_FRONT, options: WORDS, answer: 1, onPick: noop, onNext: noop }}
            picked={answered ? 0 : undefined}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Type',
      (answered) =>
        renderToString(
          <TypeCardView
            {...{ card: BACK_TO_FRONT, onSubmit: noop, onNext: noop }}
            typed={answered ? { text: 'кошка', result: 'right' } : undefined}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Hint',
      (answered) =>
        renderToString(
          <TypeCardView
            {...{ card: BACK_TO_FRONT, hint: 'кошка', onSubmit: noop, onNext: noop }}
            typed={answered ? { text: 'кошка', result: 'right' } : undefined}
            picture={PICTURE}
          />,
        ),
    ],
  ];

  it.each(backToFront)('%s: the prompt shows it, and it stays on screen once answered', (_, at) => {
    const asked = at(false);
    expect(pictures(asked)).toHaveLength(1);
    expect(pictures(promptOf(asked))).toHaveLength(1);
    expect(pictures(at(true)).length).toBeGreaterThanOrEqual(1);
  });

  // gate1:101 U1 "once per screen": the answered screen keeps the prompt card above the panel, so
  // the prompt's picture isn't repeated in the panel.
  it.each(backToFront)('%s, answered: once, with the prompt, not again in the panel', (_, at) => {
    const answered = at(true);
    expect(pictures(answered)).toHaveLength(1);
    expect(pictures(promptOf(answered))).toHaveLength(1);
    expect(pictures(panelOf(answered))).toHaveLength(0);
  });
});

describe("Flip cards, per face (milestone:296 'on Flip's back'; 297-299)", () => {
  const flip = (card: StoredCard, revealed: boolean) =>
    renderToString(
      <FlipCardView {...{ card, revealed, onReveal: noop, onAnswer: noop }} picture={PICTURE} />,
    );
  const face = (markup: string, side: 'front' | 'back') => only(markup, `flip__face--${side}`);

  it('forward: the back face shows it under the answer, the front face (the prompt) never', () => {
    expect(pictures(face(flip(KOSHKA, false), 'front'))).toHaveLength(0);
    expect(pictures(face(flip(KOSHKA, true), 'front'))).toHaveLength(0);
    expect(pictures(face(flip(KOSHKA, true), 'back'))).toHaveLength(1);
  });

  it('back-to-front: the front face (the meaning is the prompt) and the back face show it', () => {
    expect(pictures(face(flip(BACK_TO_FRONT, false), 'front'))).toHaveLength(1);
    expect(pictures(face(flip(BACK_TO_FRONT, true), 'back'))).toHaveLength(1);
  });
});

describe('Swipe true or false (milestone:297 "in the answer panel after every answer"; 298-299)', () => {
  const SWIPE: Swipe = {
    ...{ turn: 'кошка|0', dx: 0, dragging: false, answer: noop },
    handlers: {
      ...{ onPointerDown: noop, onPointerMove: noop, onPointerUp: noop },
      ...{ onPointerCancel: noop, onLostPointerCapture: noop },
    },
  };
  const QUESTION: SwipeQuestion = { card: KOSHKA, truth: false, wrong: 'dog' };
  const stage = (held: boolean) =>
    renderToString(
      <SwipeStageView
        {...{ swipe: SWIPE, question: QUESTION, held, onNext: noop }}
        last={held ? { question: QUESTION, right: false } : undefined}
        picture={PICTURE}
      />,
    );

  // The statement "кошка means dog" is a forward prompt: a picture would answer it.
  it('the statement never shows it; a miss held for Next shows it in the panel', () => {
    expect(pictures(stage(false))).toHaveLength(0);
    const missed = stage(true);
    expect(pictures(missed)).toHaveLength(1);
    expect(pictures(panelOf(missed))).toHaveLength(1);
    expect(pictures(only(missed, 'stage-card'))).toHaveLength(0);
  });

  // gate1:108-109 U13: a right swipe moves straight on, with no panel, so no picture.
  it('a right swipe shows none, unlike a miss held for Next', () => {
    const right = renderToString(
      <SwipeStageView
        {...{ swipe: SWIPE, question: QUESTION, held: false, onNext: noop }}
        last={{ question: QUESTION, right: true }}
        picture={PICTURE}
      />,
    );
    expect(right).toContain('Right — кошка doesn'); // the status line says it was answered
    expect(pictures(right)).toHaveLength(0);
    expect(pictures(stage(true))).toHaveLength(1);
  });
});

// These prompts already show the meaning; after an answer the picture is on screen (milestone:297
// "in the answer panel after every answer"). Where it sits (gate1:101-102, U2) is tested at the end.
describe('games that show the meaning to build or fill from: the picture is on screen once answered', () => {
  const gap = gapOf(KOSHKA);
  if (!gap) throw new Error('fixture: the example must blank the word');
  const answeredGames: [string, () => string][] = [
    [
      'Fill the gap',
      () =>
        renderToString(
          <TypeCardView
            {...{ card: KOSHKA, gap, answer: 'кошка', onSubmit: noop, onNext: noop }}
            typed={{ text: 'кошка', result: 'right' }}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Pick the word',
      () =>
        renderToString(
          <ChoiceCardView
            {...{ card: KOSHKA, gap, options: WORDS, answer: 1, onPick: noop, onNext: noop }}
            picked={1}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Spell the word',
      () =>
        renderToString(
          <UnscrambleView
            {...{ card: KOSHKA, puzzle: puzzleOf(KOSHKA, 'unscramble', 'seed'), placed: [] }}
            {...{ result: 'wrong' as const, onPlace: noop, onRemove: noop, onCheck: noop }}
            onNext={noop}
            picture={PICTURE}
          />,
        ),
    ],
    [
      'Sentence builder',
      () =>
        renderToString(
          <UnscrambleView
            {...{ card: KOSHKA, puzzle: puzzleOf(KOSHKA, 'sentence', 'seed'), placed: [] }}
            {...{ result: 'right' as const, onPlace: noop, onRemove: noop, onCheck: noop }}
            onNext={noop}
            picture={PICTURE}
          />,
        ),
    ],
  ];

  it.each(answeredGames)('%s', (_, answered) => {
    expect(pictures(answered()).length).toBeGreaterThanOrEqual(1);
  });
});

// gate1:101-102 U2: these prompts already show the meaning, so the picture sits there by the meaning,
// once per screen (U1's rule): never repeated in the panel.
describe('Fill the gap, Pick the word, Spell the word, Sentence builder: on the prompt by the meaning (gate1:101-102)', () => {
  const gap = gapOf(KOSHKA);
  if (!gap) throw new Error('fixture: the example must blank the word');
  const unscramble = (game: 'unscramble' | 'sentence', answered: boolean) =>
    renderToString(
      <UnscrambleView
        {...{ card: KOSHKA, puzzle: puzzleOf(KOSHKA, game, 'seed'), placed: [] }}
        {...{ onPlace: noop, onRemove: noop, onCheck: noop, onNext: noop }}
        result={answered ? 'wrong' : undefined}
        picture={PICTURE}
      />,
    );
  // [game, render before / after the answer, the prompt card's class]
  const meaningGames: [string, (answered: boolean) => string, string][] = [
    [
      'Fill the gap',
      (answered) =>
        renderToString(
          <TypeCardView
            {...{ card: KOSHKA, gap, answer: 'кошка', onSubmit: noop, onNext: noop }}
            typed={answered ? { text: 'кошка', result: 'right' } : undefined}
            picture={PICTURE}
          />,
        ),
      'flip-card',
    ],
    [
      'Pick the word',
      (answered) =>
        renderToString(
          <ChoiceCardView
            {...{ card: KOSHKA, gap, options: WORDS, answer: 1, onPick: noop, onNext: noop }}
            picked={answered ? 1 : undefined}
            picture={PICTURE}
          />,
        ),
      'flip-card',
    ],
    ['Spell the word', (answered) => unscramble('unscramble', answered), 'unscramble'],
    ['Sentence builder', (answered) => unscramble('sentence', answered), 'unscramble'],
  ];

  it.each(meaningGames)('%s: before the answer, on the prompt under the meaning', (_, at, card) => {
    const asked = at(false);
    const prompt = only(asked, card);
    expect(pictures(asked)).toHaveLength(1);
    expect(pictures(prompt)).toHaveLength(1);
    const meaning = prompt.indexOf('>cat</p>');
    expect(meaning).toBeGreaterThan(-1);
    expect(prompt.indexOf('<img')).toBeGreaterThan(meaning);
  });

  it.each(meaningGames)(
    '%s: once answered, still on the prompt, not in the panel',
    (_, at, card) => {
      const answered = at(true);
      expect(pictures(answered)).toHaveLength(1);
      expect(pictures(only(answered, card))).toHaveLength(1);
      expect(pictures(panelOf(answered))).toHaveLength(0);
    },
  );
});

// gate1:102-103 U3: in the answer panel, the level chip, the view's own lines, then the picture, the
// example and the notes.
describe('the answer panel’s order (gate1:102-103)', () => {
  const LEVEL_UP: LevelRise = { from: 2, to: 3 };
  /** Each needle's place in `panel`, all present and in this order. */
  const expectInOrder = (panel: string, needles: string[]) => {
    const at = needles.map((needle) => panel.indexOf(needle));
    expect(
      at.every((i) => i > -1),
      `all of ${needles.join(' | ')}`,
    ).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  };
  const DETAILS = ['<img', '>Моя кошка спит.</p>', '>feminine noun</p>'];

  it('Type, a typo that levels up: chip, what was typed, picture, example, notes', () => {
    const page = renderToString(
      <TypeCardView
        {...{ card: KOSHKA, onSubmit: noop, onNext: noop, levelUp: LEVEL_UP }}
        typed={{ text: 'catt', result: 'typo' }}
        picture={PICTURE}
      />,
    );
    expectInOrder(panelOf(page), ['id="answer-level"', 'You typed: catt', ...DETAILS]);
  });

  it('Type, a miss: what was typed, I was right, picture, example, notes', () => {
    const page = renderToString(
      <TypeCardView
        {...{ card: KOSHKA, onSubmit: noop, onNext: noop, onOverrule: noop }}
        typed={{ text: 'dog', result: 'wrong' }}
        picture={PICTURE}
      />,
    );
    expectInOrder(panelOf(page), ['You typed: dog', 'I was right', ...DETAILS]);
  });

  it('Multiple choice that levels up: chip, picture, example, notes', () => {
    const page = renderToString(
      <ChoiceCardView
        {...{ card: KOSHKA, options: MEANINGS, answer: 1, onPick: noop, onNext: noop }}
        {...{ picked: 1, levelUp: LEVEL_UP }}
        picture={PICTURE}
      />,
    );
    expectInOrder(panelOf(page), ['id="answer-level"', ...DETAILS]);
  });

  it('a missed swipe: picture, example, notes', () => {
    const question: SwipeQuestion = { card: KOSHKA, truth: true, wrong: 'dog' };
    const swipe: Swipe = {
      ...{ turn: 'кошка|1', dx: 0, dragging: false, answer: noop },
      handlers: {
        ...{ onPointerDown: noop, onPointerMove: noop, onPointerUp: noop },
        ...{ onPointerCancel: noop, onLostPointerCapture: noop },
      },
    };
    const page = renderToString(
      <SwipeStageView
        {...{ swipe, question, held: true, onNext: noop }}
        last={{ question, right: false }}
        picture={PICTURE}
      />,
    );
    expectInOrder(panelOf(page), DETAILS);
  });
});
