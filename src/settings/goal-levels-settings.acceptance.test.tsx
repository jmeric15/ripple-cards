import type { ComponentChildren } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { GoalMinutes } from '../schedule/goal';
import {
  buttons,
  byClass,
  classes,
  elements,
  iconOf,
  text,
  type ElementNode,
} from '../today/testVnodes';
import { SettingsView } from './SettingsScreen';
import { DEFAULT_SETTINGS, type Settings } from './settings';

// Acceptance, intensity ladder IL2 (feat/goal-levels-screens) plan v2 Step 3: Settings steps through
// the six with the level's name (SettingsScreen.tsx, Stepper.tsx, app.css). request.md =
// .git/pr-cycle/feat__goal-levels-screens/request.md; mockup = that folder's mockup/ (OK'd,
// request.md:116; its visible text and layout are part of the OK, request.md:133-136). Seams from
// the plan: SettingsView (called as a function, no DOM, as settings-list.test does), Stepper's
// required `name` (the output holds `<span class="stepper__name">` then "N min"),
// `p#daily-goal-reviews.settings-row__hint` under the estimate at 30 and 45, its id last in the
// group's aria-describedby, `.settings-row--stack` a column at every width. Expected values are
// literals from request.md and the mockup, never rebuilt from GOAL_LEVELS.

const render = (minutes: GoalMinutes) => {
  const onChange = vi.fn();
  const settings: Settings = { ...DEFAULT_SETTINGS, dailyGoal: { minutes } };
  const tree = SettingsView({ settings, onChange, onBack: vi.fn() });
  return { tree, all: elements(tree), onChange };
};
const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const byId = (all: ElementNode[], id: string) => all.find((el) => attr(el, 'id') === id);
const goalGroup = (all: ElementNode[]) =>
  all.find(
    (el) => attr(el, 'role') === 'group' && attr(el, 'aria-labelledby') === 'daily-goal-label',
  );
