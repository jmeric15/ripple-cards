import { describe, expect, it, vi } from 'vitest';
import { parse, values, type Rule } from './testReading';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { Stepper } from './Stepper';

// Acceptance, plan step 1. request.md:132 "a Stepper for new cards per day"; request.md:82
// accessibility (VoiceOver labels, focus). Shape: plan step 1 and decisions round 1 (aria-disabled
// at the ends, focus kept). Stepper is controlled (value + onChange), so it is called hook-free.
// 15.5b plan Step 3 (plan.md:70-73): the Stepper steps through a list, `values`, with `unit` shown
// after the value inside the live output ("15 min"); − and + move to the neighbouring value and dim
// at the first and last; `min`, `max` and the ±1 step go. The list is the goals' (request.md:49-51
// "10 min … 15 min … 20 min").
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const BASE = parse(readFileSync(new URL('./base.css', import.meta.url), 'utf8'));
// Without comments, so a comment before a rule doesn't become part of its selector.
const BASE_RULES = parse(
  readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);

const GOALS = [10, 15, 20] as const;
type Minutes = (typeof GOALS)[number];
// IL2 (intensity ladder): the Stepper takes a required `name`, shown over the value
const NAMES: Record<Minutes, string> = { 10: 'Light', 15: 'Regular', 20: 'Keen' };
const render = (value: Minutes, onChange = vi.fn()) => ({
  tree: Stepper({
    labelledBy: 'goal-label',
    describedBy: 'goal-hint',
    value,
    values: GOALS,
    unit: 'min',
    name: (minutes) => NAMES[minutes],
    onChange,
  }),
  onChange,
});
const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const named = (tree: unknown, label: string) =>
  buttons(tree as never).find((b) => attr(b, 'aria-label') === label);
const outputOf = (tree: unknown) => elements(tree as never).find((el) => el.type === 'output');
const shownValue = (tree: unknown) =>
  text(outputOf(tree)?.props.children).replace(/\s+/g, ' ').trim();

describe('Stepper', () => {
  // plan step 1: div.stepper[role=group] named by its label, the value in output.stepper__value
  // (aria-live polite), "Decrease" and "Increase" buttons
  // 15.5b plan Step 3: the output shows "15 min" (was the bare number, "10")
  // IL2: the value's name comes first, "Regular 15 min" (was "15 min")
  it('is a named group showing the value between Decrease and Increase', () => {
    const { tree } = render(15);
    const group = elements(tree).find((el) => attr(el, 'role') === 'group') as ElementNode;
    expect(String(group.props.class ?? group.props.className)).toMatch(/\bstepper\b/);
    // Named by aria-label (step 1) or aria-labelledby (decisions round 1): either names the group.
    expect(attr(group, 'aria-label') ?? attr(group, 'aria-labelledby')).toBeTruthy();
    const output = outputOf(tree) as ElementNode;
    expect(String(output.props.class ?? output.props.className)).toMatch(/\bstepper__value\b/);
    expect(attr(output, 'aria-live')).toBe('polite');
    expect(shownValue(tree)).toBe('Regular 15 min');
    expect(buttons(tree).map((b) => attr(b, 'aria-label'))).toEqual(['Decrease', 'Increase']);
    buttons(tree).forEach((b) => expect(attr(b, 'type')).toBe('button'));
  });

  // plan step 1: onChange(value ∓ 1)
  // 15.5b plan Step 3: − and + move to the neighbouring value in the list (was 10 → 9 and 11)
  it.each([
    ['Decrease', 10],
    ['Increase', 20],
  ])('%s at 15 reports %i', (label, expected) => {
    const { tree, onChange } = render(15);
    named(tree, label)?.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[expected]]);
  });

  // plan step 5 / decisions round 1: aria-disabled (not disabled, so focus stays) at its end of
  // the range, and a tap there changes nothing; the other button stays live
  // 15.5b plan Step 3: the ends are the list's first and last values (were 0 and 50)
  it.each([
    [10, 'Decrease', 'Increase'],
    [20, 'Increase', 'Decrease'],
  ] as const)('at %i, %s is aria-disabled and inert; %s is not', (value, end, other) => {
    const { tree, onChange } = render(value);
    const atEnd = named(tree, end)!;
    expect(String(attr(atEnd, 'aria-disabled'))).toBe('true');
    expect(attr(atEnd, 'disabled')).toBeFalsy();
    atEnd.props.onClick?.();
    expect(onChange).not.toHaveBeenCalled();
    expect(String(attr(named(tree, other)!, 'aria-disabled') ?? 'false')).toBe('false');
  });

  // IL2 local check 10: at a 24px root font on a 320pt phone the value's 6.5em plus both buttons
  // was wider than the row and pushed + past its edge. The stepper stays within its row, the value
  // narrows (a preferred width, no minimum), and the buttons keep their 44px.
  it('fits its row: no wider than it, the value narrowing first, the buttons never', () => {
    const last = (selector: string, property: string) =>
      values(BASE_RULES, selector, property).at(-1);
    expect(last('.stepper', 'max-width')).toBe('100%');
    expect(last('.stepper__value', 'width')).toBe('6.5em');
    expect(last('.stepper__value', 'min-width')).toBeUndefined();
    expect(last('.stepper__button', 'flex')).toBe('none');
  });

  // plan step 1: each button 44×44 (Apple's minimum tap target)
  it('gives the buttons a 44px tap target', () => {
    const rules = BASE.filter((r: Rule) => r.selectors.some((s) => s.startsWith('.stepper')));
    const body = rules.map((r) => r.body).join(';');
    expect(body).toMatch(/(?:^|[;\s])(?:min-)?width\s*:\s*44px/);
    expect(body).toMatch(/(?:^|[;\s])(?:min-)?height\s*:\s*44px/);
  });
});

