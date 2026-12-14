import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { palette } from '../design/tokens';
import { parse, splitReducedMotion, values } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, shown, stylesheets } from './fixtures';
import type { MatchStep } from './matching';
import { Round, RoundView } from './Round';
import type { Session } from './session';
import { buttons, text } from './testVnodes';

// Acceptance, plan.md Step 1 (header: close and progress), plan.md:13-19.
// request.md:71 "motion: ... progress during a round"; request.md:81 "Animate only transform and
// opacity ... Respect Reduce Motion everywhere"; request.md:82 "accessibility (... VoiceOver
// labels, contrast)"; request.md:98 "round shell (close, animated progress bar ...)", "progress bar
// via scaleX".

const DAY_KEY = '2026-03-10';
const card = (key: string): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(card);
const session = (...items: [StoredCard, boolean][]): Session => ({
  pending: items.map(([c, reask]) => ({ card: c, reask })),
  missed: 0,
});
// Four distinct backs: enough for multiple choice.
const POOL = ['back-a', 'back-b', 'back-c', 'back-d'];
const BOARD: MatchStep = { board: ['a', 'b', 'c', 'd'], matched: [] };

type Props = Parameters<typeof RoundView>[0];
type Extra = Partial<Props> & { total?: number };
const props = (overrides: Extra): Props =>
  ({
    session: session([A, false], [B, false], [C, false]),
    total: 3,
    started: { at: 0, cards: 0 },
    dayKey: DAY_KEY,
    pool: POOL,
    game: 'choice',
    step: { revealed: false, shownAt: 0 },
    onReveal: () => {},
    onPick: () => {},
    onSubmit: () => {},
    onAnswer: () => {},
    onGrade: () => {},
    onExit: () => {},
    ...overrides,
  }) as Props;
const html = (o: Extra) => renderToString(<RoundView {...props(o)} />);
const matching = (step = BOARD) => ({
  step,
  cards: [A, B, C, D],
  onTap: () => {},
  onNext: () => {},
  nextLabel: 'Next board',
});

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const openTag = (markup: string) => markup.match(/^<[^>]*>/)?.[0] ?? '';
const one = (markup: string, cls: string) => {
  const found = elements(markup, cls);
  expect(found, `one .${cls}`).toHaveLength(1);
  return found[0];
};
const progressbar = (markup: string) => openTag(one(markup, 'round-progress'));
const fill = (markup: string) => openTag(one(markup, 'round-progress__fill'));

describe('round header (plan.md:14)', () => {
  // plan.md:14 "while a question is showing ... div.round-head at the top"
  it.each<[string, Extra]>([
    ['choice', { game: 'choice' }],
    ['typing', { game: 'typing' }],
    ['flip', { game: 'flip' }],
    ['matching board', { game: 'matching', matching: matching() }],
  ])('shows div.round-head on a %s question, before the question', (_, o) => {
    const page = html(o);
    expect(one(page, 'round-head')).toMatch(/^<div\b/);
    expect(page.indexOf('class="round-head')).toBeLessThan(page.indexOf('front-a'));
  });

  // plan.md:3 "Round done screen unchanged"; plan.md:14 header only "while a question is showing"
  it('has no header on Round done', () => {
    const page = html({ session: { pending: [], missed: 0 } });
    expect(shown(page)).toContain('Round done');
    expect(elements(page, 'round-head')).toHaveLength(0);
    expect(page).not.toContain('round-progress');
  });

  // plan.md:15 "The 'N left' line stays as is (data-focus="screen", muted) below the bar"
  it('keeps the "N left" line, below the bar', () => {
    const page = html({});
    expect(page).toMatch(/<p class="muted" data-focus="screen"[^>]*>3 left<\/p>/);
    expect(page.indexOf('round-progress')).toBeGreaterThan(-1);
    expect(page.indexOf('round-progress')).toBeLessThan(page.indexOf('3 left'));
  });
});

describe('progress bar aria (plan.md:14, :16, :19)', () => {
  // plan.md:14 role="progressbar", aria-label "N of M done", valuemin 0, valuemax M, valuenow N;
  // plan.md:6/:19 done = total − distinct keys pending (a re-ask doesn't move the bar back)
  it.each<[string, Session, number, string, string]>([
    ['a fresh round', session([A, false], [B, false], [C, false]), 3, '0', '3'],
    ['one answered', session([B, false], [C, false]), 3, '1', '3'],
    ['a re-ask pending', session([B, false], [A, true]), 2, '0', '2'],
  ])('%s', (_, s, total, now, max) => {
    const tag = progressbar(html({ session: s, total }));
    expect(attr(tag, 'role')).toBe('progressbar');
    expect(attr(tag, 'aria-label')).toBe('Round progress');
    expect(attr(tag, 'aria-valuetext')).toBe(`${now} of ${max} done`);
    expect(attr(tag, 'aria-valuemin')).toBe('0');
    expect(attr(tag, 'aria-valuemax')).toBe(max);
    expect(attr(tag, 'aria-valuenow')).toBe(now);
  });

  // plan.md:16 "Round passes live.length" as total
  it('Round passes the live card count as the total', () => {
    const day: DayRecord = {
      ...{ day: DAY_KEY, reviews: ['a', 'b'], newCards: [] },
      answered: { a: 'right' },
    };
    const page = renderToString(
      <Round day={day} live={[A, B]} pool={POOL} game="choice" onExit={() => {}} />,
    );
    expect(attr(progressbar(page), 'aria-valuetext')).toBe('1 of 2 done');
  });
});

