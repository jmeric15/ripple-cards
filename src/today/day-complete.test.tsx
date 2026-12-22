import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md:53-75 (Step 3). Request: audit item 14 "the ring fills, a glow fades in
// (opacity only), Pip jumps, confetti bursts from the ring, and the streak ticks up"
// (request.md:131); "'Day complete!' sits ... with no visual weight" (request.md:132).
type Ready = Extract<TodayState, { status: 'ready' }>;
const CARDS = deck(9);
const COMPLETE: Ready = { ...(ready(CARDS, keys(9)) as Ready), streak: 5 };
const OPEN: Ready = { ...(ready(CARDS, keys(4)) as Ready), streak: 5 };
const html = (state: Ready | undefined, extra: { celebrate?: boolean; previous?: Ready } = {}) =>
  renderToString(<TodayView {...props(state as TodayState)} {...extra} />);
const ring = (page: string) => elements(page, 'today-hero__ring');
const rules = parse(stylesheets());
const valuesOn = (part: string, property: string) =>
  decls(rules, (s) => s.includes(part))
    .filter(([p]) => p === property || (property === 'animation' && p === 'animation-delay'))
    .map(([, v]) => v);

describe('"Day complete!" heading (plan.md:54-55)', () => {
  it('is h2.today-complete on a complete day only', () => {
    const heading = /<h2\b[^>]*class="[^"]*\btoday-complete\b[^>]*>\s*Day complete!\s*<\/h2>/;
    expect(html(COMPLETE)).toMatch(heading);
    expect(html(OPEN)).not.toContain('today-complete');
  });

  // plan.md:54 "--text-2xl, 800, success colour"; 6.6a: it leads the card's text column, so start.
  it('is styled as the moment: 2xl, 800, success colour, at the start of the card text', () => {
    const d = new Map(decls(rules, (s) => s === '.today-complete'));
    expect(d.get('font-size')).toMatch(/var\(--text-2xl\)/);
    expect(d.get('font-weight')).toBe('800');
    expect(d.get('color')).toMatch(/success/);
    expect(d.get('text-align')).toBe('start');
  });
});

describe('the ring wrapper and glow (plan.md:56-63)', () => {
  // plan.md:56-57 "ALWAYS wrapped in div.today-hero__ring (... also while incomplete and while
  // reloading, so the ring never remounts)"
  it.each([
    ['complete', () => html(COMPLETE)],
    ['incomplete', () => html(OPEN)],
    ['reloading', () => html(undefined, { previous: OPEN })],
  ])('%s: div.today-hero__ring holds the progress ring', (_, render) => {
    const page = render();
    expect(ring(page)).toHaveLength(1);
    expect(ring(page)[0]).toMatch(/^<div\b/);
    expect(ring(page)[0]).toContain('role="progressbar"');
  });

  // 6.6a: the band wraps the ring in every one of these states too, so it never remounts either.
  it.each([
    ['complete', () => html(COMPLETE)],
    ['incomplete', () => html(OPEN)],
    ['reloading', () => html(undefined, { previous: OPEN })],
  ])('%s: the ring sits in .today-band', (_, render) => {
    const band = elements(render(), 'today-band');
    expect(band).toHaveLength(1);
    expect(band[0]).toContain('today-hero__ring');
  });

  // plan.md:58-59 "before the ring in the DOM, a glow span.today-hero__glow (aria-hidden,
  // absolute) appears only on a complete day"
  it.each([
    ['complete', COMPLETE, false, true],
    ['complete, celebrating', COMPLETE, true, true],
    ['incomplete', OPEN, false, false],
  ] as const)('%s: the glow is shown (or not)', (_, state, celebrate, glows) => {
    const inner = ring(html(state, { celebrate }))[0] ?? '';
    const glow = /<span\b[^>]*class="[^"]*\btoday-hero__glow\b[^"]*"[^>]*>/.exec(inner);
    expect(Boolean(glow)).toBe(glows);
    if (!glow) return;
    expect(glow[0]).toContain('aria-hidden="true"');
    expect(glow.index).toBeLessThan(inner.indexOf('role="progressbar"'));
  });

  // plan.md:59-62 a radial-gradient halo; "fades in after the ring's fill (animation-delay
  // var(--motion-slow)"
  it('is a radial gradient that fades in after --motion-slow', () => {
    expect(valuesOn('today-hero__glow', 'background').join(' ')).toMatch(/radial-gradient/);
    expect(valuesOn('today-hero__glow', 'animation').join(' ')).toMatch(/var\(--motion-slow\)/);
    expect(valuesOn('.today-hero__ring', 'position')).toContain('relative');
  });
});

