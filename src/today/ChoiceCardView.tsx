import type { LevelRise } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { AnswerPanel, type AnswerResult } from './AnswerPanel';

interface ChoiceCardViewProps {
  card: StoredCard;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Index of the option picked, once there is one. */
  picked?: number;
  onPick: (index: number) => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  /** This miss brings the word to LEECH_LAPSES: the panel suggests rewriting it. */
  leech?: boolean;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
}

/** A multiple-choice card: the front and its options, then the result panel with Next. */
export function ChoiceCardView({
  card,
  options,
  answer,
  picked,
  onPick,
  levelUp,
  leech,
  onNext,
  onHold,
  onEdit,
}: ChoiceCardViewProps) {
  const done = picked !== undefined;
  return (
    <>
      <div class="card flip-card">
        <p class="flip-card__front" data-focus="question" tabIndex={-1}>
          {card.front}
        </p>
        <div class="choice" role="group" aria-label={card.front}>
          {options.map((option, i) => (
            <button
              key={option}
              type="button"
              class={`choice__option${done ? optionMark(i, answer, picked) : ''}`}
              disabled={done}
              onClick={() => onPick(i)}
            >
              {option}
              {done && i === answer && <Mark icon="✓" text="correct answer" />}
              {done && i === picked && i !== answer && <Mark icon="✗" text="your answer" />}
            </button>
          ))}
        </div>
      </div>
      <AnswerPanel
        result={done ? choiceResult(picked === answer, card.back) : undefined}
        levelUp={levelUp}
        leech={leech}
        onNext={onNext}
        onHold={onHold}
        onEdit={onEdit}
      >
        {card.example && <p>{card.example}</p>}
        {card.notes && <p class="muted">{card.notes}</p>}
      </AnswerPanel>
    </>
  );
}

function choiceResult(right: boolean, back: string): AnswerResult {
  if (right) return { tone: 'right', status: 'Correct!' };
  return { tone: 'wrong', status: `Not quite — the answer is ${back}` };
}

function optionMark(i: number, answer: number, picked: number) {
  if (i === answer) return ' choice__option--right motion-pop';
  return i === picked ? ' choice__option--wrong motion-shake' : '';
}

/** A symbol for sighted users and words for VoiceOver, so colour never carries the meaning alone. */
function Mark({ icon, text }: { icon: string; text: string }) {
  return (
    <>
      {' '}
      <span aria-hidden="true">{icon}</span>
      <span class="visually-hidden"> ({text})</span>
    </>
  );
}
