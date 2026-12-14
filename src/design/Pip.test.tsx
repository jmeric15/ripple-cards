import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Pip, type PipPose } from './Pip';
import { palette } from './tokens';

// Acceptance for M2 PR 13 step 2 (plan.md:40-53): Pip redrawn as the brain, five poses.
// request.md:128 "Two new original poses"; request.md:129 brain mascot replacing the otter.
const POSES: PipPose[] = ['happy', 'cheering', 'sleepy', 'proud', 'encouraging'];
const render = (pose: PipPose, size = 96) => renderToString(<Pip pose={pose} size={size} />);
const svgTag = (html: string) => /<svg\b[^>]*>/.exec(html)?.[0] ?? '';
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const paints = (html: string) =>
  [...html.matchAll(/(?<![\w-])(?:fill|stroke)(?:="([^"]*)"|:\s*([^;"]+))/g)].map(([, a, s]) =>
    (a ?? s).trim(),
  );
const colourVars = (html: string) =>
  new Set([...html.matchAll(/var\(--color-([\w-]+)\)/g)].map(([, name]) => name));
const camel = (kebab: string) => kebab.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
// Every element carrying data-part, with its inner markup (extras are flat or one <g> deep).
const parts = (html: string) =>
  [...html.matchAll(/<(\w+)\b[^>]*data-part="([\w-]+)"[^>]*?(\/?)>/g)].map((m) => {
    const end = m[3] ? m.index + m[0].length : html.indexOf(`</${m[1]}>`, m.index);
    return { name: m[2], html: html.slice(m.index, end) };
  });
const named = (html: string, name: string) => parts(html).filter((p) => p.name === name);
// The extreme points of each shape in a part: circle/ellipse edges, absolute path vertices.
const points = (html: string): number[][] =>
  [...html.matchAll(/<(\w+)\b([^>]*)>/g)].flatMap(([, tag, raw]) => {
    const a = (k: string) => Number(new RegExp(`\\s${k}="([^"]*)"`).exec(raw)?.[1] ?? 0);
    if (tag === 'circle' || tag === 'ellipse') {
      const [rx, ry] = tag === 'circle' ? [a('r'), a('r')] : [a('rx'), a('ry')];
      return [
        [a('cx') - rx, a('cy') - ry],
        [a('cx') + rx, a('cy') + ry],
      ];
    }
    if (tag === 'line')
      return [
        [a('x1'), a('y1')],
        [a('x2'), a('y2')],
      ];
    const d = /\sd="([^"]*)"/.exec(raw)?.[1];
    if (tag !== 'path' || !d) return [];
    expect(d).not.toMatch(/[mlhvcsqta]/); // absolute commands only (plan.md:45)
    return [...d.matchAll(/([MLCSQTA])([^A-Z]*)/g)].flatMap(([, cmd, args]) => {
      const n = args.match(/-?[\d.]+/g)?.map(Number) ?? [];
      const step = cmd === 'A' ? 7 : 2;
      return Array.from({ length: n.length / step }, (_, i) =>
        n.slice(i * step + step - 2, i * step + step),
      );
    });
  });

describe('Pip the brain', () => {
  // plan.md:53 label "Pip the brain, <pose>".
  it.each(POSES)('%s: one svg image labelled "Pip the brain, <pose>"', (pose) => {
    const html = render(pose);
    expect(html.match(/<svg\b/g)).toHaveLength(1);
    expect(attr(svgTag(html), 'role')).toBe('img');
    expect(attr(svgTag(html), 'aria-label')).toBe(`Pip the brain, ${pose}`);
  });

  // plan.md:46-52: each pose is its own drawing.
  it('draws the five poses differently', () => {
    expect(new Set(POSES.map((p) => render(p))).size).toBe(5);
  });

  // plan.md:42-43 "A SQUARE viewBox (width = height = size stays true)".
  it.each([48, 120])('size %i: width = height = size, square viewBox', (size) => {
    const tag = svgTag(render('cheering', size));
    expect([attr(tag, 'width'), attr(tag, 'height')]).toEqual([String(size), String(size)]);
    const [, , w, h] = (attr(tag, 'viewBox') ?? '').split(/[\s,]+/).map(Number);
    expect(w).toBeGreaterThan(0);
    expect(w).toBe(h);
  });

  // plan.md:53 "Colours only via var(--color-pip-*), sparkle, text"; plan.md:45 body, folds, eyes.
  it.each(POSES)('%s: paints only with palette variables, incl. body, edge and ink', (pose) => {
    const html = render(pose);
    for (const paint of paints(html)) expect(paint).toMatch(/^(none|var\(--color-[\w-]+\))$/);
    for (const name of colourVars(html)) {
      expect(name).toMatch(/^(pip-[\w-]+|sparkle|text)$/);
      expect(Object.keys(palette.light)).toContain(camel(name));
    }
    for (const name of ['pip-body', 'pip-edge', 'pip-ink'])
      expect(colourVars(html)).toContain(name);
  });

  // plan.md:47 happy "open eyes" with shine (plan.md:45 "eyes with shine").
  it('happy: eyes carry the shine colour', () => {
    expect(colourVars(render('happy'))).toContain('pip-shine');
  });

  // plan.md:48-49: sparkles (sparkle colour) only when cheering, a "z" (text colour) only asleep.
  it.each(POSES)('%s: sparkles only when cheering, a z only when sleepy', (pose) => {
    const html = render(pose);
    expect(named(html, 'sparkle').length > 0).toBe(pose === 'cheering');
    expect(named(html, 'z').length > 0).toBe(pose === 'sleepy');
    for (const [part, colour] of [
      ['sparkle', 'sparkle'],
      ['z', 'text'],
    ]) {
      for (const p of named(html, part)) {
        for (const paint of paints(p.html))
          expect(paint).toMatch(new RegExp(`^(none|var\\(--color-${colour}\\))$`));
      }
    }
  });

  // plan.md:44-45, 68-69: extras use absolute coordinates, no transform, and stay inside the
  // viewBox by half their stroke (no clipping, unlike the mock-up's arms: request.md:129).
  it.each(POSES)('%s: every data-part extra lies inside the viewBox', (pose) => {
    const html = render(pose);
    const [minX, minY, w] = (attr(svgTag(html), 'viewBox') ?? '').split(/[\s,]+/).map(Number);
    for (const part of parts(html)) {
      expect(part.html).not.toMatch(/\stransform=/);
      const widths = [...part.html.matchAll(/stroke-width="([\d.]+)"/g)].map(([, v]) => +v);
      const half = Math.max(0, ...widths) / 2;
      for (const [x, y] of points(part.html)) {
        expect(x).toBeGreaterThanOrEqual(minX + half);
        expect(x).toBeLessThanOrEqual(minX + w - half);
        expect(y).toBeGreaterThanOrEqual(minY + half);
        expect(y).toBeLessThanOrEqual(minY + w - half);
      }
    }
  });
});
