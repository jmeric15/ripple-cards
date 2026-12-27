import { useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { Icon } from '../design/Icon';
import { Pip } from '../design/Pip';
import {
  GOAL_ESTIMATES,
  GOAL_LEVELS,
  GOAL_MINUTES,
  NEW_WORDS_BATCH,
  goalReviewsLine,
  type GoalMinutes,
} from '../schedule/goal';
import { readSettings, saveSettings } from '../settings/settings';

type Step = 'hello' | 'goal' | 'rounds' | 'stages' | 'done';
const STEPS: Step[] = ['hello', 'goal', 'rounds', 'stages', 'done'];

// The walkthrough's words, from the README's Today section.
const WALKTHROUGH: Record<Exclude<Step, 'hello' | 'goal'>, { title: string; text: string }> = {
  rounds: {
    title: 'Your day in rounds',
    text: 'Each day Ripple puts the words due today, and a few new ones, into a round for each level: New words, Recognise, Build, Recall and Master. Start them in any order; Stop keeps your place.',
  },
  stages: {
    title: 'Words climb the levels',
    text: "Each new word starts with Test it first: type its meaning, or say it's new and meet it in matching pairs. Then Recognise plays Multiple choice, Pick the word or Swipe true or false; Build, Spell the word; Recall, Typing with a hint, Fill the gap or Sentence builder; Master, Typing.",
  },
  done: {
    title: 'Done for today',
    text: "When every round is finished, Today says Day complete! and you're done for today. Keep going adds more new words if you want them; each answer sets when a word comes back.",
  },
};

const TITLES: Record<Step, string> = {
  hello: 'Welcome to Ripple',
  goal: 'Your daily goal',
  rounds: WALKTHROUGH.rounds.title,
  stages: WALKTHROUGH.stages.title,
  done: WALKTHROUGH.done.title,
};

/** Unseen, so VoiceOver reads a card's lines as one phrase: "Hardcore, 45 minutes, About …". */
const pause = () => <span class="visually-hidden">, </span>;

/** The goal step: a choice of the six levels, each with its estimate, then how new words fit it. */
function GoalChoice({ minutes, onGoal }: Pick<WelcomeViewProps, 'minutes' | 'onGoal'>) {
  return (
    <>
      <p>How long you'd like to practise each day.</p>
      <fieldset class="welcome__goals">
        <legend class="visually-hidden">Daily goal</legend>
        {GOAL_MINUTES.map((option) => {
          const reviews = goalReviewsLine(option);
          return (
            <label
              key={option}
              class={`welcome__goal${option === minutes ? ' welcome__goal--chosen' : ''}`}
            >
              <input
                type="radio"
                name="daily-goal"
                value={option}
                checked={option === minutes}
                onChange={() => onGoal(option)}
              />
              <span class="welcome__goal-text">
                <span class="welcome__goal-head">
                  <span class="welcome__goal-name">{GOAL_LEVELS[option].name}</span>
                  {pause()}
                  <span class="welcome__goal-minutes muted">{option} minutes</span>
                </span>
                {pause()}
                <span class="muted">{GOAL_ESTIMATES[option]}</span>
                {reviews && (
                  <>
                    {pause()}
                    <span class="welcome__goal-reviews">
                      <Icon name="trend-up" />
                      {reviews}
                    </span>
                  </>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      <div class="welcome__how">
        <h2>How it works</h2>
        <p class="muted">
          Reviews always come first. New words fill the time left, {NEW_WORDS_BATCH} at a time, up
          to {GOAL_LEVELS[minutes].newWordsMax} a day.
        </p>
        <p class="muted">
          Words you already know in Test it first don't take a place. A word you keep missing comes
          back sooner, so it takes time before new words do.
        </p>
      </div>
      <p class="muted">These are estimates. The app learns your own pace as you go.</p>
    </>
  );
}

interface WelcomeViewProps {
  step: Step;
  minutes: GoalMinutes;
  onGoal: (minutes: GoalMinutes) => void;
  onNext: () => void;
  onSkip: () => void;
}

/** One step of the first run: a welcome, the daily goal, then three walkthrough cards. No hooks. */
export function WelcomeView({ step, minutes, onGoal, onNext, onSkip }: WelcomeViewProps) {
  const place = `${STEPS.indexOf(step) + 1} of ${STEPS.length}`;
  return (
    <section class="welcome">
      <h1 class="screen-title" data-focus="screen" tabIndex={-1}>
        {TITLES[step]}
      </h1>
      {/* After the heading, where focus lands, so VoiceOver reads it next; shown above it. */}
      <p class="muted welcome__place">{place}</p>
      {step === 'hello' && (
        <>
          <Pip pose="happy" size={96} />
          <p>
            A few minutes a day, a round at a time. It works offline, and your words stay on this
            phone.
          </p>
        </>
      )}
      {step === 'goal' && <GoalChoice minutes={minutes} onGoal={onGoal} />}
      {step !== 'hello' && step !== 'goal' && <p>{WALKTHROUGH[step].text}</p>}
      <button type="button" class="btn btn--block" onClick={onNext}>
        {step === 'done' ? 'Pick your words' : 'Next'}
      </button>
      {(step === 'rounds' || step === 'stages') && (
        <button type="button" class="btn btn--ghost btn--block" onClick={onSkip}>
          Skip
        </button>
      )}
    </section>
  );
}

/** The first run: holds the step and the goal, saved on each choice; finishing or skipping calls `onDone`. */
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('hello');
  const [minutes, setMinutes] = useState(() => readSettings().dailyGoal.minutes);
  const root = useRef<HTMLDivElement>(null);
  useFocusOnChange(root, step, '[data-focus="screen"]');
  const next = () => {
    const at = STEPS.indexOf(step);
    if (at === STEPS.length - 1) return onDone();
    setStep(STEPS[at + 1]);
  };
  const goal = (chosen: GoalMinutes) => {
    saveSettings({ ...readSettings(), dailyGoal: { minutes: chosen } });
    setMinutes(chosen);
  };
  return (
    <div ref={root}>
      <WelcomeView step={step} minutes={minutes} onGoal={goal} onNext={next} onSkip={onDone} />
    </div>
  );
}