const outputOf = (all: ElementNode[]) => all.find((el) => el.type === 'output');
const describedBy = (all: ElementNode[]) =>
  String(attr(goalGroup(all)!, 'aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean);
const stepButton = (tree: ComponentChildren, label: 'Decrease' | 'Increase') =>
  buttons(tree).find((b) => attr(b, 'aria-label') === label);
const tap = (tree: ComponentChildren, label: 'Decrease' | 'Increase') =>
  stepButton(tree, label)?.props.onClick?.();
const dimmed = (tree: ComponentChildren, label: 'Decrease' | 'Increase') =>
  String(attr(stepButton(tree, label)!, 'aria-disabled') ?? 'false');

// request.md:13-14 "Ultralight 5 min, Light 10, Regular 15, Keen 20, Intense 30, Hardcore 45";
// mockup/Settings.dc.html:36-37 the output's name over "{{ex.minutes}} min", read as one text
// (plan v2 F7: "Hardcore 45 min", a real space between).
const SHOWN: [GoalMinutes, string, string][] = [
  [5, 'Ultralight', 'Ultralight 5 min'],
  [10, 'Light', 'Light 10 min'],
  [15, 'Regular', 'Regular 15 min'],
  [20, 'Keen', 'Keen 20 min'],
  [30, 'Intense', 'Intense 30 min'],
  [45, 'Hardcore', 'Hardcore 45 min'],
];
// mockup/Settings.dc.html:64 "About ${perDay} new words a day · ${total} words in 6 months", the
// values mockup/Main.dc.html:58-63 (Settings.dc.html:73-75 for 15, 45 and 5)
const ESTIMATES: Record<GoalMinutes, string> = {
  5: 'About 2 new words a day · 400 words in 6 months',
  10: 'About 4 new words a day · 900 words in 6 months',
  15: 'About 6 new words a day · 1,350 words in 6 months',
  20: 'About 9 new words a day · 1,700 words in 6 months',
  30: 'About 12 new words a day · 2,300 words in 6 months',
  45: 'About 19 new words a day · 3,600 words in 6 months',
};
// request.md:23-24; mockup/Settings.dc.html:66 with :74 (190), Main.dc.html:62 (120)
const REVIEWS: Partial<Record<GoalMinutes, string>> = {
  30: 'Reviews grow to about 120 a day within 3 months',
  45: 'Reviews grow to about 190 a day within 3 months',
};
// plan v2 "Settings, Daily goal": "daily-goal-hint daily-goal-estimate daily-goal-reviews" at 30/45;
// two ids at 5–20
const LIGHT_IDS = ['daily-goal-hint', 'daily-goal-estimate'];
const HEAVY_IDS = ['daily-goal-hint', 'daily-goal-estimate', 'daily-goal-reviews'];

describe("Settings' Daily goal shows the level's name (IL2 plan Step 3)", () => {
  // request.md:25 "Settings' Daily goal stepper … shows the level's name"; mockup/Settings.dc.html:35-37
  // the live output holds the name on its own line (its own span) over "N min"
  it.each(SHOWN)(
    'at %i minutes the output reads "%s" over the minutes: "%s"',
    (minutes, name, shown) => {
      const { all } = render(minutes);
      const output = outputOf(all);
      expect(output, 'the stepper output').toBeDefined();
      expect(flat(text(output))).toBe(shown);
      const [nameLine] = byClass(output!.props.children, 'stepper__name');
      expect(nameLine, 'a .stepper__name in the output').toBeDefined();
      expect(flat(text(nameLine))).toBe(name);
    },
  );

  // mockup/Settings.dc.html:73-75, its three frames: "Regular, the default: − gives Light, + gives
  // Keen"; "Hardcore, the longest: + is off"; "Ultralight, the shortest: − is off" (:34, :39
  // aria-disabled at the ends), each with its estimate (:25) and Hardcore's reviews line (:26-31)
  it.each([
    [15, 'Regular 15 min', 'false', 'false'],
    [45, 'Hardcore 45 min', 'false', 'true'],
    [5, 'Ultralight 5 min', 'true', 'false'],
  ] as const)(
    'the mockup frame at %i minutes: "%s", − dimmed %s, + dimmed %s',
    (minutes, shown, minus, plus) => {
      const { tree, all } = render(minutes);
      expect(flat(text(outputOf(all)))).toBe(shown);
      expect([dimmed(tree, 'Decrease'), dimmed(tree, 'Increase')]).toEqual([minus, plus]);
      expect(flat(text(byId(all, 'daily-goal-estimate')))).toBe(ESTIMATES[minutes]);
      const reviews = byId(all, 'daily-goal-reviews');
      if (REVIEWS[minutes] === undefined) expect(reviews).toBeUndefined();
      else expect(flat(text(reviews))).toBe(REVIEWS[minutes]);
    },
  );
});

describe("Settings' reviews line on the heavy levels (IL2 plan Step 3)", () => {
  // request.md:23-24 "Intense and Hardcore say plainly that reviews grow"; mockup/Settings.dc.html:25-31
  // the line under the estimate, with the rising-arrow icon; plan Step 3 `p#daily-goal-reviews
  // .settings-row__hint` (icon + text), Phosphor's trend-up (plan F8)
  it.each([30, 45] as const)(
    'at %i minutes, p#daily-goal-reviews shows the line with the trend-up icon, after the estimate',
    (minutes) => {
      const { tree, all } = render(minutes);
      const line = byId(all, 'daily-goal-reviews');
      expect(line, 'an element with id daily-goal-reviews').toBeDefined();
      expect(line!.type).toBe('p');
      expect(classes(line!)).toContain('settings-row__hint');
      expect(flat(text(line))).toBe(REVIEWS[minutes]);
      expect(iconOf(line!.props.children)).toBe('trend-up');
      const row = elements(byClass(tree, 'settings-row')[0]);
      const estimate = byId(all, 'daily-goal-estimate')!;
      expect(row.indexOf(estimate)).toBeGreaterThan(-1);
      expect(row.indexOf(line!)).toBeGreaterThan(row.indexOf(estimate));
    },
  );

  // mockup/Main.dc.html:58-61 and Settings.dc.html:75 (Ultralight): no reviews line on the four
  // lighter levels; Keen (20) is the light side of the 20 ↔ 30 crossing
  it.each([5, 10, 15, 20] as const)('at %i minutes there is no reviews line', (minutes) => {
    const { tree, all } = render(minutes);
    expect(byId(all, 'daily-goal-reviews')).toBeUndefined();
    expect(flat(text(tree))).not.toMatch(/Reviews grow/);
  });

  // plan v2: the reviews line's id joins the group's aria-describedby after the estimate at 30/45,
  // and only there, so VoiceOver reads hint, estimate, reviews line; no id points at nothing
  it.each([5, 10, 15, 20, 30, 45] as const)(
    "at %i minutes the group's aria-describedby lists exactly the lines shown",
    (minutes) => {
      const { all } = render(minutes);
      const ids = describedBy(all);
      expect(ids).toEqual(REVIEWS[minutes] === undefined ? LIGHT_IDS : HEAVY_IDS);
      for (const id of ids) expect(byId(all, id), `an element with id ${id}`).toBeDefined();
    },
  );
});

describe('− and + step through all six (IL2 plan Step 3)', () => {
  // request.md:25 "the stepper steps through all six"; mockup/Settings.dc.html:73 "− gives Light, +
  // gives Keen" from Regular, and so on along request.md:13-14's order. A tap reports the new goal
  // (onChange); Settings shown with it has that level's output, and the reviews line with its
  // describedBy id exactly when the new level is Intense or Hardcore (the 20 ↔ 30 crossing both ways).
  it.each([
    [20, 'Increase', 30, 'Intense 30 min'],
    [30, 'Decrease', 20, 'Keen 20 min'],
    [30, 'Increase', 45, 'Hardcore 45 min'],
    [45, 'Decrease', 30, 'Intense 30 min'],
    [10, 'Decrease', 5, 'Ultralight 5 min'],
    [5, 'Increase', 10, 'Light 10 min'],
  ] as const)('from %i minutes, %s gives %i: "%s"', (from, label, to, shown) => {
    const { tree, onChange } = render(from);
    tap(tree, label);
    expect(onChange).toHaveBeenCalledTimes(1);
    const [next] = onChange.mock.calls[0] as [Settings];
    expect(next.dailyGoal).toEqual({ minutes: to });
    const again = elements(SettingsView({ settings: next, onChange: vi.fn(), onBack: vi.fn() }));
    expect(flat(text(outputOf(again)))).toBe(shown);
    const heavy = REVIEWS[to] !== undefined;
    expect(byId(again, 'daily-goal-reviews') !== undefined).toBe(heavy);
    expect(describedBy(again).includes('daily-goal-reviews')).toBe(heavy);
  });
});

// --- CSS ----------------------------------------------------------------------------------------
// Vitest stubs .css imports to '', so the stylesheets are read from disk, base.css then app.css
// (main.tsx's order), comments stripped (as ring-stack-radius.acceptance does).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = read('../design/base.css') + read('../app.css');
/** `css` split into its @media blocks' bodies and the rest. */
const splitMedia = (css: string): { outside: string; media: string[] } => {
  let outside = '';
  const media: string[] = [];
  let at = 0;
  for (const m of css.matchAll(/@media[^{]*\{/g)) {
    if (m.index < at) continue;
    const open = m.index + m[0].length;
    let depth = 1;
    let i = open;
    for (; depth > 0 && i < css.length; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    outside += css.slice(at, m.index);
    media.push(css.slice(open, i - 1));
    at = i;
  }
  return { outside: outside + css.slice(at), media };
};
const { outside: OUTSIDE, media: MEDIA } = splitMedia(CSS);
const STACK = '.settings-row--stack';
const last = (css: string, selector: string, property: string) =>
  decls(parse(css), (s) => s === selector)
    .filter(([p]) => p === property)
    .map(([, v]) => v)
    .at(-1);

describe("the Daily goal row's CSS (IL2 plan Step 3)", () => {
  // mockup/Settings.dc.html:21 the Daily goal row is a column, aligned to the start (text first, the
  // stepper under it); plan v2 F4 "stacks at every width, as the OK'd mockup": so outside any @media
  it('.settings-row--stack is a column aligned to the start, outside any media query', () => {
    expect(last(OUTSIDE, STACK, 'flex-direction')).toBe('column');
    expect(last(OUTSIDE, STACK, 'align-items')).toMatch(/^(flex-)?start$/);
  });

  // plan v2 F4 "at every width": no media query turns the row back into a row (or reverses it)
  it('no media query sets .settings-row--stack to anything but a column', () => {
    const directions = MEDIA.flatMap((body) =>
      decls(parse(body), (s) => s.includes(STACK)).filter(([p]) => p === 'flex-direction'),
    );
    expect(directions.filter(([, v]) => v !== 'column')).toEqual([]);
  });

  // mockup/Settings.dc.html:35 the output is `min-width: 6.5em`, so the pill doesn't jump from
  // "Light" to "Ultralight"; plan Step 3 "min-width 6.5em"
  // Implementer, local check 10: a 6.5em floor plus the two 44px buttons is 248px at a 24px root
  // font, wider than the row at 320 pt (224px), and pushed + past its edge; so 6.5em is the
  // preferred width, which narrows only when the row is too narrow (was: min-width 6.5em)
  it('.stepper__value is 6.5em wide', () => {
    expect(last(CSS, '.stepper__value', 'width')).toBe('6.5em');
  });

  // mockup/Settings.dc.html:35-37 the name on its own line over the minutes, centred: the output a
  // centred column, or the name a block of its own
  it('the name sits on its own line in the output', () => {
    const column =
      last(CSS, '.stepper__value', 'flex-direction') === 'column' &&
      /flex/.test(last(CSS, '.stepper__value', 'display') ?? '');
    const block = last(CSS, '.stepper__name', 'display') === 'block';
    expect(column || block).toBe(true);
  });

  // request.md:31 "Reduce Motion": nothing the row or its stepper shows animates
  it('no rule for the stacked row, the stepper value or its name has a transition or animation', () => {
    const moving = decls(
      parse(CSS),
      (s) => s.includes(STACK) || s.includes('.stepper__value') || s.includes('.stepper__name'),
    ).filter(([p]) => /^(transition|animation)/.test(p));
    expect(moving).toEqual([]);
  });
});
