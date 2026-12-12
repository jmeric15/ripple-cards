import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Pip } from './Pip';
import { palette } from './tokens';

const POSES = ['happy', 'cheering', 'sleepy'] as const;
type Pose = (typeof POSES)[number];
const render = (pose: Pose, size?: number) => renderToString(<Pip pose={pose} size={size} />);

const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
const svgTag = (html: string) => {
  const tag = /<svg\b[^>]*>/.exec(html)?.[0];
  if (!tag) throw new Error(`no <svg> in ${html}`);
  return tag;
};
// Every fill and stroke, whether an SVG attribute (fill="x") or inline style (fill: x).
const paints = (html: string) =>
  [...html.matchAll(/(?<![\w-])(?:fill|stroke)(?:="([^"]*)"|:\s*([^;"]+))/g)].map(([, a, s]) =>
    (a ?? s).trim(),
  );
const colourVars = (html: string) =>
  [...html.matchAll(/var\(\s*--color-([\w-]+)\s*\)/g)].map(([, name]) => name);
const camel = (kebab: string) => kebab.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

// Each element tagged data-part="<part>", with everything inside it.
const parts = (html: string, part: string): string[] =>
  [...html.matchAll(new RegExp(`<(\\w+)\\b[^>]*data-part="${part}"[^>]*?(/?)>`, 'g'))].map((m) => {
    const [open, name, selfClosing] = m;
    if (selfClosing) return open;
    let depth = 1;
    const tags = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, 'g');
    tags.lastIndex = m.index + open.length;
    for (let t = tags.exec(html); t; t = tags.exec(html)) {
      if (t[1]) depth--;
      else if (!t[2]) depth++;
      if (depth === 0) return html.slice(m.index, t.index + t[0].length);
    }
    throw new Error(`unclosed <${name} data-part="${part}">`);
  });

// request.md:67 "Pip, an original otter mascot drawn in SVG, in a few poses (happy, cheering,
// sleepy)".
describe('Pip', () => {
  // request.md:67 "drawn in SVG" in each pose; plan step 2 labels "Pip the otter, <pose>".
  it.each(POSES)('%s: renders one svg image labelled with its pose', (pose) => {
    const tag = svgTag(render(pose));
    expect(attr(tag, 'role')).toBe('img');
    expect(attr(tag, 'aria-label')).toBe(`Pip the otter, ${pose}`);
  });

  // request.md:67 "in a few poses": each pose is a different drawing.
  it('draws the three poses differently', () => {
    expect(new Set(POSES.map((pose) => render(pose))).size).toBe(3);
  });

  // request.md:67 (one reusable drawing); plan step 2 `Pip({ pose, size = 120 })`.
  it.each([64, 160])('size %i sets the width and height', (size) => {
    const tag = svgTag(render('happy', size));
    expect(attr(tag, 'width')).toBe(String(size));
    expect(attr(tag, 'height')).toBe(String(size));
  });

  // plan step 2: size defaults to 120.
  it('is 120 wide and high when no size is given', () => {
    const tag = svgTag(renderToString(<Pip pose="happy" />));
    expect(attr(tag, 'width')).toBe('120');
    expect(attr(tag, 'height')).toBe('120');
  });

  // request.md:63 one set of colours everything reads; request.md:23 "dark mode": every
  // fill and stroke is a theme variable (or none), so Pip follows the palette.
  it.each(POSES)('%s: paints only with palette variables', (pose) => {
    const html = render(pose);
    const keys = Object.keys(palette.light);
    for (const paint of paints(html)) expect(paint).toMatch(/^(none|var\(--color-[\w-]+\))$/);
    for (const name of colourVars(html)) expect(keys).toContain(camel(name));
  });

  // request.md:67 otter; plan step 1: fur, belly patch and ink (eyes, nose, whiskers).
  it.each(POSES)("%s: uses Pip's fur, belly and ink colours", (pose) => {
    const used = new Set(colourVars(render(pose)));
    for (const name of ['pip-fur', 'pip-belly', 'pip-ink']) expect(used).toContain(name);
  });

  // request.md:67 "sleepy"; request.md:23 "dark mode": the "z" sits on the page, so it uses the
  // text colour (plan step 1/2, data-part="z").
  it('sleepy: draws a "z" in the text colour only', () => {
    const zs = parts(render('sleepy'), 'z');
    expect(zs.length).toBeGreaterThanOrEqual(1);
    for (const z of zs) {
      expect(paints(z).filter((p) => p !== 'none').length).toBeGreaterThanOrEqual(1);
      for (const p of paints(z)) expect(p).toMatch(/^(none|var\(--color-text\))$/);
    }
  });

  // request.md:67 "cheering"; request.md:23 "dark mode": sparkles sit on the page, so they use
  // the sparkle colour (plan step 1/2, data-part="sparkle").
  it('cheering: draws sparkles in the sparkle colour only', () => {
    const sparkles = parts(render('cheering'), 'sparkle');
    expect(sparkles.length).toBeGreaterThanOrEqual(1);
    for (const s of sparkles) {
      expect(paints(s).filter((p) => p !== 'none').length).toBeGreaterThanOrEqual(1);
      for (const p of paints(s)) expect(p).toMatch(/^(none|var\(--color-sparkle\))$/);
    }
  });

  // plan step 2 PIP_POSES extras: none / sparkles / a "z" — each extra belongs to one pose.
  it.each([
    ['happy', 0, 0],
    ['cheering', 1, 0],
    ['sleepy', 0, 1],
  ] as const)('%s: has the right extra (sparkles: %i+, z: %i+)', (pose, sparkle, z) => {
    const html = render(pose);
    expect(parts(html, 'sparkle').length > 0).toBe(sparkle > 0);
    expect(parts(html, 'z').length > 0).toBe(z > 0);
  });
});
