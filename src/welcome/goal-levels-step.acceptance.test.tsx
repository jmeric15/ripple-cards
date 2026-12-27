import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { Icon } from '../design/Icon';
import { decls, parse } from '../design/testReading';
import type { GoalMinutes } from '../schedule/goal';
import {
  byClass,
  classes,
  elements,
  iconOf,
  inside,
  spoken,
  text,
  type ElementNode,
} from '../today/testVnodes';
import { WelcomeView } from './Welcome';

// Acceptance, intensity ladder IL2 (feat/goal-levels-screens) plan v2 Step 2: the first run's goal
// step shows the six levels (Welcome.tsx, Icon.tsx, app.css). request.md =
// .git/pr-cycle/feat__goal-levels-screens/request.md; mockup = that folder's mockup/ (OK'd,
// request.md:116 "go and auto-approve"; request.md:133-136 its visible text, layout and VoiceOver
// labels are part of the OK). Seams from the plan: WelcomeView({ step: 'goal', minutes, onGoal }),
// each choice a native radio inside its label, `.welcome__goal-head` / `-name` / `-minutes` /
// `-reviews`, hidden ", " separators (plan v2 F3), Icon name "trend-up" (plan B6, F8).
// WelcomeView takes no hooks, so it is called as a function (no DOM), as Welcome.acceptance does.
// Expected values are literals from request.md and the mockup, never rebuilt from GOAL_LEVELS.

type Props = Parameters<typeof WelcomeView>[0];
const goalStep = (over: Partial<Props> = {}) =>
  WelcomeView({
    step: 'goal',
    minutes: 15,
    onGoal: () => {},
    onNext: () => {},
    onSkip: () => {},
    ...over,
  });
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const words = (s: string) => flat(s).replace(/’/g, "'");
const radiosIn = (els: ElementNode[]) =>
  els.filter((el) => el.type === 'input' && el.props.type === 'radio');
/** Each radio with the label that wraps it (the mockup's markup, Main.dc.html:22-23). */
const choices = (over: Partial<Props> = {}) => {
  const els = elements(goalStep(over));
  return radiosIn(els).map((radio) => ({
    radio,
    label: els.find((el) => el.type === 'label' && inside(el, radio)),
  }));
};
/** The card (label) whose radio's value is `minutes`, if there is one. */
const cardFor = (minutes: GoalMinutes, over: Partial<Props> = {}) =>
  choices(over).find(({ radio }) => Number(radio.props.value) === minutes)?.label;
