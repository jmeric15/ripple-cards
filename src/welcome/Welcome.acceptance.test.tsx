import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buttons, classes, elements, text } from '../today/testVnodes';
import { WelcomeScreen, WelcomeView } from './Welcome';

// Acceptance, plan step 3 ("Welcome screens"). request.md:60 "A short walkthrough of rounds,
// stages and "done for today": a few screens, skippable". Step names, "N of 4" and the buttons
// are plan step 3's.
// Acceptance, 15.5b-1 plan Step 1 (request.md below is 15.5b-1's): request.md:105-106 (Gate 1
// (15.5b), item 1) "the first run stops asking for New cards per day and drops its forecast
// line"; the goal it fills is request.md:49-50 (answer 3: 5–10 → 15 min; the default 10 sits
// there) and the design's "Daily goal ... (default 15)" (ripple-m13-16-design.md:43). The goal
// line's wording is the plan's.
type Props = Parameters<typeof WelcomeView>[0];
type Step = Props['step'];
const STEPS: Step[] = ['goal', 'rounds', 'stages', 'done'];
const noop = () => {};
// Acceptance, 15.5b-1 plan Step 1: WelcomeView loses newPerDay and onGoal
const props = (over: Partial<Props> = {}): Props => ({
  ...{ step: 'goal' as Step, onNext: noop, onSkip: noop },
  ...over,
});
const all = (over: Partial<Props> = {}) => elements(WelcomeView(props(over)));
const page = (over: Partial<Props> = {}) => text(WelcomeView(props(over))).replace(/\s+/g, ' ');
const labels = (over: Partial<Props> = {}) =>
  buttons(WelcomeView(props(over))).map((b) => text(b).trim());
const button = (over: Partial<Props>, label: string) =>
  buttons(WelcomeView(props(over))).find((b) => text(b).trim() === label);
// plan Step 1: "New words fit a daily goal of about 15 minutes. You can change it in Settings."
const GOAL_LINE =
  /New words fit a daily goal of about 15 minutes\. You can change it in Settings\./;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('every welcome step (plan step 3)', () => {
  it.each(STEPS.map((step, i) => [step, i + 1] as const))(
    '%s has one focusable h1.screen-title and says "%i of 4"',
    (step, n) => {
      const h1 = all({ step }).filter((el) => el.type === 'h1');
      expect(h1).toHaveLength(1);
      expect(classes(h1[0])).toContain('screen-title');
      expect(h1[0].props['data-focus']).toBe('screen');
      expect(text(h1[0].props.children).trim()).not.toBe('');
      expect(page({ step })).toContain(`${n} of 4`);
    },
  );
});

