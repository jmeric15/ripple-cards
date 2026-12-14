import { describe, expect, it } from 'vitest';
import { luminance } from './contrast';
import { decls, parse, values } from './testReading';
import { enablePressStates } from './pressable';
import { palette } from './tokens';

// Acceptance, plan step 2 (pressable buttons). request.md:100 "buttons incl. danger, press state";
// request.md:81 "Animate only transform and opacity ... Respect Reduce Motion everywhere, with a
// still alternative for every animation"; request.md:8 "for my iPhone".

// Vitest stubs .css imports to '', so stylesheets are read from disk (pattern from
// elevation-css.test.ts); the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const REDUCED = '@media (prefers-reduced-motion: reduce)';
// The bodies of every reduced-motion block, and the stylesheet with them cut out.
const splitReduced = (css: string): { outside: string; reduced: string } => {
  let outside = '';
  let reduced = '';
  let at = 0;
  for (let start = css.indexOf(REDUCED); start !== -1; start = css.indexOf(REDUCED, at)) {
    outside += css.slice(at, start);
    const open = css.indexOf('{', start);
    let depth = 1;
    let i = open + 1;
    for (; depth > 0; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    reduced += css.slice(open + 1, i - 1);
    at = i;
  }
  return { outside: outside + css.slice(at), reduced };
};

const sheets = [read('./base.css'), read('../app.css')].map(splitReduced);
const outside = parse(sheets.map((s) => s.outside).join('\n'));
const reduced = parse(sheets.map((s) => s.reduced).join('\n'));
const everything = [...outside, ...reduced];
const isButton = (s: string) => /\.btn\b/.test(s);

describe('button press state (request.md:100)', () => {
  it('.btn:active moves the button with a transform', () => {
    const transform = values(outside, '.btn:active', 'transform').at(-1);
    expect(transform).toBeDefined();
    expect(transform).not.toBe('none');
  });
});

describe('buttons animate only transform and opacity (request.md:81)', () => {
  const transitions = decls(everything, isButton).filter(([p]) => p === 'transition');

  it('declares at least one transition (the release eases back)', () => {
    expect(transitions.length).toBeGreaterThan(0);
  });

  it('never sets transition-property to anything but transform or opacity', () => {
    for (const [, v] of decls(everything, isButton).filter(([p]) => p === 'transition-property')) {
      for (const part of v.split(',')) expect(['transform', 'opacity']).toContain(part.trim());
    }
  });

  it('every .btn transition names transform or opacity (never all, box-shadow, background)', () => {
    for (const [, v] of transitions) {
      if (v === 'none') continue;
      for (const part of v.split(',')) {
        expect(['transform', 'opacity']).toContain(part.trim().split(/\s+/)[0]);
      }
    }
  });
});

describe('Reduce Motion (request.md:81 "a still alternative for every animation")', () => {
  it('drops the press transform and transition', () => {
    expect(values(reduced, '.btn:active', 'transform').at(-1)).toBe('none');
    expect(values(reduced, '.btn', 'transition').at(-1)).toBe('none');
  });

  // With the movement gone, the press must still show as an instant, non-moving change.
  it('still shows the press with a change that is not motion', () => {
    const still = decls(everything, (s) => s === '.btn:active').filter(
      ([p]) => p !== 'transform' && p !== 'transition',
    );
    expect(still).not.toEqual([]);
  });
});

describe('enablePressStates (request.md:8 iPhone, request.md:100 press state)', () => {
  // iOS Safari applies :active only when a touchstart listener exists.
  type Doc = Parameters<typeof enablePressStates>[0];
  const fakeDocument = () => {
    const calls: { type: string; options: unknown }[] = [];
    const doc = {
      addEventListener: (type: string, _listener: unknown, options?: unknown) =>
        calls.push({ type, options }),
    };
    return { doc: doc as unknown as Doc, calls };
  };

  it('adds one passive touchstart listener (passive: scrolling never waits on it)', () => {
    const { doc, calls } = fakeDocument();
    enablePressStates(doc);
    expect(calls).toHaveLength(1);
    expect(calls[0].type).toBe('touchstart');
    expect(calls[0].options).toMatchObject({ passive: true });
  });

  it('is called on the real document at start-up (main.tsx)', () => {
    expect(read('../main.tsx')).toMatch(/enablePressStates\(\s*document\s*\)/);
  });
});

describe('button edges (plan step 2)', () => {
  it.each(['light', 'dark'] as const)('each edge is darker than its face in %s', (theme) => {
    const p = palette[theme];
    expect(luminance(p.primaryEdge)).toBeLessThan(luminance(p.primary));
    expect(luminance(p.secondaryEdge)).toBeLessThan(luminance(p.secondary));
    expect(luminance(p.dangerEdge)).toBeLessThan(luminance(p.danger));
  });

  it('presses 4px, the depth of the edge, and disabled buttons have no edge', () => {
    expect(values(outside, '.btn', 'box-shadow').at(-1)).toBe('0 4px 0 var(--btn-edge)');
    expect(values(outside, '.btn:active', 'transform').at(-1)).toBe('translateY(4px)');
    expect(values(outside, '.btn--disabled', 'box-shadow').at(-1)).toBe('none');
  });
});

describe('stacked buttons in a card (plan step 2)', () => {
  it('are spaced so one never sits on the edge of the one above', () => {
    expect(values(outside, '.card > .btn + .btn', 'margin-top').at(-1)).toBe('var(--space-2)');
  });
});
