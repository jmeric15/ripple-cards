import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buttons, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { WelcomeScreen, WelcomeView } from './Welcome';

// Acceptance, plan step 3 ("Welcome screens"). request.md:57 "A daily goal chosen up front: new
// words a day, the same setting as Settings"; request.md:58-59 the forecast line, "described as a
// rough guide"; request.md:60 "A short walkthrough of rounds, stages and "done for today": a few
// screens, skippable". Step names, "N of 4", the buttons and the Stepper wiring are plan step 3's.
type Props = Parameters<typeof WelcomeView>[0];
type Step = Props['step'];
const STEPS: Step[] = ['goal', 'rounds', 'stages', 'done'];
const noop = () => {};
const props = (over: Partial<Props> = {}): Props => ({
  ...{ step: 'goal' as Step, newPerDay: 10, onGoal: noop, onNext: noop, onSkip: noop },
  ...over,
});
const all = (over: Partial<Props> = {}) => elements(WelcomeView(props(over)));
const page = (over: Partial<Props> = {}) => text(WelcomeView(props(over))).replace(/\s+/g, ' ');
const labels = (over: Partial<Props> = {}) =>
  buttons(WelcomeView(props(over))).map((b) => text(b).trim());
const button = (over: Partial<Props>, label: string) =>
  buttons(WelcomeView(props(over))).find((b) => text(b).trim() === label);
const byId = (els: ElementNode[], id: unknown) => els.find((el) => el.props.id === id);
const group = (els: ElementNode[]) => els.find((el) => el.props.role === 'group');
const numbers = (line: string) => [...line.matchAll(/\d+/g)].map(([n]) => Number(n));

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

describe('step 1, the daily goal (plan step 3)', () => {
  it('is headed "Welcome to Ripple"', () => {
    const h1 = all().find((el) => el.type === 'h1');
    expect(text(h1?.props.children).trim()).toBe('Welcome to Ripple');
  });

  // request.md:57 "the same setting as Settings": Settings' label is "New cards per day"
  it('has a Stepper named "New cards per day" showing the goal', () => {
    const els = all({ newPerDay: 15 });
    const stepper = group(els);
    expect(stepper, 'a role="group" Stepper').toBeDefined();
    const label = byId(els, stepper!.props['aria-labelledby']);
    expect(text(label?.props.children).trim()).toBe('New cards per day');
    const value = els.find((el) => el.type === 'output');
    expect(text(value?.props.children).trim()).toBe('15');
  });

  // request.md:57-59: tapping + changes the goal; plan step 3 Stepper 0-50
  it('reports a tap on + or − through onGoal', () => {
    const onGoal = vi.fn();
    const els = all({ newPerDay: 15, onGoal });
    const tap = (label: string) =>
      (els.find((el) => el.props['aria-label'] === label)?.props.onClick as () => void)();
    tap('Increase');
    tap('Decrease');
    expect(onGoal.mock.calls).toEqual([[16], [14]]);
  });

  // plan step 3: "the shared Stepper 0-50"
  it.each([
    [0, 'Decrease'],
    [50, 'Increase'],
  ])('at %i, %s does nothing', (newPerDay, label) => {
    const onGoal = vi.fn();
    const target = all({ newPerDay, onGoal }).find((el) => el.props['aria-label'] === label);
    expect(target?.props['aria-disabled']).toBe(true);
    (target?.props.onClick as () => void)();
    expect(onGoal).not.toHaveBeenCalled();
  });

  // request.md:58-59 the forecast line, a rough guide; 15 → [60, 90] (plan.md Tests) and
  // [100, 130] after three months (M13 13.1 grades Build and above Good: 145 → 115; was [130, 170])
  it("shows the forecast for the goal as the Stepper's description, not a live region", () => {
    const els = all({ newPerDay: 15 });
    const forecast = byId(els, group(els)?.props['aria-describedby']);
    expect(forecast, "an element whose id is the Stepper's aria-describedby").toBeDefined();
    const line = text(forecast!.props.children);
    expect(line).toMatch(/rough guide/i);
    const [month, threeMonths] = numbers(line);
    expect(month).toBeGreaterThanOrEqual(60);
    expect(month).toBeLessThanOrEqual(90);
    expect(threeMonths).toBeGreaterThanOrEqual(100);
    expect(threeMonths).toBeLessThanOrEqual(130);
    expect(forecast!.props['aria-live']).toBeUndefined();
    expect(forecast!.props.role).toBeUndefined();
  });

  // plan step 1: 0 → the no-new-words line, shown on the goal step
  it('at 0 a day, the forecast says no new words', () => {
    expect(page({ newPerDay: 0 })).toMatch(/No new words/);
  });

  // plan step 3: "No Skip: the goal is chosen up front"; its primary is Next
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

describe('WelcomeScreen (plan step 3)', () => {
  // request.md:57 "the same setting as Settings": it opens on the stored New cards per day
  it('opens on step 1 with the stored New cards per day', () => {
    const stored = JSON.stringify({ newPerDay: 15, accentsMustMatch: false, sound: false });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'ripple.settings' ? stored : null),
      setItem: noop,
    });
    const html = renderToString(<WelcomeScreen onDone={noop} />);
    const shown = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(shown).toContain('Welcome to Ripple');
    expect(shown).toContain('1 of 4');
    expect(html).toMatch(/<output[^>]*>\s*15\s*<\/output>/);
  });
});
