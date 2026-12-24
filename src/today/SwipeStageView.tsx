import { AnswerPanel } from './AnswerPanel';
import { SwipeCard, type Swipe } from './SwipeCard';
import { meaningOf, type SwipeQuestion } from './swipe';

/** A swipe answer just given: the statement and whether it was judged right. */
export interface SwipeAnswered {
  question: SwipeQuestion;
  right: boolean;
}

/** An answer's result in words, with the word's real meaning: "Not quite — собака means dog". */
export const swipeStatus = ({ question, right }: SwipeAnswered): string =>
  `${right ? 'Right' : 'Not quite'} — ${question.card.front} means ${question.card.back}`;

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
}: {
  swipe: Swipe;
  /** The statement in play, or the one missed while `held`. */
  question: SwipeQuestion;
  /** The last answer given in this stage, for the status line. */
  last?: SwipeAnswered;
  /** The last answer was a miss, which waits for Next. */
  held: boolean;
  onNext: () => void;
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
            {card.example && <p>{card.example}</p>}
            {card.notes && <p class="muted">{card.notes}</p>}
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
