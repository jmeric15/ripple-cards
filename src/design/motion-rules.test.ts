import { describe, expect, it } from 'vitest';
import { keyframes, parse, splitReducedMotion, type Rule } from './testReading';

// Sources: request.md:81 ("Animate only transform and opacity ... Respect Reduce Motion everywhere,
// with a still alternative for every animation"); request.md:99-100 (plan item: transform/opacity
// test, ring stroke-dashoffset exemption approved, fix .screen-enter `both` fill); plan.md Step 1.

// Vitest stubs .css imports to '', so the stylesheets are read from disk.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const SHEETS = { 'base.css': read('./base.css'), 'app.css': read('../app.css') };

const ALLOWED = new Set(['transform', 'opacity']);
// request.md:100: the progress ring's stroke-dashoffset is the one approved exception.
const EXEMPT: Record<string, string[]> = { '.progress-ring__arc': ['stroke-dashoffset'] };

const declsOf = (rule: Rule, props: string[]): string[] =>
  [...rule.body.matchAll(/(?:^|;|\s)([\w-]+)\s*:\s*([^;]+)/g)]
    .filter(([, p]) => props.includes(p))
    .map(([, , v]) => v.trim());
// Split a value list on commas outside parentheses (cubic-bezier(a, b, c, d) stays whole).
const segments = (value: string): string[] => value.split(/,(?![^(]*\))/).map((s) => s.trim());

/** Rule 1: properties a keyframes block animates that are not transform/opacity. */
const keyframeViolations = (css: string): string[] =>
  [...keyframes(css)].flatMap(([name, props]) =>
    props.filter((p) => !ALLOWED.has(p)).map((p) => `${name}: ${p}`),
  );

/** Rule 2: transitioned properties that are not transform/opacity (or the named exemption). */
const transitionViolations = (css: string): string[] =>
  parse(splitReducedMotion(css).outside).flatMap((rule) =>
    declsOf(rule, ['transition', 'transition-property'])
      .flatMap(segments)
      .map((seg) => seg.split(/\s+/)[0])
      .filter((p) => p !== 'none' && !ALLOWED.has(p))
      .filter((p) => !rule.selectors.some((s) => EXEMPT[s]?.includes(p)))
      .map((p) => `${rule.selectors.join(', ')}: ${p}`),
  );

const isNone = (values: string[]) => values.some((v) => v === 'none');
const moving = (rule: Rule, kind: 'animation' | 'transition') =>
  declsOf(rule, [kind, `${kind}-name`, `${kind}-property`]).some((v) => v !== 'none');

/** Rule 3: selectors that move outside reduced motion with no still alternative inside it. */
const reducedMotionGaps = (css: string): string[] => {
  const { outside, reduced } = splitReducedMotion(css);
  const still = parse(reduced);
  const covered = (selector: string, kind: 'animation' | 'transition') =>
    still.some(
      (r) =>
        (r.selectors.includes(selector) &&
          isNone(declsOf(r, [kind, `${kind}-name`, `${kind}-property`]))) ||
        // An ancestor hidden outright: ".confetti" covers ".confetti span", never ".confetti-x".
        (r.selectors.some((p) => selector === p || selector.startsWith(`${p} `)) &&
          declsOf(r, ['display']).includes('none')),
    );
  return parse(outside).flatMap((rule) =>
    (['animation', 'transition'] as const)
      .filter((kind) => moving(rule, kind))
      .flatMap((kind) =>
        rule.selectors.filter((s) => !covered(s, kind)).map((s) => `${s} (${kind})`),
      ),
  );
};

describe('motion rules: every stylesheet', () => {
  it.each(Object.entries(SHEETS))('%s: keyframes animate only transform and opacity', (_, css) => {
    expect(keyframeViolations(css)).toEqual([]);
  });

  it.each(Object.entries(SHEETS))(
    '%s: transitions name only transform or opacity (ring exemption by name)',
    (_, css) => {
      expect(transitionViolations(css)).toEqual([]);
    },
  );

  it.each(Object.entries(SHEETS))(
    '%s: every motion is turned off under Reduce Motion',
    (_, css) => {
      expect(reducedMotionGaps(css)).toEqual([]);
    },
  );

  // request.md:100 "fix .screen-enter `both` fill pinning fixed layers"
  it('.screen-enter animates with no both/forwards fill', () => {
    const rules = parse(splitReducedMotion(SHEETS['base.css']).outside);
    const enter = rules.filter((r) => r.selectors.includes('.screen-enter'));
    const anim = enter.flatMap((r) => declsOf(r, ['animation']));
    expect(anim.some((v) => /\bscreen-enter\b/.test(v))).toBe(true);
    const fills = enter.flatMap((r) => [
      ...declsOf(r, ['animation']),
      ...declsOf(r, ['animation-fill-mode']),
    ]);
    expect(fills.filter((v) => /\b(both|forwards)\b/.test(v))).toEqual([]);
  });
});

// The checks above must be able to fail (plan.md Step 1 R1-3): fixed fixtures, expected verdicts.
describe('motion rules: the checkers catch violations', () => {
  const RM = '@media (prefers-reduced-motion: reduce) {';

  it('splits the reduced-motion block from the rest', () => {
    const split = splitReducedMotion(`.a { color: red; }\n${RM}\n  .a { animation: none; }\n}\n`);
    expect(split.outside).toContain('.a { color: red; }');
    expect(split.outside).not.toContain('animation');
    expect(split.reduced).toContain('.a { animation: none; }');
  });

  it('flags a keyframes block that animates width', () => {
    const css = '@keyframes grow { from { width: 0; opacity: 0; } to { transform: none; } }';
    expect(keyframes(css).get('grow')?.sort()).toEqual(['opacity', 'transform', 'width']);
    expect(keyframeViolations(css)).toEqual(['grow: width']);
  });

  it('flags a width transition but not transform or opacity', () => {
    const css =
      '.a { transition: width 1s; }\n.b { transition: transform 1s cubic-bezier(0.2, 0, 0, 1), opacity 1s; }';
    expect(transitionViolations(css)).toEqual(['.a: width']);
  });

  it('exempts stroke-dashoffset on .progress-ring__arc only', () => {
    const css =
      '.progress-ring__arc { transition: stroke-dashoffset 1s; }\n.other { transition: stroke-dashoffset 1s; }';
    expect(transitionViolations(css)).toEqual(['.other: stroke-dashoffset']);
  });

  it('flags an animation with no reduced-motion rule', () => {
    const css = `.a { animation: spin 1s; }\n.b { animation: spin 1s; }\n${RM}\n  .b { animation: none; }\n}\n`;
    expect(reducedMotionGaps(css)).toEqual(['.a (animation)']);
  });

  it('accepts a hidden ancestor followed by a space, never a longer class name', () => {
    const css =
      `.confetti span { animation: fall 1s; }\n.confetti-x { animation: fall 1s; }\n` +
      `${RM}\n  .confetti { display: none; }\n}\n`;
    expect(reducedMotionGaps(css)).toEqual(['.confetti-x (animation)']);
  });
});
