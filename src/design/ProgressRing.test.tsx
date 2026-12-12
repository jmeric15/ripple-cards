import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { ProgressRing } from './ProgressRing';

const NUM = '(-?[\\d.]+(?:e-?\\d+)?)';
const render = (value: number, label?: string) =>
  renderToString(<ProgressRing value={value} label={label} />);
// Accepts both an SVG attribute (stroke-dashoffset="x") and an inline style (stroke-dashoffset:x).
const svgNumber = (html: string, prop: string): number => {
  const match = new RegExp(`${prop}(?:="|:\\s*)${NUM}`).exec(html);
  if (!match) throw new Error(`no ${prop} in ${html}`);
  return Number(match[1]);
};
const offset = (html: string) => svgNumber(html, 'stroke-dashoffset');
const circumference = (html: string) => svgNumber(html, 'stroke-dasharray');
const attr = (html: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(html)?.[1];

// request.md:67 "a reusable progress ring"; request.md:23 "progress rings".
describe('ProgressRing arc', () => {
  it('draws no arc at 0', () => {
    const html = render(0);
    expect(offset(html)).toBeCloseTo(circumference(html), 3);
  });

  it('draws half the ring at 0.5', () => {
    const html = render(0.5);
    expect(offset(html)).toBeCloseTo(circumference(html) / 2, 3);
  });

  it('draws the full ring at 1', () => {
    expect(Math.abs(offset(render(1)))).toBeCloseTo(0, 3);
  });

  // A ring cannot be drawn past empty or past full.
  it.each([-1, 2, Number.NaN])('keeps the arc between empty and full for %s', (value) => {
    const html = render(value);
    expect(offset(html)).toBeGreaterThanOrEqual(-1e-6);
    expect(offset(html)).toBeLessThanOrEqual(circumference(html) + 1e-6);
  });
});

// WAI-ARIA 1.2 `progressbar` role and WCAG 2.2 SC 4.1.2 Name, Role, Value: the ring announces its
// value to VoiceOver; aria-valuenow must lie between aria-valuemin and aria-valuemax.
describe('ProgressRing accessibility', () => {
  it('is a progressbar from 0 to 100', () => {
    const html = render(0.5);
    expect(attr(html, 'role')).toBe('progressbar');
    expect(attr(html, 'aria-valuemin')).toBe('0');
    expect(attr(html, 'aria-valuemax')).toBe('100');
  });

  it.each([
    [0, '0'],
    [0.5, '50'],
    [1, '100'],
    [-1, '0'],
    [2, '100'],
  ])('announces %s as %s', (value, now) => {
    expect(attr(render(value), 'aria-valuenow')).toBe(now);
  });

  it('announces a number within 0..100 for NaN', () => {
    const now = Number(attr(render(Number.NaN), 'aria-valuenow'));
    expect(Number.isFinite(now)).toBe(true);
    expect(now).toBeGreaterThanOrEqual(0);
    expect(now).toBeLessThanOrEqual(100);
  });
});

describe('ProgressRing label', () => {
  // request.md:67 "a reusable progress ring": callers put their own text in the middle.
  it('shows the label it is given', () => {
    expect(render(0.6, '3 of 5')).toContain('3 of 5');
  });
});
