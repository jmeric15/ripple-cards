import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { ImportView } from '../import/ImportScreen';
import type { Goal } from '../schedule/goal';
import { StatsView } from '../stats/StatsScreen';
import { parse, values } from '../design/testReading';
import { buttons, byClass, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { SettingsView } from './SettingsScreen';
import type { Settings } from './settings';

// Acceptance, plan step 3. request.md:132 "Settings as a grouped list with a Stepper for new cards
// per day and a Switch for accents"; request.md:133 (not a dropdown and a bare checkbox);
// request.md:135 screen titles "clearly distinct from the brand bar". Ids, classes: plan step 3.
// 15.5b plan Step 3 (plan.md:74-77): the New cards per day row becomes **Daily goal**, a Stepper over
// 10, 15 and 20 minutes (request.md:49-51; design :43 "(default 15)") with unit "min" and the hint
// below (plan.md:75-76; request.md is silent on the wording). Its ids aren't in the plan, so the row
// is read through the group's aria-labelledby and aria-describedby.
// 15.6 plan v2 Step 4 (r1 F3): under the Daily goal hint, `<p id="daily-goal-estimate"
// class="settings-row__hint">` shows the chosen goal's estimate (the welcome shows only on an empty
// app); the Stepper's describedBy becomes "daily-goal-hint daily-goal-estimate", and the line
// follows − and +. The estimate lines are the design's (:44-45) as the approved mock-up's goal page
// words them (plan.md header, project/Goal.dc.html), the same lines as the welcome's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const HINT_GOAL =
  'Reviews come first; new words fill the time left. A longer goal adds new words to today straight away.';
const HINT_ACCENTS = 'Off: cafe counts as café.';
// Acceptance, 15.6 plan v2 Step 4: design :44-45; the mock-up's goal page lines
const ESTIMATES = {
  10: 'About 4 new words a day · 900 words in 6 months',
  15: 'About 6 new words a day · 1,350 words in 6 months',
  20: 'About 9 new words a day · 1,700 words in 6 months',
} as const;
// IL2 (intensity ladder): the stepper shows the level's name over its minutes
const NAMES = { 10: 'Light', 15: 'Regular', 20: 'Keen' } as const;

const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const render = (minutes: Goal['minutes'] = 15, accentsMustMatch = false) => {
  const [onChange, onBack] = [vi.fn(), vi.fn()];
  const tree = SettingsView({
    settings: {
      dailyGoal: { minutes },
      accentsMustMatch,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [],
      reverseDecks: [], // M11 9.1a
      appBadge: false, // M17 17.1
    },
    onChange,
    onBack,
  });
  return { tree, all: elements(tree), onChange, onBack };
};
const byId = (all: ElementNode[], id: unknown) => all.find((el) => attr(el, 'id') === id);
const titleOf = (markup: string) => /<h2\b[^>]*>/.exec(markup)?.[0] ?? '';
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
// Acceptance, 15.6 plan v2 Step 4: aria-describedby takes a list of ids
const describedBy = (el: ElementNode) => String(attr(el, 'aria-describedby') ?? '').split(/\s+/);

describe('Settings as a grouped list', () => {
  // plan step 3: ul.settings-list with two li.settings-row; no select or checkbox (request.md:133)
  it('is one list of rows, with no dropdown or checkbox', () => {
    const { tree, all } = render();
    const [list] = byClass(tree, 'settings-list');
    expect(list?.type).toBe('ul');
    const rows = byClass(tree, 'settings-row');
    expect(rows.map((r) => r.type)).toEqual(['li', 'li', 'li', 'li']); // M4: Cards per round went; 6.9: Move on
    expect(all.some((el) => el.type === 'select' || el.type === 'input')).toBe(false);
    // 15.5b plan Step 3: the first row is Daily goal with its hint (was New cards per day)
    expect(text(rows[0])).toContain('Daily goal');
    expect(flat(text(rows[0]))).toContain(HINT_GOAL);
    expect(text(rows[1])).toContain('Accents must match');
    expect(text(rows[1])).toContain(HINT_ACCENTS);
  });

  // plan step 3 + decisions round 1: the Stepper is named, shows the stored value, and its hint is
  // reached through aria-describedby
  // 15.5b plan Step 3: named "Daily goal", showing "N min" for each goal (was New cards per day 0, 7,
  // 50 shown as the bare number, and its label's id new-per-day-label)
  it.each([10, 15, 20] as const)(
    'the stepper shows a %i-minute goal with its name and hint',
    (minutes) => {
      const { all } = render(minutes);
      const group = all.find((el) => attr(el, 'role') === 'group')!;
      const name = attr(group, 'aria-label') ?? text(byId(all, attr(group, 'aria-labelledby')));
      expect(name).toBe('Daily goal');
      // Acceptance, 15.6 plan v2 Step 4: the hint is one of the group's aria-describedby ids, as
      // describedBy becomes "daily-goal-hint daily-goal-estimate" (was: the one id)
      const descriptions = describedBy(group).map((id) => flat(text(byId(all, id))));
      expect(descriptions.some((d) => d.includes(HINT_GOAL))).toBe(true);
      // IL2: "Regular 15 min" (was "15 min")
      expect(flat(text(all.find((el) => el.type === 'output')))).toBe(
        `${NAMES[minutes]} ${minutes} min`,
      );
    },
  );

  // plan step 3: the Switch is labelled by span#accents-label, checked = accentsMustMatch,
  // described by its hint
  it.each([true, false])('the switch reflects accentsMustMatch %s', (accents) => {
    const { all } = render(15, accents);
    const sw = all.find((el) => attr(el, 'role') === 'switch')!;
    expect(String(attr(sw, 'aria-checked'))).toBe(String(accents));
    expect(attr(sw, 'aria-labelledby')).toBe('accents-label');
    expect(text(byId(all, 'accents-label'))).toBe('Accents must match');
    expect(text(byId(all, attr(sw, 'aria-describedby')))).toContain(HINT_ACCENTS);
  });

  // request.md:39–40 an adjustable new-per-day setting, saved on change as whole Settings (the
  // existing onChange contract); plan step 3 Back is btn--ghost btn--block
  // 15.5b plan Step 3: from 15 minutes, + gives 20 and − gives 10 (was New cards per day 10 → 11, 9)
  it('reports each change as whole settings, and Back goes back', () => {
    const { tree, onChange, onBack } = render(15, false);
    const tap = (pick: (b: ElementNode) => boolean) => buttons(tree).find(pick)?.props.onClick?.();
    tap((b) => attr(b, 'aria-label') === 'Increase');
    tap((b) => attr(b, 'aria-label') === 'Decrease');
    tap((b) => attr(b, 'aria-labelledby') === 'accents-label');
    expect(onChange.mock.calls).toEqual([
      [
        {
          dailyGoal: { minutes: 20 },
          accentsMustMatch: false,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [], // M10 8.2b-1
          reverseDecks: [], // M11 9.1a
          appBadge: false, // M17 17.1
        },
      ],
      [
        {
          dailyGoal: { minutes: 10 },
          accentsMustMatch: false,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [],
          reverseDecks: [], // M11 9.1a
          appBadge: false, // M17 17.1
        },
      ],
      [
        {
          dailyGoal: { minutes: 15 },
          accentsMustMatch: true,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [],
          reverseDecks: [], // M11 9.1a
          appBadge: false, // M17 17.1
        },
      ],
    ]);
    const back = buttons(tree).find((b) => text(b).trim() === 'Back')!;
    expect(classes(back)).toEqual(expect.arrayContaining(['btn', 'btn--ghost', 'btn--block']));
    back.props.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  // Acceptance, 15.5b plan Step 3: plan.md:72 "− and + … dim at the first and last"; plan.md:81
  // "ends 10 and 20": the end button is aria-disabled and a tap there reports nothing
  // IL2: the ends are Ultralight, 5 minutes, and Hardcore, 45 (were 10 and 20)
  it.each([
    [5, 'Decrease'],
    [45, 'Increase'],
  ] as const)('at a %i-minute goal, %s is dimmed and reports nothing', (minutes, label) => {
    const { tree, onChange } = render(minutes);
    const end = buttons(tree).find((b) => attr(b, 'aria-label') === label)!;
    expect(String(attr(end, 'aria-disabled'))).toBe('true');
    end.props.onClick?.();
    expect(onChange).not.toHaveBeenCalled();
  });
});

// Acceptance, 15.6 plan v2 Step 4 (r1 F3): the whole describe is new.
describe("Settings shows the chosen goal's estimate (15.6 plan v2 Step 4)", () => {
  const goalGroup = (all: ElementNode[]) => all.find((el) => attr(el, 'role') === 'group')!;

  // plan v2 Step 4 "under the Daily goal hint, `<p id="daily-goal-estimate"
  // class="settings-row__hint">{GOAL_ESTIMATES[settings.dailyGoal.minutes]}</p>`"; design :44-45
  it.each([10, 15, 20] as const)(
    "at a %i-minute goal, the Daily goal row shows that goal's estimate under its hint, and no other",
    (minutes) => {
      const { tree, all } = render(minutes);
      const estimate = byId(all, 'daily-goal-estimate');
      expect(estimate, 'an element with id daily-goal-estimate').toBeDefined();
      expect(estimate!.type).toBe('p');
      expect(classes(estimate!)).toContain('settings-row__hint');
      expect(flat(text(estimate))).toBe(ESTIMATES[minutes]);
      const row = elements(byClass(tree, 'settings-row')[0]);
      const hintAt = row.findIndex((el) => flat(text(el)) === HINT_GOAL);
      expect(hintAt, 'the hint in the Daily goal row').toBeGreaterThan(-1);
      expect(row.indexOf(estimate!)).toBeGreaterThan(hintAt);
      const shown = flat(text(tree));
      for (const [goal, line] of Object.entries(ESTIMATES))
        if (Number(goal) !== minutes) expect(shown).not.toContain(line);
    },
  );

  // plan v2 Step 4 "the Stepper's `describedBy="daily-goal-hint daily-goal-estimate"`
  // (aria-describedby takes a list)": VoiceOver reads the hint, then the estimate
  it.each([10, 15, 20] as const)(
    'at a %i-minute goal, the Daily goal group is described by its hint, then the estimate',
    (minutes) => {
      const { all } = render(minutes);
      const ids = describedBy(goalGroup(all));
      expect(ids).toHaveLength(2);
      expect(ids[1]).toBe('daily-goal-estimate');
      const [hint, estimate] = ids.map((id) => flat(text(byId(all, id))));
      expect(hint).toContain(HINT_GOAL);
      expect(estimate).toBe(ESTIMATES[minutes]);
    },
  );

  // plan v2 Step 4 "It follows − and +": a tap reports the new settings (onChange), and Settings
  // shown with them names the new goal's estimate
  it.each([
    [15, 'Increase', 20],
    [20, 'Decrease', 15],
    [15, 'Decrease', 10],
    [10, 'Increase', 15],
  ] as const)('from %i minutes, %s then shows the %i-minute estimate', (from, label, to) => {
    const { tree, onChange } = render(from);
    buttons(tree)
      .find((b) => attr(b, 'aria-label') === label)
      ?.props.onClick?.();
    expect(onChange).toHaveBeenCalledTimes(1);
    const [next] = onChange.mock.calls[0] as [Settings];
    expect(next.dailyGoal).toEqual({ minutes: to });
    const shownAgain = elements(
      SettingsView({ settings: next, onChange: vi.fn(), onBack: vi.fn() }),
    );
    expect(flat(text(byId(shownAgain, 'daily-goal-estimate')))).toBe(ESTIMATES[to]);
    expect(describedBy(goalGroup(shownAgain))).toContain('daily-goal-estimate');
  });
});

describe('screen titles', () => {
  // plan step 3: the h2 of Settings, Stats and Import carries .screen-title (request.md:135), and
  // keeps its focus target (request.md:82 focus moves)
  it.each([
    [
      'Settings',
      () =>
        renderToString(
          SettingsView({
            settings: {
              dailyGoal: { minutes: 15 }, // 15.5b: was newPerDay: 10
              accentsMustMatch: false,
              sound: false,
              autoAdvance: true,
              welcomed: false,
              pausedDecks: [], // M10 8.2b-1
              reverseDecks: [], // M11 9.1a
              appBadge: false, // M17 17.1
            },
            onChange: () => {},
            onBack: () => {},
          }),
        ),
    ],
    [
      'Stats',
      () =>
        renderToString(
          <StatsView
            state={undefined}
            cards={[]}
            streak={0}
            now={0}
            onBack={() => {}}
            onRetry={() => {}}
          />,
        ),
    ],
    [
      'Import',
      () =>
        renderToString(
          <ImportView
            installed
            state={{ status: 'idle' }}
            onPick={() => {}}
            onPaste={() => {}}
            onAddDeck={() => {}}
            onArchive={() => {}}
            onRetry={() => {}}
            onDone={() => {}}
          />,
        ),
    ],
  ])('%s h2 is a screen title', (_, page) => {
    const h2 = titleOf(page());
    expect(h2).toMatch(/class="[^"]*\bscreen-title\b/);
    expect(h2).toContain('data-focus="screen"');
  });

  // plan step 3: .screen-title is --text-2xl 800, left-aligned, larger than .top-bar__title's
  // --text-xl (request.md:135 "clearly distinct from the brand bar")
  it('is larger than the brand bar title', () => {
    expect(values(APP, '.screen-title', 'font-size').at(-1)).toBe('var(--text-2xl)');
    expect(values(APP, '.screen-title', 'font-weight').at(-1)).toBe('800');
    expect(values(APP, '.screen-title', 'text-align').at(-1)).toBe('left');
    expect(values(APP, '.top-bar__title', 'font-size').at(-1)).toBe('var(--text-xl)');
  });

  // plan step 3: Settings and Backup leave the centred column (full width, stretch)
  it.each(['.settings', '.backup'])('%s stretches its content', (selector) => {
    expect(values(APP, selector, 'align-items').at(-1)).toBe('stretch');
  });
});

// IL2 plan Step 3, Gate 1 Unsettled 3 (mockup/Settings.dc.html:27: bold, no muted colour): a heavy
// level's reviews line keeps the hint's size but is bold and in the text colour, so the warning
// isn't missed. Same specificity as .settings-row__hint, so its rule must come after the hint's.
describe("Settings' reviews line on a heavy level (IL2 plan Step 3)", () => {
  it('is a hint line made bold and in the text colour, beside its icon', () => {
    const line = byId(render(45).all, 'daily-goal-reviews')!;
    expect(classes(line)).toEqual(
      expect.arrayContaining(['settings-row__hint', 'settings-row__reviews']),
    );
    expect(values(APP, '.settings-row__reviews', 'font-weight').at(-1)).toBe('700');
    expect(values(APP, '.settings-row__reviews', 'color').at(-1)).toBe('var(--color-text)');
    expect(values(APP, '.settings-row__reviews', 'display').at(-1)).toBe('flex');
    const order = APP.map((rule) => rule.selectors.join(','));
    expect(order.lastIndexOf('.settings-row__reviews')).toBeGreaterThan(
      order.lastIndexOf('.settings-row__hint'),
    );
  });
});

// IL2 code round 1 C1-F1: above the stepper, the estimate wrapping differently or the reviews line
// appearing at Intense moved the stepper 21–46px under the finger (a second tap on + missed it). So
// the label and hint come before the stepper, and the lines that change with the goal after it.
describe('Daily goal: what changes with the goal sits under the stepper (IL2 plan Step 3)', () => {
  it.each([
    [15, ['daily-goal-estimate']],
    [45, ['daily-goal-estimate', 'daily-goal-reviews']],
  ] as const)('at %i minutes: the hint, then the stepper, then %j', (minutes, below) => {
    const row = elements(byClass(render(minutes).tree, 'settings-row')[0]);
    const at = (pick: (el: ElementNode) => boolean) => row.findIndex(pick);
    const stepper = at((el) => attr(el, 'role') === 'group');
    expect(at((el) => attr(el, 'id') === 'daily-goal-hint')).toBeLessThan(stepper);
    for (const id of below) expect(at((el) => attr(el, 'id') === id)).toBeGreaterThan(stepper);
  });
});