describe('confetti bursts from the ring (plan.md:64-71)', () => {
  const pieces = (page: string) => [...page.matchAll(/<span\b[^>]*--dx[^>]*>/g)].map(([s]) => s);

  // plan.md:64-65 "Confetti moves ... into .today-hero__ring, rendered when complete && celebrate"
  it.each([
    ['complete, celebrating', COMPLETE, true, 1],
    ['complete, not celebrating', COMPLETE, false, 0],
    ['incomplete, celebrate flag', OPEN, true, 0],
  ] as const)(
    '%s: confetti only inside the ring when celebrating',
    (_, state, celebrate, count) => {
      const page = html(state, { celebrate });
      expect(elements(page, 'confetti')).toHaveLength(count);
      expect(elements(ring(page)[0] ?? '', 'confetti')).toHaveLength(count);
    },
  );

  // plan.md:67-70 "deterministic --dx/--dy (angle from its index, radius 84–132px, dx × 0.6)";
  // "Same 24 pieces"
  it('gives 24 pieces a --dx/--dy on an 84–132px radius, dx scaled by 0.6', () => {
    const page = html(COMPLETE, { celebrate: true });
    const found = pieces(page);
    expect(found).toHaveLength(24);
    expect(pieces(html(COMPLETE, { celebrate: true }))).toEqual(found);
    for (const piece of found) {
      const dx = Number(/--dx:\s*(-?[\d.]+)/.exec(piece)?.[1]);
      const dy = Number(/--dy:\s*(-?[\d.]+)/.exec(piece)?.[1]);
      const radius = Math.hypot(dx / 0.6, dy);
      expect(radius).toBeGreaterThanOrEqual(83.5);
      expect(radius).toBeLessThanOrEqual(132.5);
    }
  });

  // plan.md:66-69 delay calc(var(--motion-slow) + var(--delay)); keyframes translate by --dx/--dy
  it('waits for the ring, then translates each piece by --dx/--dy', () => {
    const delays = valuesOn('confetti', 'animation').join(' ');
    expect(delays).toMatch(/calc\(\s*var\(--motion-slow\)\s*\+\s*var\(--delay\)\s*\)/);
    expect(stylesheets()).toMatch(/translate\w*\([^;]*var\(--dx\)[^;]*var\(--dy\)/);
  });

  // plan.md:71 "The root {celebrate && <Confetti/>} goes"
  it('TodayScreen no longer renders Confetti at its root', async () => {
    const { readFileSync } = (await import('node:fs' as string)) as {
      readFileSync: (path: URL, encoding: 'utf8') => string;
    };
    const source = readFileSync(new URL('./TodayScreen.tsx', import.meta.url), 'utf8');
    expect(source.slice(source.indexOf('export function TodayScreen('))).not.toContain('<Confetti');
  });
});

describe('the streak ticks up (plan.md:72-74)', () => {
  const streak = (page: string) => elements(page, 'today-streak')[0] ?? '';

  it('celebrating a complete day: the number pops in a span.today-streak__count', () => {
    const line = streak(html(COMPLETE, { celebrate: true }));
    const count = elements(line, 'today-streak__count');
    expect(count).toHaveLength(1);
    expect(count[0]).toMatch(/class="[^"]*\bmotion-pop\b/);
    expect(shown(count[0])).toBe('5');
    expect(line.replace(/<[^>]*>/g, '')).toBe('🔥 5-day streak'); // plan.md:74 text unchanged
  });

  it('without celebrate: no pop', () => {
    expect(streak(html(COMPLETE))).not.toContain('motion-pop');
  });

  // plan.md:73 "display inline-block, else a transform does nothing on an inline box"
  it('the count is inline-block', () => {
    expect(valuesOn('today-streak__count', 'display')).toContain('inline-block');
  });
});
