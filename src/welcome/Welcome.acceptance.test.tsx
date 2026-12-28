import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalMinutes } from '../schedule/goal';
import { buttons, classes, elements, inside, text, type ElementNode } from '../today/testVnodes';
import { WelcomeScreen, WelcomeView } from './Welcome';

// Acceptance, plan step 3 ("Welcome screens"). request.md:60 "A short walkthrough of rounds,
// stages and "done for today": a few screens, skippable". Step names, "N of 4" and the buttons
// are plan step 3's.
// Acceptance, 15.5b-1 plan Step 1 (request.md below is 15.5b-1's): request.md:105-106 (Gate 1
// (15.5b), item 1) "the first run stops asking for New cards per day and drops its forecast
// line"; the goal it fills is request.md:49-50 (answer 3: 5–10 → 15 min; the default 10 sits
// there) and the design's "Daily goal ... (default 15)" (ripple-m13-16-design.md:43). The goal
// line's wording is the plan's.
// Acceptance, 15.6 (feat/goal-first-run plan v1; request.md below is 15.6's). Milestone plan
// ripple-m13-16-plan.md:142-144 "Welcome offers 10/15/20 with 'About 4 new words a day · 900 words
// in 6 months' … and 'How it works'; walkthrough text for rounds by level and the new games".
// Design :42-45 (Daily goal 10/15/20, default 15; 4/6/9 a day, 900/1,350/1,700 in 6 months).
// request.md:49-51 (plan gate answer 3): an old New cards per day of 0–4 is 10 min. The goal
// page's words are the approved mock-up's ("Ripple home screen mock-up", project/Goal.dc.html);
// step ids, props (`minutes`, `onGoal`), "These are estimates." and the walkthrough wording are
// plan Steps 1-2's. WelcomeScreen is read through its seams: localStorage, and a stand-in for
// preact/hooks that keeps state between renders (from 15.5b's acceptance, handoff-15.5b).
// Plan v2 (plan review r1): the stages text (F2), the done text (F1) and How it works as an <h2>.
const hooks = vi.hoisted(() => ({
  slots: [] as { v: unknown }[],
  i: 0,
  owned: false,
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    // Effects don't run: WelcomeScreen's only one moves focus on a step change.
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});
type Props = Parameters<typeof WelcomeView>[0];
type Step = Props['step'];
// Acceptance, 15.6 plan Step 1: "steps become hello · goal · rounds · stages · done ("N of 5")"
// (was goal · rounds · stages · done)
const STEPS: Step[] = ['hello', 'goal', 'rounds', 'stages', 'done'];
const noop = () => {};
// Acceptance, 15.6 plan Step 1: WelcomeView takes `minutes: GoalMinutes` and `onGoal(minutes)`,
// and step 1 is `hello` (15.5b-1 had dropped newPerDay and onGoal; step 1 was `goal`)
const props = (over: Partial<Props> = {}): Props => ({
  ...{
    step: 'hello' as Step,
    minutes: 15 as GoalMinutes,
    onGoal: noop,
    onNext: noop,
    onSkip: noop,
  },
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

// 15.6: the goal step's words. The plan writes "you'd" and "don't", the mock-up "you’d" and
// "don’t", so either apostrophe reads the same.
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const words = (s: string) => flat(s).replace(/’/g, "'");
// The mock-up's goal page; design :44-45; plan Step 1 "each label '10 minutes' over its estimate"
// IL2 (intensity ladder): the six levels, lightest first (was 10, 15 and 20 minutes)
const LEVELS = [5, 10, 15, 20, 30, 45] as const;
const OPTIONS = [
  ['5 minutes', 'About 2 new words a day · 400 words in 6 months'],
  ['10 minutes', 'About 4 new words a day · 900 words in 6 months'],
  ['15 minutes', 'About 6 new words a day · 1,350 words in 6 months'],
  ['20 minutes', 'About 9 new words a day · 1,700 words in 6 months'],
  ['30 minutes', 'About 12 new words a day · 2,300 words in 6 months'],
  ['45 minutes', 'About 19 new words a day · 3,600 words in 6 months'],
] as const;
// The mock-up's How it works card; plan Step 1 "heading + the mock-up's two sentences"
const HOW_IT_WORKS = [
  'Reviews always come first. New words fill the time left, 5 at a time, up to 10 a day.',
  "Words you already know in Test it first don't take a place. A word you keep missing comes back sooner, so it takes time before new words do.",
];
const SUBTITLE = "How long you'd like to practise each day.";
// 15.8 plan v2 Step 6: the mock-up Goal's sentence, added once own pace lands (15.6 handoff)
const OWN_PACE = 'The app learns your own pace as you go.';
// plan Step 2: the rounds and stages steps' texts, verbatim
const ROUNDS_TEXT = words(
  `Each day Ripple puts the words due today, and a few new ones, into a round for each level: New
  words, Recognise, Build, Recall and Master. Start them in any order; Stop keeps your place.`,
);
// Acceptance, 15.6 plan v2 Step 2 (r1 F2): each level's games by their shown names (JourneyScreen's
// LEVEL_NOTES), and Test it first named (was v1's "Each new word is tested first … types it from
// memory. A miss brings a word back sooner.")
const STAGES_TEXT = words(
  `Each new word starts with Test it first: type its meaning, or say it's new and meet it in
  matching pairs. Then Recognise plays Multiple choice, Pick the word or Swipe true or false; Build,
  Spell the word; Recall, Typing with a hint, Fill the gap or Sentence builder; Master, Typing.`,
);
// Acceptance, 15.6 plan v2 Step 2 (r1 F1: Today has had no ring since #79): the done step's text
// LT2b (U6): "Keep going adds more new words if you want them" went with Keep going.
const DONE_TEXT = words(
  `When every round is finished, Today says Day complete! and you're done for today. Each answer
  sets when a word comes back.`,
);
const radiosIn = (els: ElementNode[]) =>
  els.filter((el) => el.type === 'input' && el.props.type === 'radio');
/** The label naming `input`: the one wrapping it, or the one whose for/htmlFor is its id. */
const labelFor = (els: ElementNode[], input: ElementNode) =>
  els.find(
    (el) =>
      el.type === 'label' &&
      (inside(el, input) ||
        (input.props.id !== undefined && (el.props.for ?? el.props.htmlFor) === input.props.id)),
  );
const isChosen = (label: ElementNode | undefined) =>
  label !== undefined && classes(label).some((name) => name.endsWith('--chosen'));
/** Picks `input` as a tap does: its change handler, with an event whose target is the input. */
const choose = (input: ElementNode | undefined) => {
  const handler = (input?.props.onChange ?? input?.props.onInput ?? input?.props.onClick) as
    ((event: unknown) => void) | undefined;
  if (!handler) throw new Error('no radio with a change handler');
  const target = { value: String(input?.props.value ?? ''), checked: true };
  handler({ currentTarget: target, target });
};
/** The index of the last (deepest) element in `els` that `match` accepts; -1 if none. */
const lastAt = (els: ElementNode[], match: (el: ElementNode) => boolean) =>
  els.reduce((found, el, i) => (match(el) ? i : found), -1);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('every welcome step (plan step 3)', () => {
  // Acceptance, 15.6 plan Step 1: "N of 5" over hello · goal · rounds · stages · done (was "N of
  // 4" over four steps)
  it.each(STEPS.map((step, i) => [step, i + 1] as const))(
    '%s has one focusable h1.screen-title and says "%i of 5"',
    (step, n) => {
      const h1 = all({ step }).filter((el) => el.type === 'h1');
      expect(h1).toHaveLength(1);
      expect(classes(h1[0])).toContain('screen-title');
      expect(h1[0].props['data-focus']).toBe('screen');
      expect(text(h1[0].props.children).trim()).not.toBe('');
      expect(page({ step })).toContain(`${n} of 5`);
    },
  );

  // Acceptance, 15.6 plan Step 3 'No "forecast", no "rough guide", no "New cards per day"' (the
  // welcome's own words, as the README's); 15.5b-1's request.md:105-106
  it.each(STEPS)('%s says nothing of a forecast, a rough guide or New cards per day', (step) => {
    const shown = page({ step });
    expect(shown).not.toMatch(/forecast/i);
    expect(shown).not.toMatch(/rough guide/i);
    expect(shown).not.toMatch(/New cards per day/i);
  });
});

describe('step 1, the welcome (plan step 3; 15.5b-1 plan Step 1; 15.6 plan Step 1 `hello`)', () => {
  it('is headed "Welcome to Ripple"', () => {
    const h1 = all().find((el) => el.type === 'h1');
    expect(text(h1?.props.children).trim()).toBe('Welcome to Ripple');
  });

  // Acceptance, 15.6 plan Step 1: "`hello` keeps today's step 1 (title "Welcome to Ripple", Pip
  // happy, the intro)"; plan Step 3 the VoiceOver order: heading, "1 of 5", Pip ("Pip the brain,
  // happy"), the intro
  it('shows Pip, happy, then the intro, after the heading and "1 of 5"', () => {
    const els = all();
    const heading = els.findIndex((el) => el.type === 'h1');
    const place = lastAt(els, (el) => flat(text(el)) === '1 of 5');
    const pip = els.findIndex((el) => el.props['aria-label'] === 'Pip the brain, happy');
    const intro = lastAt(
      els,
      (el) =>
        flat(text(el)) ===
        'A few minutes a day, a round at a time. It works offline, and your words stay on this phone.',
    );
    expect(pip, 'Pip, labelled "Pip the brain, happy"').toBeGreaterThan(-1);
    expect(intro, 'the intro').toBeGreaterThan(-1);
    expect(place).toBeGreaterThan(heading);
    expect(pip).toBeGreaterThan(place);
    expect(intro).toBeGreaterThan(pip);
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

  // Acceptance, 15.6 plan Step 1: hello keeps step 1 "minus 15.5b-1's goal line (so its
  // hard-coded "about 15 minutes" … go: 15.5b-1 F4)"; the goal is asked on the next step (was:
  // says new words fit a daily goal of about 15 minutes, changed in Settings, after the heading)
  it('has no goal line and no goal choice: the goal waits for step 2', () => {
    const els = all();
    const shown = page();
    expect(shown).not.toMatch(GOAL_LINE);
    expect(shown).not.toMatch(/daily goal/i);
    expect(shown).not.toMatch(/\b15 minutes\b/);
    expect(els.find((el) => el.type === 'fieldset')).toBeUndefined();
    expect(radiosIn(els)).toEqual([]);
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

// Acceptance, 15.6 plan Step 1 ("`goal` (new)"): the whole describe is new.
describe('step 2, the daily goal (15.6 plan Step 1)', () => {
  const goalStep = (over: Partial<Props> = {}) => all({ step: 'goal', ...over });

  // plan Step 1: title "Your daily goal", "How long you'd like to practise each day."; the
  // mock-up's subtitle
  it('is headed "Your daily goal", with "How long you\'d like to practise each day."', () => {
    const els = goalStep();
    const h1 = els.find((el) => el.type === 'h1');
    expect(text(h1?.props.children).trim()).toBe('Your daily goal');
    expect(els.some((el) => words(text(el)) === SUBTITLE)).toBe(true);
  });

  // plan Step 1: "a `<fieldset>` with a visually hidden legend "Daily goal" and three native radio
  // inputs (`name="daily-goal"`)"; IL2: six radios, one per level (was three)
  it('holds six radios named daily-goal in a fieldset whose hidden legend is "Daily goal"', () => {
    const fieldset = goalStep().find((el) => el.type === 'fieldset');
    expect(fieldset, 'a <fieldset>').toBeDefined();
    const inner = elements(fieldset!.props.children);
    const legend = inner.find((el) => el.type === 'legend');
    expect(flat(text(legend?.props.children))).toBe('Daily goal');
    expect(classes(legend!)).toContain('visually-hidden');
    const radios = radiosIn(inner);
    expect(radios).toHaveLength(6);
    expect(radios.map((radio) => radio.props.name)).toEqual(Array(6).fill('daily-goal'));
  });

  // The mock-up's three options; design :43-45; plan Step 1 "one per GOAL_MINUTES, each label
  // '10 minutes' over its estimate"; milestone plan :143. IL2: the six levels (was three)
  it('labels the radios 5 to 45 minutes, in that order, each over its estimate', () => {
    const els = goalStep();
    const named = radiosIn(els).map((radio) => flat(text(labelFor(els, radio))));
    expect(named).toHaveLength(6);
    OPTIONS.forEach(([goal, estimate], i) => {
      expect(named[i]).toContain(goal);
      expect(named[i]).toContain(estimate);
      expect(named[i].indexOf(goal)).toBeLessThan(named[i].indexOf(estimate));
    });
  });

  // plan Step 1: WelcomeView takes `minutes`; the mock-up checks the stored goal
  it.each([10, 15, 20] as GoalMinutes[])(
    'with minutes %i, only that radio is checked',
    (minutes) => {
      const checked = radiosIn(goalStep({ minutes })).map((radio) => radio.props.checked === true);
      expect(checked).toEqual(LEVELS.map((goal) => goal === minutes));
    },
  );

  // plan Step 1: "The chosen option's label gets a `--chosen` class (set from `minutes`)"; the
  // mock-up outlines the chosen one
  it.each([10, 20] as GoalMinutes[])(
    "with minutes %i, only that option's label is chosen",
    (minutes) => {
      const els = goalStep({ minutes });
      const chosen = radiosIn(els).map((radio) => isChosen(labelFor(els, radio)));
      expect(chosen).toEqual(LEVELS.map((goal) => goal === minutes));
    },
  );

  // plan Step 1: `onGoal(minutes)`; IL2: 20 and 10 are the fourth and second of six (were third and first)
  it("choosing 20, then 10, calls onGoal with each one's minutes", () => {
    const onGoal = vi.fn();
    const radios = radiosIn(goalStep({ onGoal }));
    choose(radios[3]);
    choose(radios[1]);
    expect(onGoal.mock.calls).toEqual([[20], [10]]);
  });

  // The mock-up's How it works card; milestone plan :143 "'How it works'"; design :46-48
  it('explains How it works under a heading, in the two sentences of the mock-up', () => {
    const els = goalStep();
    const heading = els.find(
      (el) => /^h[2-6]$/.test(String(el.type)) && flat(text(el)) === 'How it works',
    );
    expect(heading, 'a How it works heading (h2-h6)').toBeDefined();
    const shown = words(page({ step: 'goal' }));
    for (const sentence of HOW_IT_WORKS) expect(shown).toContain(sentence);
  });

  // Acceptance, 15.6 plan v2 Step 1: "the How it works card (an `<h2>` + the mock-up's two
  // sentences)" (v1 said "heading"; the case above accepts h2-h6)
  it('heads How it works with an h2, under the page h1', () => {
    const headings = goalStep().filter(
      (el) => /^h[1-6]$/.test(String(el.type)) && flat(text(el)) === 'How it works',
    );
    expect(headings.map((el) => el.type)).toEqual(['h2']);
  });

  // plan Step 1 'then "These are estimates."'; milestone A12 (plan :223) "shown as estimates";
  // plan "Not in this part": the mock-up's "The app learns your own pace as you go." waits for 15.8
  // 15.8 changed (feat/own-pace plan v2 Step 6, plan.md:101-102: 'Welcome goal step: "The app learns
  // your own pace as you go." after "These are estimates." (15.6 handoff; mock-up Goal;
  // Welcome.acceptance:331 asserts its absence today, so that case flips)'; milestone plan :148-149
  // 15.8 measures the user's own pace): the sentence is there, after the estimates note.
  it('says "These are estimates." then "The app learns your own pace as you go."', () => {
    const shown = words(page({ step: 'goal' }));
    const estimates = shown.indexOf('These are estimates.');
    expect(estimates, 'These are estimates.').toBeGreaterThan(-1);
    expect(shown.indexOf(OWN_PACE)).toBeGreaterThan(estimates);
  });

  // plan Step 1's order (the mock-up's): title, subtitle, the choices, How it works, the
  // estimates note, then Next
  // 15.8 changed (plan v2 Step 6): the own-pace sentence comes after the estimates note and before
  // Next (the same element as the note, or one after it)
  it('reads the title, subtitle, choices, How it works, "These are estimates.", the own pace, then Next', () => {
    const els = goalStep();
    const order = [
      els.findIndex((el) => el.type === 'h1'),
      lastAt(els, (el) => words(text(el)) === SUBTITLE),
      els.findIndex((el) => el.type === 'fieldset'),
      lastAt(els, (el) => flat(text(el)) === 'How it works'),
      lastAt(els, (el) => words(text(el)).includes('These are estimates.')),
      lastAt(els, (el) => words(text(el)).includes(OWN_PACE)),
      els.findIndex((el) => el.type === 'button' && text(el).trim() === 'Next'),
    ];
    expect(
      order.every((at) => at > -1),
      `all seven found: ${order.join(', ')}`,
    ).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  // plan Step 1 "Next only (no Skip: the choice is pre-set, so Next without a change keeps it)"
  it('offers only Next, no Skip; Next calls onNext', () => {
    const onNext = vi.fn();
    expect(labels({ step: 'goal' })).toEqual(['Next']);
    button({ step: 'goal', onNext }, 'Next')?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

// Acceptance, 15.6: steps 3-5 now (the goal step comes before them); test names say the step id
// in place of its number.
describe('the walkthrough, steps 3-5 (plan step 3)', () => {
  // request.md:60 "a short walkthrough of rounds, stages and "done for today""; the stage names
  // are the README's (## Today: "multiple choice, then typing, then new words")
  // M14 14.3a-2: a round for each level, no longer "up to three rounds"
  it('rounds is about rounds, one for each level', () => {
    expect(page({ step: 'rounds' })).toMatch(/a round for each level/i);
  });

  // Acceptance, 15.6 plan Step 2 (milestone plan :144 "walkthrough text for rounds by level"):
  // the rounds text, which names the levels in order
  it('rounds names the levels in order: New words, Recognise, Build, Recall and Master', () => {
    const els = all({ step: 'rounds' });
    expect(els.some((el) => el.type === 'p' && words(text(el)) === ROUNDS_TEXT)).toBe(true);
  });

  // Acceptance, 15.6 plan Step 2 (milestone plan :144 "… and the new games"): "`stages` → title
  // "Words climb the levels"" with each level's game (was: about the stages, multiple choice then
  // typing; the new text has neither)
  // Acceptance, 15.6 plan v2 Step 2 (r1 F2): STAGES_TEXT is v2's, every level's games by their shown
  // names and Test it first named (v1's text said "is tested first" and "picks its meaning")
  it('stages is titled "Words climb the levels" and names each level\'s games', () => {
    const els = all({ step: 'stages' });
    const h1 = els.find((el) => el.type === 'h1');
    expect(text(h1?.props.children).trim()).toBe('Words climb the levels');
    expect(els.some((el) => el.type === 'p' && words(text(el)) === STAGES_TEXT)).toBe(true);
  });

  // request.md:71 (Gate 1, answer 4): the last step says "done for today"
  it('done says "done for today"', () => {
    expect(page({ step: 'done' })).toMatch(/done for today/i);
  });

  // Acceptance, 15.6 plan v2 Step 2 (r1 F1: "Today has had no ring since #79"): done's `<p>` is
  // v2's text, naming Day complete!, and no ring fills
  it('done says Today shows Day complete!, and no ring fills', () => {
    const els = all({ step: 'done' });
    expect(els.some((el) => el.type === 'p' && words(text(el)) === DONE_TEXT)).toBe(true);
    expect(page({ step: 'done' })).not.toMatch(/\bring\b/i);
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

describe('WelcomeScreen (plan step 3; 15.5b-1 plan Step 1; 15.6 plan Step 1)', () => {
  // Acceptance, 15.5b-1 plan Step 1: request.md:105 "stops asking for New cards per day"; plan
  // Step 1 "WelcomeScreen opens on step 1 without reading New cards per day and saves nothing on
  // step 1" (only `welcomed` is saved, by Today)
  // Acceptance, 15.6 plan Step 1: "WelcomeScreen holds `minutes` from readSettings()", so it may
  // read Settings now, and step 1 has no goal line; it still saves nothing until a choice ("on
  // each choice saves") (was: with the goal line, "1 of 4", without reading Settings)
  it('opens on step 1, "1 of 5", with no goal line, and saves nothing', () => {
    const stored = JSON.stringify({ newPerDay: 15, accentsMustMatch: false, sound: false });
    const getItem = vi.fn((key: string) => (key === 'ripple.settings' ? stored : null));
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem, setItem });
    const html = renderToString(<WelcomeScreen onDone={noop} />);
    const shown = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(shown).toContain('Welcome to Ripple');
    expect(shown).toContain('1 of 5');
    expect(shown).not.toMatch(GOAL_LINE);
    expect(html).not.toMatch(/<output/);
    expect(html).not.toMatch(/type="radio"/);
    expect(setItem).not.toHaveBeenCalled();
  });
});

// Acceptance, 15.6 plan Step 1: "`WelcomeScreen` holds `minutes` from
// `readSettings().dailyGoal.minutes` and on each choice saves `saveSettings({ ...readSettings(),
// dailyGoal: { minutes } })`, then sets it". The whole describe is new.
describe('WelcomeScreen: the goal step (15.6 plan Step 1)', () => {
  const KEY = 'ripple.settings';
  let map: Map<string, string>;
  const startWith = (stored?: Record<string, unknown>) => {
    map = new Map(stored ? [[KEY, JSON.stringify(stored)]] : []);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    });
  };
  const saved = () => JSON.parse(map.get(KEY) ?? 'null') as Record<string, unknown> | null;
  const screen = (): ComponentChildren => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (WelcomeScreen as (p: { onDone: () => void }) => VNode)({ onDone: noop });
    } finally {
      hooks.owned = false;
    }
  };
  const tapNext = () => {
    const next = buttons(screen()).find((b) => text(b).trim() === 'Next');
    if (!next?.props.onClick) throw new Error('no Next button');
    next.props.onClick();
  };
  const shownOnScreen = () => flat(text(screen()));
  const checkedOnScreen = () =>
    radiosIn(elements(screen())).map((radio) => radio.props.checked === true);
  beforeEach(() => {
    hooks.slots = [];
  });

  // plan Step 1: hello · goal ("N of 5"); Next moves on a step
  it('Next on step 1 opens the goal step, "2 of 5"', () => {
    startWith();
    tapNext();
    const shown = shownOnScreen();
    expect(shown).toContain('Your daily goal');
    expect(shown).toContain('2 of 5');
    expect(radiosIn(elements(screen()))).toHaveLength(6); // IL2: six levels (was three)
  });

  // Design :43 "(default 15)"; plan Step 1 readSettings().dailyGoal; request.md:49 (plan gate
  // answer 3) "0–4 → 10 min". IL2: checked among the six levels (was three)
  it.each([
    ['a fresh install', undefined, 15],
    ['a stored 20-minute goal', { dailyGoal: { minutes: 20 } }, 20],
    ['an old New cards per day of 3', { newPerDay: 3 }, 10],
  ] as const)('over %s, the goal step checks the goal it gives', (_, stored, minutes) => {
    startWith(stored);
    tapNext();
    expect(checkedOnScreen()).toEqual(LEVELS.map((goal) => goal === minutes));
  });

  // plan Step 1 "on each choice saves `saveSettings({ ...readSettings(), dailyGoal: { minutes }
  // })`, then sets it"; the mock-up checks the chosen one
  it('saves each choice as dailyGoal in ripple.settings, keeps the other settings, and checks it', () => {
    const others = {
      accentsMustMatch: true,
      sound: true,
      autoAdvance: false,
      welcomed: false,
      pausedDecks: ['Russian'],
      reverseDecks: ['Russian'],
    };
    startWith({ dailyGoal: { minutes: 15 }, ...others });
    tapNext();
    // IL2: 20 and 10 are the fourth and second of six levels (were third and first of three)
    choose(radiosIn(elements(screen()))[3]);
    expect(saved()).toMatchObject({ dailyGoal: { minutes: 20 }, ...others });
    expect(checkedOnScreen()).toEqual(LEVELS.map((goal) => goal === 20));
    choose(radiosIn(elements(screen()))[1]);
    expect(saved()).toMatchObject({ dailyGoal: { minutes: 10 }, ...others });
    expect(checkedOnScreen()).toEqual(LEVELS.map((goal) => goal === 10));
  });

  // plan Step 1 "Next without a change keeps it"
  it('Next on the goal step keeps the stored goal and opens step 3, "3 of 5"', () => {
    startWith({ dailyGoal: { minutes: 20 } });
    tapNext();
    tapNext();
    expect(shownOnScreen()).toContain('3 of 5');
    expect(saved()?.dailyGoal).toEqual({ minutes: 20 });
  });
});
