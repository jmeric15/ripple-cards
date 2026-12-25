import { useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { Pip } from '../design/Pip';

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
  onNext: () => void;
  onSkip: () => void;
}

/** One step of the first run: a welcome with the daily goal, then three walkthrough cards. No hooks. */
export function WelcomeView({ step, onNext, onSkip }: WelcomeViewProps) {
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
          {/* The default New cards per day (10) gives the 15-minute goal. */}
          <p class="muted">
            New words fit a daily goal of about 15 minutes. You can change it in Settings.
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

/** The first run: holds the step; finishing or skipping calls `onDone`. */
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('goal');
  const root = useRef<HTMLDivElement>(null);
  useFocusOnChange(root, step, '[data-focus="screen"]');
  const next = () => {
    const at = STEPS.indexOf(step);
    if (at === STEPS.length - 1) return onDone();
    setStep(STEPS[at + 1]);
  };
  return (
    <div ref={root}>
      <WelcomeView step={step} onNext={next} onSkip={onDone} />
    </div>
  );
}