// Acceptance, 15.5b plan Step 3
describe('Stepper over a list of values (15.5b plan Step 3)', () => {
  // plan.md:71 "unit shown after the value inside the live output ("15 min")"; IL2: after the
  // value's name ("Regular 15 min", was "15 min")
  it.each(GOALS)('shows %i with its name and unit inside the live output', (value) => {
    const { tree } = render(value);
    expect(attr(outputOf(tree)!, 'aria-live')).toBe('polite');
    expect(shownValue(tree)).toBe(`${NAMES[value]} ${value} min`);
  });

  // plan.md:70-72 "steps through a list, values: readonly T[] … − and + move to the neighbouring
  // value": any list, its gaps uneven (none of them 1, so a ±1 step can't pass)
  it.each([
    [3, 'Decrease', 1],
    [3, 'Increase', 6],
    [6, 'Decrease', 3],
    [6, 'Increase', 10],
  ] as const)('in 1, 3, 6, 10: at %i, %s reports %i', (value, label, expected) => {
    const onChange = vi.fn();
    const tree = Stepper({
      labelledBy: 'l',
      describedBy: 'h',
      value,
      values: [1, 3, 6, 10] as const,
      unit: 's',
      name: (value) => `step ${value}`, // IL2: name is required
      onChange,
    });
    named(tree, label)?.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[expected]]);
  });

  // plan.md:72 "dim at the first and last": both ends of the longer list, the other button live
  it.each([
    [1, ['true', 'false']],
    [10, ['false', 'true']],
  ] as const)(
    'in 1, 3, 6, 10: at %i, Decrease and Increase are aria-disabled %j',
    (value, want) => {
      const tree = Stepper({
        labelledBy: 'l',
        describedBy: 'h',
        value,
        values: [1, 3, 6, 10] as const,
        unit: 's',
        name: (value) => `step ${value}`, // IL2: name is required
        onChange: vi.fn(),
      });
      const dimmed = ['Decrease', 'Increase'].map((label) =>
        String(attr(named(tree, label)!, 'aria-disabled') ?? 'false'),
      );
      expect(dimmed).toEqual(want);
    },
  );
});
