import { useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { Pip } from '../design/Pip';
import { Stepper } from '../design/Stepper';
import { NEW_PER_DAY_MAX } from '../schedule/queue';
import { readSettings, saveSettings } from '../settings/settings';
import { forecastLine } from './forecast';

type Step = 'goal' | 'rounds' | 'stages' | 'done';
const STEPS: Step[] = ['goal', 'rounds', 'stages', 'done'];

// The walkthrough's words, from the README's Today section.
const WALKTHROUGH: Record<Exclude<Step, 'goal'>, { title: string; text: string }> = {
  rounds: {
    title: 'Your day in rounds',
    text: 'Each day Ripple puts the words due today, and a few new ones, into a round for each level, from New words to Master. Start them in any order; Stop keeps your place.',
  },
  stages: {
    title: 'Words grow in stages',
    text: 'A new word is shown with its meaning, then played as matching pairs. Reviews start as multiple choice; once a word sticks for a week, you switch to typing it.',
  },
  done: {
    title: 'Done for today',
    text: "When every round is finished the ring fills and you're done for today. Keep going adds more new words if you want them; each answer sets when a word comes back.",
  },
};

interface WelcomeViewProps {
  step: Step;
  newPerDay: number;
  onGoal: (newPerDay: number) => void;
  onNext: () => void;
  onSkip: () => void;
}

/** One step of the first run: the daily goal, then three walkthrough cards. No hooks. */
export function WelcomeView({ step, newPerDay, onGoal, onNext, onSkip }: WelcomeViewProps) {
  const place = `${STEPS.indexOf(step) + 1} of ${STEPS.length}`;
  const title = step === 'goal' ? 'Welcome to Ripple' : WALKTHROUGH[step].title;
  return (
    <section class="welcome">
      <h1 class="screen-title" data-focus="screen" tabIndex={-1}>
        {title}
      </h1>
      {/* After the heading, where focus lands, so VoiceOver reads it next; shown above it. */}
      <p class="muted welcome__place">{place}</p>
      {step === 'goal' ? (
        <>
          <Pip pose="happy" size={96} />
          <p>
            A few minutes a day, a round at a time. It works offline, and your words stay on this
            phone.
          </p>
          <div class="settings-row">
            <span id="welcome-goal-label">New cards per day</span>
            <Stepper
              labelledBy="welcome-goal-label"
              describedBy="welcome-forecast"
              value={newPerDay}
              min={0}
              max={NEW_PER_DAY_MAX}
              onChange={onGoal}
            />
          </div>
          {/* Not live: the Stepper's value already announces each tap; this is read on focus. */}
          <p id="welcome-forecast" class="muted">
            {forecastLine(newPerDay)}
          </p>
        </>
      ) : (
        <p>{WALKTHROUGH[step].text}</p>
      )}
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

/** The first run: holds the step and saves the goal to Settings on each tap. */
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('goal');
  const [newPerDay, setNewPerDay] = useState(() => readSettings().newPerDay);
  const root = useRef<HTMLDivElement>(null);
  useFocusOnChange(root, step, '[data-focus="screen"]');
  const next = () => {
    const at = STEPS.indexOf(step);
    if (at === STEPS.length - 1) return onDone();
    setStep(STEPS[at + 1]);
  };
  return (
    <div ref={root}>
      <WelcomeView
        step={step}
        newPerDay={newPerDay}
        onGoal={(goal) => {
          setNewPerDay(goal);
          saveSettings({ ...readSettings(), newPerDay: goal });
        }}
        onNext={next}
        onSkip={onDone}
      />
    </div>
  );
}
