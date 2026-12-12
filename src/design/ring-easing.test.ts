import { describe, expect, it } from 'vitest';
import { motion } from './tokens';

// Vitest stubs .css imports to '', so base.css is read from disk (pattern from index-html.test.ts).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const css = readFileSync(new URL('./base.css', import.meta.url), 'utf8');

const arcTransition = /\.progress-ring__arc\s*\{[^}]*transition:\s*([^;]+);/.exec(css)?.[1] ?? '';
const variable = /var\(--motion-([\w-]+)\)/g;

describe('progress ring easing', () => {
  // A ring that overshoots past full wraps round and shows a gap at the top mid-animation
  // (seen in Chrome at 100 %). Its easing curve must stay within 0..1: no y outside [0, 1].
  it('animates the arc with an easing that never overshoots', () => {
    const easings = [...arcTransition.matchAll(variable)]
      .map(
        ([, name]) =>
          motion[name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()) as keyof typeof motion],
      )
      .filter((value) => value?.startsWith('cubic-bezier'));
    expect(easings.length).toBe(1);
    const [, y1, , y2] = /cubic-bezier\(([^)]+)\)/.exec(easings[0])![1].split(',').map(Number);
    expect(y1).toBeGreaterThanOrEqual(0);
    expect(y1).toBeLessThanOrEqual(1);
    expect(y2).toBeGreaterThanOrEqual(0);
    expect(y2).toBeLessThanOrEqual(1);
  });
});
