import { describe, expect, it, vi } from 'vitest';
import { parse, type Rule } from './testReading';
import { buttons, elements, text, type ElementNode } from '../today/testVnodes';
import { Stepper } from './Stepper';

// Acceptance, plan step 1. request.md:132 "a Stepper for new cards per day"; request.md:82
// accessibility (VoiceOver labels, focus). Shape: plan step 1 and decisions round 1 (aria-disabled
// at the ends, focus kept). Stepper is controlled (value + onChange), so it is called hook-free.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const BASE = parse(readFileSync(new URL('./base.css', import.meta.url), 'utf8'));

const render = (value: number, onChange = vi.fn()) => ({
  tree: Stepper({
    labelledBy: 'new-per-day-label',
    describedBy: 'new-per-day-hint',
    value,
    min: 0,
    max: 50,
    onChange,
  }),
  onChange,
});
const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const named = (tree: unknown, label: string) =>
  buttons(tree as never).find((b) => attr(b, 'aria-label') === label);

describe('Stepper', () => {
  // plan step 1: div.stepper[role=group] named by its label, the value in output.stepper__value
  // (aria-live polite), "Decrease" and "Increase" buttons
  it('is a named group showing the value between Decrease and Increase', () => {
    const { tree } = render(10);
    const group = elements(tree).find((el) => attr(el, 'role') === 'group') as ElementNode;
    expect(String(group.props.class ?? group.props.className)).toMatch(/\bstepper\b/);
    // Named by aria-label (step 1) or aria-labelledby (decisions round 1): either names the group.
    expect(attr(group, 'aria-label') ?? attr(group, 'aria-labelledby')).toBeTruthy();
    const output = elements(tree).find((el) => el.type === 'output') as ElementNode;
    expect(String(output.props.class ?? output.props.className)).toMatch(/\bstepper__value\b/);
    expect(attr(output, 'aria-live')).toBe('polite');
    expect(text(output.props.children).trim()).toBe('10');
    expect(buttons(tree).map((b) => attr(b, 'aria-label'))).toEqual(['Decrease', 'Increase']);
    buttons(tree).forEach((b) => expect(attr(b, 'type')).toBe('button'));
  });

  // plan step 1: onChange(value ∓ 1)
  it.each([
    ['Decrease', 9],
    ['Increase', 11],
  ])('%s at 10 reports %i', (label, expected) => {
    const { tree, onChange } = render(10);
    named(tree, label)?.props.onClick?.();
    expect(onChange.mock.calls).toEqual([[expected]]);
  });

  // plan step 5 / decisions round 1: aria-disabled (not disabled, so focus stays) at its end of
  // the range, and a tap there changes nothing; the other button stays live
  it.each([
    [0, 'Decrease', 'Increase'],
    [50, 'Increase', 'Decrease'],
  ])('at %i, %s is aria-disabled and inert; %s is not', (value, end, other) => {
    const { tree, onChange } = render(value);
    const atEnd = named(tree, end)!;
    expect(String(attr(atEnd, 'aria-disabled'))).toBe('true');
    expect(attr(atEnd, 'disabled')).toBeFalsy();
    atEnd.props.onClick?.();
    expect(onChange).not.toHaveBeenCalled();
    expect(String(attr(named(tree, other)!, 'aria-disabled') ?? 'false')).toBe('false');
  });

  // plan step 1: each button 44×44 (Apple's minimum tap target)
  it('gives the buttons a 44px tap target', () => {
    const rules = BASE.filter((r: Rule) => r.selectors.some((s) => s.startsWith('.stepper')));
    const body = rules.map((r) => r.body).join(';');
    expect(body).toMatch(/(?:^|[;\s])(?:min-)?width\s*:\s*44px/);
    expect(body).toMatch(/(?:^|[;\s])(?:min-)?height\s*:\s*44px/);
  });
});
