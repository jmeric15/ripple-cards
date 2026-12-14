import { describe, expect, it } from 'vitest';
import { decls, parse, splitReducedMotion } from '../design/testReading';
import { stylesheets } from './fixtures';

// Acceptance, plan.md step 2 (look): "app.css .intro-card (... front --text-2xl/800, back
// --text-xl/800 in ink, divider between); no new animation (the keyed stage's question-enter
// already slides it, Reduce Motion covered)". request.md standing rules: "Animate only transform
// and opacity ... a still alternative for every animation".

const { outside } = splitReducedMotion(stylesheets());
const introDecls = decls(parse(outside), (sel) => sel.includes('.intro-card'));
const has = (prop: string, value: string) =>
  introDecls.some(([p, v]) => p === prop && v.replace(/\s+/g, '') === value);

describe('.intro-card styles (plan step 2)', () => {
  it('app.css styles .intro-card', () => {
    expect(introDecls.length).toBeGreaterThan(0);
  });

  // plan step 2 "front --text-2xl/800, back --text-xl/800"
  it('sets the word at --text-2xl and the answer at --text-xl, both weight 800', () => {
    expect(has('font-size', 'var(--text-2xl)'), 'front --text-2xl').toBe(true);
    expect(has('font-size', 'var(--text-xl)'), 'back --text-xl').toBe(true);
    expect(has('font-weight', '800'), 'weight 800').toBe(true);
  });

  // plan step 2 "no new animation"; request.md "Animate only transform and opacity"
  it('adds no animation or transition of its own', () => {
    const motion = introDecls.filter(([p]) => /^(animation|transition)/.test(p));
    expect(motion).toEqual([]);
  });
});
