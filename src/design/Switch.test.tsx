import { describe, expect, it, vi } from 'vitest';
import { parse, splitReducedMotion } from './testReading';
import { buttons, elements } from '../today/testVnodes';
import { Switch } from './Switch';

// Acceptance, plan step 2. request.md:132 "a Switch for accents"; request.md:133 "an on/off
// switch"; request.md:81 transform/opacity only, still under Reduce Motion; request.md:82
// VoiceOver labels. Shape (role, ids, 51×31, translateX knob): plan step 2, which says hook-free.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const CSS = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const attrs = (el: { props: unknown }) => el.props as Record<string, unknown>;
const render = (checked: boolean, onChange = vi.fn()) => ({
  tree: Switch({ checked, onChange, labelledBy: 'accents-label', describedBy: 'accents-hint' }),
  onChange,
});

describe('Switch', () => {
  // plan step 2: button[type=button][role=switch][aria-checked][aria-labelledby][aria-describedby]
  // with an aria-hidden knob span
  it.each([true, false])('checked=%s is a labelled switch with a hidden knob', (checked) => {
    const [button] = buttons(render(checked).tree);
    const a = attrs(button);
    expect(a.type).toBe('button');
    expect(a.role).toBe('switch');
    expect(String(a['aria-checked'])).toBe(String(checked));
    expect(a['aria-labelledby']).toBe('accents-label');
    expect(a['aria-describedby']).toBe('accents-hint');
    const knob = elements(button.props.children).filter((el) => el.type === 'span');
    expect(knob.length).toBeGreaterThan(0);
    knob.forEach((el) => expect(String(attrs(el)['aria-hidden'])).toBe('true'));
  });

  // plan step 5 "toggles": a tap reports the opposite state
  it.each([
    [false, true],
    [true, false],
  ])('a tap when checked=%s reports %s', (checked, next) => {
    const { tree, onChange } = render(checked);
    buttons(tree)[0].props.onClick?.();
    expect(onChange.mock.calls).toEqual([[next]]);
  });

  // plan step 2: 51×31; on moves the knob by translateX (position, not colour alone); the knob
  // transitions transform only, and not at all under Reduce Motion (request.md:81)
  it('is 51×31, slides its knob by translateX, and stills under Reduce Motion', () => {
    const { outside, reduced } = splitReducedMotion(CSS);
    const rules = parse(outside).filter((r) => r.selectors.some((s) => s.includes('.switch')));
    const all = rules.map((r) => r.body).join(';');
    expect(all).toMatch(/(?:^|[;\s])width\s*:\s*51px/);
    expect(all).toMatch(/(?:^|[;\s])height\s*:\s*31px/);
    // review round 1: the tap area is Apple's 44pt, not just the 31px track
    const own = rules
      .filter((r) => r.selectors.includes('.switch'))
      .map((r) => r.body)
      .join(';');
    expect(own).toMatch(/(?:^|[;\s])height\s*:\s*44px/);
    const on = rules.filter((r) =>
      r.selectors.some((s) => /\[aria-checked=['"]true['"]\]/.test(s)),
    );
    expect(on.map((r) => r.body).join(';')).toMatch(/transform\s*:\s*translateX\(/);
    const transitions = [...all.matchAll(/transition\s*:\s*([^;]+)/g)].map(([, v]) => v.trim());
    expect(transitions.length).toBeGreaterThan(0);
    transitions.forEach((v) => expect(v.split(/\s+/)[0]).toBe('transform'));
    const still = parse(reduced).filter((r) => r.selectors.some((s) => s.includes('.switch')));
    expect(still.map((r) => r.body).join(';')).toMatch(/transition\s*:\s*none/);
  });
});