describe('progress fill (plan.md:14, :19)', () => {
  // plan.md:19 "fill scale 0, 0.5 ... (as scaleX(0), scaleX(0.5) ...)"
  it.each<[string, string, Session, number]>([
    ['none done', 'scaleX(0)', session([A, false], [B, false]), 2],
    ['half done', 'scaleX(0.5)', session([B, false]), 2],
    ['half done, a re-ask pending', 'scaleX(0.5)', session([B, false], [B, true]), 2],
  ])('%s: %s', (_, want, s, total) => {
    const style = (attr(fill(html({ session: s, total })), 'style') ?? '').replace(/\s+/g, '');
    expect(style).toMatch(new RegExp(`(^|;)transform:${want.replace(/[().]/g, '\\$&')}(;|$)`));
  });

  // plan.md:14 class round-progress__fill--{game}; "Flip-at-end of a matching round uses the
  // round's game (matching)"
  it.each<[string, string, Extra]>([
    ['choice', 'choice', { game: 'choice' }],
    ['typing', 'typing', { game: 'typing' }],
    ['flip', 'flip', { game: 'flip' }],
    ['matching board', 'matching', { game: 'matching', matching: matching() }],
    ['matching round, flip cards at the end', 'matching', { game: 'matching' }],
  ])('%s: fill class --%s', (_, g, o) => {
    expect(attr(fill(html(o)), 'class')?.split(/\s+/)).toContain(`round-progress__fill--${g}`);
  });
});

describe('close button (plan.md:14)', () => {
  const close = (onExit = () => {}) => {
    const found = buttons(RoundView(props({ onExit }))).filter((b) =>
      String((b.props as { class?: string }).class ?? '')
        .split(/\s+/)
        .includes('btn--close'),
    );
    expect(found, 'one button.btn--close').toHaveLength(1);
    return found[0];
  };

  // plan.md:14 "<Icon name="x"/> and <span class="visually-hidden">Stop</span> (VoiceOver: Stop)"
  it('names itself "Stop" with visually hidden text', () => {
    expect(text(close())).toContain('Stop');
    expect(one(html({}), 'btn--close')).toMatch(/<span class="visually-hidden">Stop<\/span>/);
  });

  // plan.md:9, :19 "close calls onExit"
  it('calls onExit', () => {
    const onExit = vi.fn();
    close(onExit).props.onClick?.();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  // plan.md:14 "replace the bottom ghost Stop"
  it('replaces the bottom ghost Stop button', () => {
    expect(html({})).not.toMatch(/btn--ghost[^>]*>\s*Stop\s*</);
  });
});

describe('progress bar CSS (plan.md:17)', () => {
  const { outside, reduced } = splitReducedMotion(stylesheets());
  const rules = parse(outside);
  const last = (sel: string, prop: string) => values(rules, sel, prop).at(-1);

  // plan.md:17 track var(--color-track), height 12px, overflow hidden
  it('.round-progress is a 12px track in the ring track colour', () => {
    const bg = last('.round-progress', 'background') ?? last('.round-progress', 'background-color');
    expect(bg).toBe('var(--color-track)');
    expect(last('.round-progress', 'height')).toBe('12px');
    expect(last('.round-progress', 'overflow')).toBe('hidden');
  });

  // plan.md:17 fill "transform-origin: left; transition: transform ..."; request.md:81
  it('the fill grows from the left and transitions only transform', () => {
    expect(last('.round-progress__fill', 'transform-origin')).toMatch(/^left\b/);
    const transitions = values(rules, '.round-progress__fill', 'transition');
    expect(transitions.length).toBeGreaterThan(0);
    const props = transitions.flatMap((t) =>
      t.split(/,(?![^(]*\))/).map((seg) => seg.trim().split(/\s+/)[0]),
    );
    expect(new Set(props)).toEqual(new Set(['transform']));
  });

  // plan.md:17 "under Reduce Motion transition: none"; request.md:81
  it('Reduce Motion removes the fill transition', () => {
    expect(values(parse(reduced), '.round-progress__fill', 'transition')).toContain('none');
  });
});

describe('fill contrast on the track (plan.md:14, :19)', () => {
  // plan.md:19 "each game's bar fill vs track ≥3:1 in both themes ... the fill per game is read
  // from app.css"; WCAG 1.4.11 non-text 3:1 (request.md:82 contrast)
  const NON_TEXT_MIN = 3;
  const rules = parse(splitReducedMotion(stylesheets()).outside);
  const camel = (kebab: string) => kebab.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  const fillToken = (game: string) => {
    const sel = `.round-progress__fill--${game}`;
    const bg =
      values(rules, sel, 'background').at(-1) ?? values(rules, sel, 'background-color').at(-1);
    const name = bg?.match(/^var\(--color-([\w-]+)\)$/)?.[1];
    expect(name, `${sel} background is a colour token`).toBeDefined();
    return camel(name as string);
  };
  const cases = (['light', 'dark'] as const).flatMap((theme) =>
    ['choice', 'typing', 'matching', 'flip'].map((game) => [theme, game] as const),
  );

  it.each(cases)('%s: the %s fill is at least 3:1 on the track', (theme, game) => {
    const colours = palette[theme] as Record<string, string>;
    const fillColour = colours[fillToken(game)];
    expect(fillColour).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrast(fillColour, colours.track)).toBeGreaterThanOrEqual(NON_TEXT_MIN);
  });

  // plan.md:14 flip "its fill uses var(--color-progress)"
  it('flip uses the progress token', () => {
    expect(fillToken('flip')).toBe('progress');
  });
});
