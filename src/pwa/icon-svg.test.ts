import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { Pip } from '../design/Pip';
import { minimal2023Preset } from '@vite-pwa/assets-generator/config';
import { contrast, luminance } from '../design/contrast';
import { palette } from '../design/tokens';
import { ICON_BACKGROUND, iconPreset } from './iconPreset';

// Acceptance tests for M2 PR 3 (brain app icon). No DOM in Vitest here, so the SVG is read
// from disk and parsed with small regexes; the widened specifier keeps tsc from needing node types.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

const svg = read('../../public/icon.svg');
const viteConfig = read('../../vite.config.ts');

const SIZE = 512;
const CENTRE = SIZE / 2;
// W3C Web App Manifest, maskable icons: the safe zone is a circle of radius 40% of the icon.
const SAFE_RADIUS = 0.4 * SIZE; // 204.8
// WCAG 2.2 SC 1.4.11 Non-text Contrast: graphical objects need at least 3:1.
const NON_TEXT_CONTRAST = 3;

type Element = { name: string; attrs: Record<string, string> };

/** Opening tags in document order (closing tags and the XML prolog skipped). */
const elements = (source: string): Element[] =>
  [...source.matchAll(/<([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*\/?>/g)].map(
    ([, name, raw]) => ({
      name,
      attrs: Object.fromEntries(
        [...raw.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map(([, k, v]) => [k, v]),
      ),
    }),
  );

const DRAWN = new Set([
  'rect',
  'circle',
  'ellipse',
  'path',
  'polygon',
  'polyline',
  'line',
  'g',
  'svg',
  'use',
]);
const HEX6 = /^#[0-9a-f]{6}$/i;
const num = (value: string | undefined) => Number(value ?? 0);

const all = elements(svg);
const root = all[0];
const body = all.slice(1);
const nestedIndex = body.findIndex((e) => e.name === 'svg');
const nested = body[nestedIndex];
// Everything after the nested <svg> opening tag up to its close is the brain drawing.
const brainSource = svg.slice(
  svg.indexOf('<svg', svg.indexOf('<svg') + 1),
  svg.lastIndexOf('</svg>'),
);
const brainFills = elements(brainSource)
  .slice(1)
  .map((e) => e.attrs.fill)
  .filter((f): f is string => f !== undefined && HEX6.test(f));
const background = body.find((e) => DRAWN.has(e.name));

describe('public/icon.svg canvas (plan step 1)', () => {
  it('has a 512x512 viewBox', () => {
    expect(root.name).toBe('svg');
    expect(
      root.attrs.viewBox
        ?.trim()
        .split(/[\s,]+/)
        .map(Number),
    ).toEqual([0, 0, SIZE, SIZE]);
  });

  // Plan step 1: full-bleed so iOS (which shows transparency as black) and the maskable crop
  // never show a frame; the background is the palette's deep teal, no transparency.
  it('first draws a full-size opaque rect filled with palette.light.secondaryEdge', () => {
    expect(background?.name).toBe('rect');
    const a = background!.attrs;
    expect([num(a.x), num(a.y)]).toEqual([0, 0]);
    expect([a.width, a.height]).toEqual([String(SIZE), String(SIZE)]);
    expect(a.fill).toMatch(HEX6);
    expect(a.fill.toLowerCase()).toBe(palette.light.secondaryEdge.toLowerCase());
    expect(a.opacity ?? '1').toBe('1');
    expect(a['fill-opacity'] ?? '1').toBe('1');
  });
});

describe('brain drawing (request: brain icon replaces the rings; plan step 1)', () => {
  it('sits in a nested <svg> box', () => {
    expect(nested).toBeDefined();
    expect(num(nested.attrs.width)).toBeGreaterThan(0);
    expect(num(nested.attrs.height)).toBeGreaterThan(0);
  });

  // W3C maskable safe zone: every corner of the brain box is within 40% of the centre,
  // so no launcher mask can clip the brain.
  it('keeps all four corners of its box inside the 204.8 safe circle', () => {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(nested.attrs[k]));
    const corners = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
    ];
    for (const [cx, cy] of corners) {
      expect(Math.hypot(cx - CENTRE, cy - CENTRE)).toBeLessThanOrEqual(SAFE_RADIUS);
    }
  });

  // WCAG 1.4.11: the brain (first filled shape in the box, the body) reads against the teal.
  it('has a body fill at least 3:1 against the background', () => {
    expect(brainFills.length).toBeGreaterThan(0);
    expect(contrast(brainFills[0], background!.attrs.fill)).toBeGreaterThanOrEqual(
      NON_TEXT_CONTRAST,
    );
  });

  // WCAG 1.4.11: the eyes (the darkest fill, the ink) read against the body.
  it('has eyes at least 3:1 against the body', () => {
    const ink = [...brainFills].sort((a, b) => luminance(a) - luminance(b))[0];
    expect(contrast(ink, brainFills[0])).toBeGreaterThanOrEqual(NON_TEXT_CONTRAST);
  });
});

describe('src/pwa/iconPreset.ts (plan step 1, R1-1/R1-2: no white frame from the generator)', () => {
  it('ICON_BACKGROUND is palette.light.secondaryEdge and matches the SVG background', () => {
    expect(ICON_BACKGROUND).toBe(palette.light.secondaryEdge);
    expect(background?.attrs.fill?.toLowerCase()).toBe(ICON_BACKGROUND.toLowerCase());
  });

  it.each(['transparent', 'maskable', 'apple'] as const)(
    '%s keeps minimal-2023 sizes with padding 0',
    (type) => {
      expect(iconPreset[type].sizes).toEqual(minimal2023Preset[type].sizes);
      expect(iconPreset[type].padding).toBe(0);
    },
  );

  it('keeps the minimal-2023 favicon', () => {
    expect(iconPreset.transparent.favicons).toEqual(minimal2023Preset.transparent.favicons);
  });

  // The generator's default background is white (@vite-pwa/assets-generator defaultResizeOptions).
  it.each(['maskable', 'apple'] as const)('%s fills with ICON_BACKGROUND, not white', (type) => {
    expect(iconPreset[type].resizeOptions?.background).toBe(ICON_BACKGROUND);
  });

  it('vite.config.ts builds the icons from iconPreset', () => {
    expect(viteConfig).toMatch(/preset:\s*iconPreset\b/);
    expect(viteConfig).not.toMatch(/preset:\s*'minimal-2023'/);
  });
});

// M2 PR 13: icon.svg can't import the tokens, so this keeps its brain in step with them.
describe("icon.svg's brain colours", () => {
  // The brain is the nested <svg> (the outer one only adds the teal background).
  const brain = svg.slice(svg.indexOf('<svg', svg.indexOf('<svg') + 1), svg.lastIndexOf('</svg>'));
  const paints = [...brain.matchAll(/\b(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map(([, hex]) =>
    hex.toLowerCase(),
  );
  const PIP_KEYS = ['pipBody', 'pipEdge', 'pipInk', 'pipCheek', 'pipShine'] as const;

  it('are exactly the five pip tokens', () => {
    expect([...new Set(paints)].sort()).toEqual(PIP_KEYS.map((key) => palette.light[key]).sort());
  });
});

// The mascot draws the icon's brain, so reshaping one without the other fails here.
describe("icon.svg's brain shape", () => {
  const pip = renderToString(h(Pip, { pose: 'happy' }));
  const icon = elements(svg).filter((e) => e.name === 'path');

  it.each([0, 1])("Pip draws the icon's path %i exactly", (i) => {
    expect(pip).toContain(`d="${icon[i].attrs.d}"`);
  });
});