const attr = (el: ElementNode, name: string) => (el.props as Record<string, unknown>)[name];
/** What VoiceOver reads for a radio named from its label's content: aria-hidden parts dropped. */
const phraseOf = (label: ElementNode | undefined) => flat(spoken(label));
/** The text drawn on screen: `.visually-hidden` parts dropped. */
const visible = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(visible).join('');
  const vnode = node as VNode<Record<string, unknown> & { children?: ComponentChildren }>;
  if (typeof vnode.type === 'function') {
    return visible((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  const hidden = String(vnode.props.class ?? vnode.props.className ?? '')
    .split(/\s+/)
    .includes('visually-hidden');
  return hidden ? '' : visible(vnode.props.children);
};
/** Picks `input` as a tap does: its change handler, with an event whose target is the input. */
const choose = (input: ElementNode | undefined) => {
  const handler = (input?.props.onChange ?? input?.props.onInput ?? input?.props.onClick) as
    ((event: unknown) => void) | undefined;
  if (!handler) throw new Error('no radio with a change handler');
  const target = { value: String(input?.props.value ?? ''), checked: true };
  handler({ currentTarget: target, target });
};

// request.md:13-14 "Six daily goal levels, lightest first: Ultralight 5 min, Light 10, Regular 15,
// Keen 20, Intense 30, Hardcore 45"; mockup/Main.dc.html:58-63 (and :21 six cards).
const MINUTES: GoalMinutes[] = [5, 10, 15, 20, 30, 45];
// mockup/Main.dc.html:74, VoiceOver's phrase for each choice, `${name}, ${minutes} minutes, about
// ${perDay} new words a day`, with :58-63's values; request.md:30 "VoiceOver reads each choice as one
// phrase, e.g. "Hardcore, 45 minutes, about 20 new words a day"" (the mockup's 19 is the estimate's).
const MOCKUP_PHRASES: Record<GoalMinutes, string> = {
  5: 'Ultralight, 5 minutes, about 2 new words a day',
  10: 'Light, 10 minutes, about 4 new words a day',
  15: 'Regular, 15 minutes, about 6 new words a day',
  20: 'Keen, 20 minutes, about 9 new words a day',
  30: 'Intense, 30 minutes, about 12 new words a day',
  45: 'Hardcore, 45 minutes, about 19 new words a day',
};
// The whole card read as one phrase (plan v2 "VoiceOver, first run": "Hardcore, 45 minutes, About
// 19 new words a day · 3,600 words in 6 months, Reviews grow to about 190 a day within 3 months").
// Its pieces are the mockup's: name and "N minutes" (Main.dc.html:26-27), the estimate (:72 with
// :58-63), the reviews line (:73 with :62-63), joined by :74's ", ". Thousands commas: 1,350,
// 1,700, 2,300 and 3,600 (Main.dc.html:60-63).
const PHRASES: Record<GoalMinutes, string> = {
  5: 'Ultralight, 5 minutes, About 2 new words a day · 400 words in 6 months',
  10: 'Light, 10 minutes, About 4 new words a day · 900 words in 6 months',
  15: 'Regular, 15 minutes, About 6 new words a day · 1,350 words in 6 months',
  20: 'Keen, 20 minutes, About 9 new words a day · 1,700 words in 6 months',
  30: 'Intense, 30 minutes, About 12 new words a day · 2,300 words in 6 months, Reviews grow to about 120 a day within 3 months',
  45: 'Hardcore, 45 minutes, About 19 new words a day · 3,600 words in 6 months, Reviews grow to about 190 a day within 3 months',
};
// mockup/Main.dc.html:58-63 names; :27 "{{level.minutes}} minutes"
const NAMES: Record<GoalMinutes, string> = {
  5: 'Ultralight',
  10: 'Light',
  15: 'Regular',
  20: 'Keen',
  30: 'Intense',
  45: 'Hardcore',
};
// mockup/Main.dc.html:73 with :62-63; request.md:23-24
const REVIEWS: Partial<Record<GoalMinutes, string>> = {
  30: 'Reviews grow to about 120 a day within 3 months',
  45: 'Reviews grow to about 190 a day within 3 months',
};
// Phosphor's trend-up, bold: @phosphor-icons/core 2.1.1 assets/bold/trend-up-bold.svg, copied verbatim
// (plan B6 "Phosphor core 2.1.1's assets/bold/trend-up-bold.svg path is in hand"; F8 "Phosphor's own
// `trend-up`"). The mockup draws the same rising arrow by hand (Main.dc.html:32).
const TREND_UP =
  'M244,56v64a12,12,0,0,1-24,0V85l-75.51,75.52a12,12,0,0,1-17,0L96,129,32.49,192.49a12,12,0,0,1-17-17l72-72a12,12,0,0,1,17,0L136,135l67-67H168a12,12,0,0,1,0-24h64A12,12,0,0,1,244,56Z';

describe('the goal step offers all six levels (IL2 plan Step 2)', () => {
  // request.md:13 "lightest first"; request.md:25-26 "The first-run goal step offers all six";
  // mockup/Main.dc.html:23 each radio's value is its minutes, :58-63 in this order
  it('has six radios, valued 5, 10, 15, 20, 30 and 45 in that order', () => {
    expect(choices().map(({ radio }) => Number(radio.props.value))).toEqual(MINUTES);
  });

  // request.md:30 "VoiceOver reads each choice as one phrase"; plan v2: the radio's name is its
  // label's own text with hidden ", " between the pieces, so the phrase is exactly PHRASES[minutes]
  it.each(MINUTES)('the %i-minute choice reads as one phrase, the whole card', (minutes) => {
    expect(phraseOf(cardFor(minutes))).toBe(PHRASES[minutes]);
  });

  // mockup/Main.dc.html:74 (the OK'd VoiceOver phrase): each phrase opens with the mockup's words.
  // VoiceOver reads "About" and "about" alike, so case is ignored.
  it.each(MINUTES)("the %i-minute choice's phrase opens with the mockup's", (minutes) => {
    const phrase = phraseOf(cardFor(minutes)).toLowerCase();
    expect(phrase.startsWith(MOCKUP_PHRASES[minutes].toLowerCase())).toBe(true);
  });

  // mockup/Main.dc.html:25-29: on screen the name and "N minutes" sit side by side and the estimate
  // under them, with no commas between (the ", " are for VoiceOver only, plan v2). A thousands comma
  // ("3,600") has no space after it, so it doesn't count.
  it.each(MINUTES)("the %i-minute card shows no ', ' on screen", (minutes) => {
    const label = cardFor(minutes);
    expect(label, `a label for ${minutes} minutes`).toBeDefined();
    expect(visible(label)).not.toMatch(/,\s/);
  });

  // mockup/Main.dc.html:25-27: a head line holding the name, then "N minutes"; plan Step 2's classes
  it.each(MINUTES)(
    'the %i-minute card heads with its name, then "N minutes", in .welcome__goal-head',
    (minutes) => {
      const label = cardFor(minutes);
      expect(label, `a label for ${minutes} minutes`).toBeDefined();
      const [head] = byClass(label!.props.children, 'welcome__goal-head');
      expect(head, 'a .welcome__goal-head').toBeDefined();
      const [name] = byClass(head!.props.children, 'welcome__goal-name');
      const [shown] = byClass(head!.props.children, 'welcome__goal-minutes');
      expect(flat(text(name))).toBe(NAMES[minutes]);
      expect(flat(text(shown))).toBe(`${minutes} minutes`);
      const order = elements(head!.props.children);
      expect(order.indexOf(name!)).toBeLessThan(order.indexOf(shown!));
    },
  );

  // request.md:23-24 "Intense and Hardcore say plainly that reviews grow"; mockup/Main.dc.html:30-34
  // the line, with its rising-arrow icon, only on the heavy levels; plan Step 2 Phosphor's trend-up
  it.each(MINUTES)(
    'the %i-minute card has the reviews line, with the trend-up icon, only if heavy',
    (minutes) => {
      const label = cardFor(minutes);
      expect(label, `a label for ${minutes} minutes`).toBeDefined();
      const lines = byClass(label!.props.children, 'welcome__goal-reviews');
      const want = REVIEWS[minutes];
      if (want === undefined) {
        expect(lines).toEqual([]);
        return;
      }
      expect(lines).toHaveLength(1);
      expect(flat(text(lines[0]))).toBe(want);
      expect(iconOf(lines[0].props.children)).toBe('trend-up');
    },
  );

  // plan v2 F3 (decisions.md): "name from the label's text with hidden ", " … not aria-label, which
  // risks every card read twice", and no aria-describedby ("would read the line twice"); request.md:30
  // "one phrase". (The mockup's markup, Main.dc.html:23, had an aria-label; see index.md Unsettled.)
  it('no radio carries an aria-label or aria-describedby', () => {
    const radios = choices().map(({ radio }) => radio);
    expect(radios).toHaveLength(6);
    for (const radio of radios) {
      expect(attr(radio, 'aria-label')).toBeUndefined();
      expect(attr(radio, 'aria-describedby')).toBeUndefined();
    }
  });
});

describe('choosing among the six (IL2 plan Step 2)', () => {
  // mockup/Main.dc.html:23 `checked="{{level.chosen}}"`, :67 chosen = the level whose minutes are
  // chosen, :75 its ring; MainHardcore.dc.html:16 (Hardcore chosen). The ends 5 and 45, and 30.
  it.each([5, 30, 45] as const)(
    'with minutes %i, only that radio is checked and only its card is chosen',
    (minutes) => {
      const shown = choices({ minutes });
      expect(shown.map(({ radio }) => radio.props.checked === true)).toEqual(
        MINUTES.map((m) => m === minutes),
      );
      expect(shown.map(({ label }) => classes(label!).includes('welcome__goal--chosen'))).toEqual(
        MINUTES.map((m) => m === minutes),
      );
    },
  );

  // request.md:25-26 "offers all six"; mockup/Main.dc.html:23 a radio's value is its minutes. The
  // two ends, found by the name their card reads (mockup :58, :63).
  it('choosing Ultralight, then Hardcore, calls onGoal with 5, then 45', () => {
    const onGoal = vi.fn();
    const shown = choices({ onGoal });
    const named = (name: string) =>
      shown.find(({ label }) => phraseOf(label).startsWith(`${name},`))?.radio;
    choose(named('Ultralight'));
    choose(named('Hardcore'));
    expect(onGoal.mock.calls).toEqual([[5], [45]]);
  });

  // mockup/Main.dc.html:42 "Reviews always come first. New words fill the time left, 5 at a time, up
  // to {{max}} a day." with :58-63's max (5, 10, 10, 10, 15, 25) and :78 the chosen level's. Guards:
  // IL1 already reads GOAL_LEVELS[minutes].newWordsMax (plan B3).
  it.each([
    [5, 5],
    [15, 10],
    [30, 15],
    [45, 25],
  ] as const)('with minutes %i, How it works says "up to %i a day"', (minutes, max) => {
    const page = words(text(goalStep({ minutes })));
    expect(page).toContain(
      `Reviews always come first. New words fill the time left, 5 at a time, up to ${max} a day.`,
    );
  });
});

describe('the trend-up icon (IL2 plan Step 2)', () => {
  // plan B6 / F8: Phosphor's trend-up bold path in Icon.tsx's table; Icon's contract (Icon.tsx:62,
  // "a decorative icon in the current text colour") keeps it out of VoiceOver's phrase
  it("renders Phosphor's trend-up bold path, hidden from VoiceOver, in the text colour", () => {
    const html = renderToString(<Icon name="trend-up" />);
    expect(html).toContain(`d="${TREND_UP}"`);
    expect(html).toContain('viewBox="0 0 256 256"');
    expect(html).toContain('aria-hidden="true"');
    expect(html.toLowerCase()).toContain('currentcolor');
  });
});

// --- app.css ------------------------------------------------------------------------------------
// Vitest stubs .css imports to '', so the stylesheet is read from disk (as ring-stack-radius does).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const ruleOf = (selector: string) => decls(APP, (s) => s === selector);
const valueOf = (selector: string, property: string) =>
  ruleOf(selector)
    .filter(([p]) => p === property)
    .map(([, v]) => v)
    .at(-1);
const onGoalCards = (s: string) => s.includes('.welcome__goal');
const COLOUR_PROPS =
  /^(color|background|background-color|border|border-color|border-top|border-bottom|outline|outline-color|box-shadow|fill|stroke|accent-color|text-decoration-color)$/;
// A colour written as a hex, rgb()/hsl() or a bare colour name rather than a token
const RAW_COLOUR =
  /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|lab|lch)\(|\b(white|black|red|green|blue|grey|gray|orange|yellow)\b/i;

describe("the goal cards' new CSS (IL2 plan Step 2)", () => {
  // plan Step 2 "app.css: `.welcome__goal-text` …, `.welcome__goal-head` …, `.welcome__goal-name`,
  // `.welcome__goal-minutes` …, `.welcome__goal-reviews`"
  it.each(['.welcome__goal-head', '.welcome__goal-name', '.welcome__goal-reviews'])(
    'app.css has a rule for %s',
    (selector) => {
      expect(ruleOf(selector).length, `declarations for ${selector}`).toBeGreaterThan(0);
    },
  );

  // mockup/Main.dc.html:24 the card's text column is `flex: 1; min-width: 0`, so a long line wraps
  // inside the card at 320 px and large text (request.md:26 "must still fit and read well")
  it('.welcome__goal-text takes the rest of the card (flex: 1) and can shrink (min-width: 0)', () => {
    expect(valueOf('.welcome__goal-text', 'flex')).toMatch(/^1(\s|$)/);
    expect(valueOf('.welcome__goal-text', 'min-width')).toMatch(/^0(px)?$/);
  });

  // mockup/Main.dc.html:25 the head is `display: flex; flex-wrap: wrap`: at large text "45 minutes"
  // wraps under the name (request.md:26 "at large text")
  it('.welcome__goal-head is a wrapping flex row', () => {
    expect(valueOf('.welcome__goal-head', 'display')).toBe('flex');
    expect(valueOf('.welcome__goal-head', 'flex-wrap')).toBe('wrap');
  });

  // mockup/Main.dc.html:26 the name bold; :31 the reviews line bold; plan Step 2 "(bold)"
  it.each(['.welcome__goal-name', '.welcome__goal-reviews'])('%s is bold', (selector) => {
    expect(valueOf(selector, 'font-weight')).toMatch(/^(700|800|bold)$/);
  });

  // mockup/Main.dc.html:27 "N minutes" in the muted colour (its class or its rule)
  it('"N minutes" is muted', () => {
    const label = cardFor(15);
    expect(label, 'the Regular card').toBeDefined();
    const [shown] = byClass(label!.props.children, 'welcome__goal-minutes');
    expect(shown, 'a .welcome__goal-minutes').toBeDefined();
    const muted =
      classes(shown!).includes('muted') ||
      valueOf('.welcome__goal-minutes', 'color') === 'var(--color-text-muted)';
    expect(muted).toBe(true);
  });

  // mockup/Main.dc.html:31 the reviews line sets no colour: it keeps the text colour (not muted, as
  // the estimate is at :29); plan Step 2 "(flex, icon, bold, text colour)"
  it('the reviews line is in the text colour, not muted', () => {
    const label = cardFor(45);
    expect(label, 'the Hardcore card').toBeDefined();
    const [line] = byClass(label!.props.children, 'welcome__goal-reviews');
    expect(line, 'a .welcome__goal-reviews').toBeDefined();
    expect(classes(line!)).not.toContain('muted');
    expect(['var(--color-text)', 'inherit', 'currentColor', undefined]).toContain(
      valueOf('.welcome__goal-reviews', 'color'),
    );
  });

  // request.md:31 "Check designed dark mode": colours come only from tokens, so dark mode follows.
  // Every goal-card rule (old and new) is checked, as they draw one card.
  it('the goal cards take every colour from a var(--…) token', () => {
    const colours = decls(APP, onGoalCards).filter(([p]) => COLOUR_PROPS.test(p));
    expect(colours.length).toBeGreaterThan(0);
    for (const [property, value] of colours)
      expect(`${property}: ${value}`).not.toMatch(RAW_COLOUR);
  });

  // request.md:31 "Reduce Motion"; plan Step 2 "no transition or animation (Reduce Motion has nothing
  // to stop)"; the chosen ring is a shadow, so choosing moves nothing (app.css's comment, plan B4)
  it('no goal-card rule has a transition or animation', () => {
    const moving = decls(APP, onGoalCards).filter(([p]) => /^(transition|animation)/.test(p));
    expect(moving).toEqual([]);
  });
});
