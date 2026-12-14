import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Confetti } from './Confetti';
import { Pip } from './Pip';
import { splitReducedMotion } from './testReading';
import { tokensToCss } from './tokensToCss';

// Vitest stubs .css imports to '', so base.css is read from disk (pattern from base-css.test.ts).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const reducedMotion = splitReducedMotion(css).reduced;
const bodies = (source: string, selector: string): string =>
  [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => sel.split(',').some((s) => s.trim() === selector))
    .map(([, , body]) => body)
    .join(';');

const confetti = renderToString(<Confetti />);
const spans = [...confetti.matchAll(/<span\b[^>]*>/g)].map(([tag]) => tag);

// plan.md:28-36, step 1 (plan.md:53-58): Confetti, Pip `animate`, the motion token, Reduce Motion.
describe('Confetti', () => {
  it('is one aria-hidden .confetti layer of 24 spans, the same every render', () => {
    const root = /^<\w+\b[^>]*>/.exec(confetti)?.[0] ?? '';
    expect(root).toMatch(/class="[^"]*\bconfetti\b/);
    expect(root).toMatch(/aria-hidden="true"/);
    expect(spans).toHaveLength(24);
    expect(renderToString(<Confetti />)).toBe(confetti); // deterministic: no randomness
  });

  it('gives each span --dx, --dy, --delay and a --colour from the four theme variables only', () => {
    for (const span of spans) {
      expect(span).toMatch(/--dx:/);
      expect(span).toMatch(/--dy:/);
      expect(span).toMatch(/--delay:/);
      expect(span).toMatch(/--colour:\s*var\(--color-(primary|secondary|accent|progress)\)/);
    }
    expect(confetti).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  });
});

describe('Pip animate', () => {
  it.each([
    [true, true],
    [undefined, false],
  ])('animate=%s → pip--bounce %s', (animate, bounces) => {
    const html = renderToString(<Pip pose="cheering" animate={animate} />);
    expect(/class="[^"]*\bpip--bounce\b/.test(html)).toBe(bounces);
  });
});

describe('Reduce Motion and the motion token', () => {
  it.each([
    ['.confetti', /display\s*:\s*none/],
    ['.pip--bounce', /animation(-name)?\s*:\s*none/],
  ])('the reduce-motion block turns off %s', (selector, declaration) => {
    expect(bodies(reducedMotion, selector)).toMatch(declaration);
  });

  it('emits --motion-celebrate: 1600ms', () => {
    expect(tokensToCss()).toMatch(/--motion-celebrate:\s*1600ms;/);
  });
});
