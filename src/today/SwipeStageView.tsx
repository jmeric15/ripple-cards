import { AnswerPanel } from './AnswerPanel';
import { SwipeCard, type Swipe } from './SwipeCard';
import { meaningOf, type SwipeQuestion } from './swipe';
import { wordDetails } from './wordDetails';

/** A swipe answer just given: the statement and whether it was judged right. */
export interface SwipeAnswered {
  question: SwipeQuestion;
  right: boolean;
}

/** An answer's result: what was right about the statement, or after a miss the word's meaning. Twins,
 * asked back to back, differ in truth (unless no false meaning was left), so the line changes. */
export function swipeStatus({ question, right }: SwipeAnswered): string {
  const { front, back } = question.card;
  if (!right) return `Not quite — ${front} means ${back}`;
  return question.truth
    ? `Right — ${front} means ${back}`
    : `Right — ${front} doesn't mean ${question.wrong}`;
}

/** "собака means cat": the statement a swipe question asks about. */
function Statement({ question }: { question: SwipeQuestion }) {
  return (
    <h3 class="stage-card__title" data-focus="question" tabIndex={-1}>
      <span class="swipe-card__word">{question.card.front}</span>{' '}
      <span class="swipe-card__means">means</span>{' '}
      <span class="swipe-card__meaning">{meaningOf(question)}</span>
    </h3>
  );
}

/**
 * A swipe stage's question: the statement on the swipe card, or, while a miss waits for Next, the
 * statement missed with the answer panel. The status line is always there, so VoiceOver reads each
 * result as it fills in, a right one too, which moves straight on.
 */
export function SwipeStageView({
  swipe,
  question,
  last,
  held,
  onNext,
  picture,
}: {
  swipe: Swipe;
  /** The statement in play, or the one missed while `held`. */
  question: SwipeQuestion;
  /** The last answer given in this stage, for the status line. */
  last?: SwipeAnswered;
  /** The last answer was a miss, which waits for Next. */
  held: boolean;
  onNext: () => void;
  /** The word's picture (an object URL): in a miss's panel, never on the statement it answers. */
  picture?: string;
}) {
  const status = last && swipeStatus(last);
  const { card } = question;
  return (
    <>
      <p class="visually-hidden" role="status">
        {status}
      </p>
      {held && status ? (
        <>
          <div class="card stage-card">
            <Statement question={question} />
          </div>
          <AnswerPanel result={{ tone: 'wrong', status }} onNext={onNext}>
            {wordDetails(card, picture)}
          </AnswerPanel>
        </>
      ) : (
        <SwipeCard swipe={swipe}>
          <Statement question={question} />
        </SwipeCard>
      )}
    </>
  );
}