describe('step 1, the welcome (plan step 3; 15.5b-1 plan Step 1)', () => {
  it('is headed "Welcome to Ripple"', () => {
    const h1 = all().find((el) => el.type === 'h1');
    expect(text(h1?.props.children).trim()).toBe('Welcome to Ripple');
  });

  // Acceptance, 15.5b-1 plan Step 1: request.md:105 "stops asking for New cards per day"; plan
  // Step 1 "step 1 loses the Stepper row"
  it('has no Stepper and no "New cards per day": its only button is Next', () => {
    const els = all();
    expect(els.find((el) => el.props.role === 'group')).toBeUndefined();
    expect(els.find((el) => el.type === 'output')).toBeUndefined();
    expect(page()).not.toMatch(/New cards per day/);
    expect(labels()).toEqual(['Next']);
  });

  // Acceptance, 15.5b-1 plan Step 1: request.md:105-106 "drops its forecast line"
  it('has no forecast line', () => {
    const shown = page();
    expect(shown).not.toMatch(/rough guide/i);
    expect(shown).not.toMatch(/reviews a day/i);
    expect(shown).not.toMatch(/No new words/);
  });

  // Acceptance, 15.5b-1 plan Step 1: request.md:49-50 (5–10 → 15 min) and design :43 (default
  // 15); the sentence is the plan's. After the heading, so VoiceOver reads it (plan Step 2)
  it('says new words fit a daily goal of about 15 minutes, changed in Settings, after the heading', () => {
    const els = all();
    const at = els.findIndex(
      (el) => el.type === 'p' && GOAL_LINE.test(text(el).replace(/\s+/g, ' ')),
    );
    expect(at, 'a <p> with the goal line').toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(els.findIndex((el) => el.type === 'h1'));
  });

  // plan step 3: "No Skip: the goal is chosen up front" (15.5b-1: step 1 asks nothing until 15.6
  // brings the goal choice back; Gate 1 (15.5b-1) item 2 keeps no Skip); its primary is Next
  it('offers Next and no Skip; Next calls onNext', () => {
    const onNext = vi.fn();
    expect(labels()).toContain('Next');
    expect(labels()).not.toContain('Skip');
    button({ onNext }, 'Next')?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('the walkthrough, steps 2-4 (plan step 3)', () => {
  // request.md:60 "a short walkthrough of rounds, stages and "done for today""; the stage names
  // are the README's (## Today: "multiple choice, then typing, then new words")
  // M14 14.3a-2: a round for each level, no longer "up to three rounds"
  it('step 2 is about rounds, one for each level', () => {
    expect(page({ step: 'rounds' })).toMatch(/a round for each level/i);
  });

  it('step 3 is about the stages: multiple choice, then typing', () => {
    const shown = page({ step: 'stages' });
    expect(shown).toMatch(/multiple choice/i);
    expect(shown).toMatch(/typing/i);
  });

  // request.md:71 (Gate 1, answer 4): the last step says "done for today"
  it('step 4 says "done for today"', () => {
    expect(page({ step: 'done' })).toMatch(/done for today/i);
  });

  // request.md:60 "skippable"; plan step 3: rounds and stages have a ghost Skip
  it.each(['rounds', 'stages'] as Step[])(
    '%s has a ghost Skip that calls onSkip, and Next',
    (step) => {
      const onSkip = vi.fn();
      const onNext = vi.fn();
      const skip = button({ step, onSkip, onNext }, 'Skip');
      expect(String((skip?.props as { class?: string } | undefined)?.class)).toMatch(
        /\bbtn--ghost\b/,
      );
      skip?.props.onClick?.();
      expect(onSkip).toHaveBeenCalledTimes(1);
      expect(onNext).not.toHaveBeenCalled();
      button({ step, onSkip, onNext }, 'Next')?.props.onClick?.();
      expect(onNext).toHaveBeenCalledTimes(1);
    },
  );

  // plan step 3: the last step's primary is "Pick your words" (no Skip, no Next); request.md:70
  // (Gate 1, answer 3): it calls onNext
  it('done offers "Pick your words" only, which calls onNext and not onSkip', () => {
    const onSkip = vi.fn();
    const onNext = vi.fn();
    const shown = labels({ step: 'done' });
    expect(shown).toContain('Pick your words');
    expect(shown).not.toContain('Skip');
    expect(shown).not.toContain('Next');
    button({ step: 'done', onSkip, onNext }, 'Pick your words')?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();
  });
});

describe('WelcomeScreen (plan step 3; 15.5b-1 plan Step 1)', () => {
  // Acceptance, 15.5b-1 plan Step 1: request.md:105 "stops asking for New cards per day"; plan
  // Step 1 "WelcomeScreen opens on step 1 without reading New cards per day and saves nothing on
  // step 1" (only `welcomed` is saved, by Today)
  it('opens on step 1 with the goal line, without reading or saving Settings', () => {
    const stored = JSON.stringify({ newPerDay: 15, accentsMustMatch: false, sound: false });
    const getItem = vi.fn((key: string) => (key === 'ripple.settings' ? stored : null));
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem, setItem });
    const html = renderToString(<WelcomeScreen onDone={noop} />);
    const shown = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(shown).toContain('Welcome to Ripple');
    expect(shown).toContain('1 of 4');
    expect(shown).toMatch(GOAL_LINE);
    expect(html).not.toMatch(/<output/);
    expect(getItem).not.toHaveBeenCalledWith('ripple.settings');
    expect(setItem).not.toHaveBeenCalled();
  });
});
