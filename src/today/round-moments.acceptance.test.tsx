import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { parse, keyframes, splitReducedMotion, type Rule } from '../design/testReading';
import { palette } from '../design/tokens';
import { tokensToCss } from '../design/tokensToCss';
import { LevelChip } from '../progress/LevelChip';
import { localDayKey } from '../schedule/day';
import type { Level } from '../schedule/stage';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements } from './fixtures';
import { addRise, RoundDone, submitAnswer } from './Round';
import type { Session } from './session';

// Acceptance, plan.md Step 2 "Round done summary + stop moment" + "Changes after plan review r1"
// (C1 addRise, C2 one Pip, C3 goldSoft, N1 plain numbers, N2 stepCount). request.md:68–70 "Round
// summary adds 'N words levelled up · +M steps' with word chips. If the round's answers crossed a
// stop (steps at round start < stop ≤ steps now), a 'You reached Brook' card with Pip cheering and a
// gold glow (Reduce Motion: still)"; request.md:79 N3 "any glow is an opacity layer".
// Stops by hand: Drop 20, Puddle 60, Stream 120, Brook 200, Pond 300, …, Ocean 1050, Ocean 2 1200,
// Ocean 3 1350. Steps gained = Σ (to − from).
type Rise = { word: string; from: Level; to: Level };
const NOW = Date.UTC(2026, 2, 10, 9);
afterEach(() => vi.useRealTimers());

const render = (rises: Rise[], stepsAtStart: number, cards = Math.max(rises.length, 1)) => {
  vi.useFakeTimers({ now: NOW });
  return renderToString(
    <RoundDone
      {...{ cards, missed: 0, startedAt: NOW - 60_000, onExit: () => {} }}
      {...({ rises, stepsAtStart } as object)}
    />,
  );
};
const renderPractice = () => {
  vi.useFakeTimers({ now: NOW });
  return renderToString(
    <RoundDone
      {...{ cards: 6, missed: 0, startedAt: NOW, onExit: () => {}, unit: ['answer', 'answers'] }}
      {...({ rises: [], stepsAtStart: 19 } as object)}
    />,
  );
};

/** The balanced element whose open tag matches `open` (one capture: the tag name). */
const balancedAt = (markup: string, open: RegExp): [number, number] | undefined => {
  const m = open.exec(markup);
  if (!m) return undefined;
  if (m[0].endsWith('/>')) return [m.index, m.index + m[0].length];
  const re = new RegExp(`<${m[1]}\\b[^>]*>|</${m[1]}>`, 'g');
  re.lastIndex = m.index + m[0].length;
  let depth = 1;
  let end = re.lastIndex;
  for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
    if (!t[0].endsWith('/>')) depth += t[0].startsWith('</') ? -1 : 1;
    end = re.lastIndex;
  }
  return [m.index, end];
};
const without = (markup: string, open: RegExp) => {
  let out = markup;
  for (let span = balancedAt(out, open); span; span = balancedAt(out, open)) {
    out = out.slice(0, span[0]) + out.slice(span[1]);
  }
  return out;
};
/** What a sighted reader sees: tags and visually-hidden text left out. */
const visible = (markup: string) =>
  without(markup, /<(\w+)\b[^>]*\bclass="(?:[^"]*\s)?visually-hidden(?:\s[^"]*)?"[^>]*>/)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,])/g, '$1')
    .trim();
const one = (page: string, cls: string) => {
  const found = elements(page, cls);
  expect(found).toHaveLength(1);
  return found[0];
};
const chips = (box: string) => elements(box, 'level-chip').map(visible);
const pips = (page: string) => page.match(/aria-label="Pip the brain, /g)?.length ?? 0;

// 18 at the start; gato 1 → 3 (+2) and perro 1 → 2 (+1): 21, so Drop (20) is crossed.
const TWO: Rise[] = [
  { word: 'gato', from: 1, to: 3 },
  { word: 'perro', from: 1, to: 2 },
];

describe('addRise (R1 C1): pure, one rise added, nothing for none', () => {
  const a: Rise = { word: 'gato', from: 1, to: 3 };
  const b: Rise = { word: 'el puente', from: 3, to: 4 };

  it('adds a rise to the end', () => {
    expect(addRise([], a)).toEqual([a]);
    expect(addRise([a], b)).toEqual([a, b]);
  });

  it('adds nothing for no rise', () => {
    expect(addRise([], undefined)).toEqual([]);
    expect(addRise([a], undefined)).toEqual([a]);
  });

  it("doesn't change the list it was given", () => {
    const before = Object.freeze([a]) as Rise[];
    expect(addRise(before, b)).toEqual([a, b]);
    expect(before).toEqual([a]);
  });
});

describe('LevelChip with a word (plan Decisions: "el puente · Recall")', () => {
  it('shows the dot, the word and the level, in the level’s class', () => {
    const html = renderToString(
      <LevelChip {...({ level: 4, word: 'el puente' } as { level: Level })} />,
    );
    expect(html).toMatch(/class="level-chip level-chip--recall"/);
    expect(html).toContain('level-chip__dot');
    expect(visible(html)).toBe('el puente · Recall');
  });

  it('without a word is unchanged: the level name alone', () => {
    expect(visible(renderToString(<LevelChip level={2} />))).toBe('Recognise');
  });
});

describe('Round done: words levelled up (request.md:68)', () => {
  it('"2 words levelled up · +3 steps" with a chip per word', () => {
    // M7 T2.3a: the count moved to the round's "words levelled up" tile; the box keeps the steps.
    const page = render(TWO, 0);
    const box = one(page, 'round-levels');
    expect(visible(one(page, 'round-wins__tile--levels'))).toBe('2 words levelled up');
    expect(visible(box)).toMatch(/^\+3 steps\b/);
    expect(chips(box)).toEqual(['gato · Build', 'perro · Recognise']);
  });

  it('singular: "1 word levelled up · +1 step"', () => {
    const page = render([{ word: 'sol', from: 1, to: 2 }], 0);
    const box = one(page, 'round-levels');
    expect(visible(one(page, 'round-wins__tile--levels'))).toBe('1 word levelled up');
    expect(visible(box)).toMatch(/^\+1 step\b/);
    expect(visible(box)).not.toMatch(/\+1 steps/);
    expect(chips(box)).toEqual(['sol · Recognise']);
  });

  // 4 words, 6 steps as the mockup: 1→2, 2→4, 3→4, 2→4 = 1 + 2 + 1 + 2.
  it('sums the rises: "4 words levelled up · +6 steps"', () => {
    const rises: Rise[] = [
      { word: 'uno', from: 1, to: 2 },
      { word: 'dos', from: 2, to: 4 },
      { word: 'el puente', from: 3, to: 4 },
      { word: 'cuatro', from: 2, to: 4 },
    ];
    const page = render(rises, 100);
    const box = one(page, 'round-levels');
    expect(visible(one(page, 'round-wins__tile--levels'))).toBe('4 words levelled up');
    expect(visible(box)).toMatch(/^\+6 steps\b/);
    expect(chips(box)).toEqual([
      'uno · Recognise',
      'dos · Recall',
      'el puente · Recall',
      'cuatro · Recall',
    ]);
  });

  it('sits after the result', () => {
    const page = render(TWO, 0);
    expect(page.indexOf('round-result')).toBeGreaterThan(-1);
    expect(page.indexOf('round-levels')).toBeGreaterThan(page.indexOf('round-result'));
  });

  it('a round with no rises shows neither block, and Round done as before', () => {
    const page = render([], 18, 6);
    expect(page).not.toContain('round-levels');
    expect(page).not.toContain('stop-reached');
    expect(visible(page)).not.toMatch(/levelled up|You reached/);
    expect(pips(page)).toBe(1);
    expect(page).toMatch(/<h2\b[^>]*data-focus="done"[^>]*>\s*Round done\s*<\/h2>/);
  });

  it('a practice round (no rises) shows neither block', () => {
    const page = renderPractice();
    expect(page).not.toContain('round-levels');
    expect(page).not.toContain('stop-reached');
    expect(visible(page)).not.toMatch(/levelled up|You reached/);
  });
});

describe('Round done: a stop reached (request.md:69–70)', () => {
  it('18 + 3 steps crosses Drop: "Stop 1 · 20 steps", "You reached Drop", next Puddle', () => {
    const moment = visible(one(render(TWO, 18), 'stop-reached'));
    expect(moment).toContain('Stop 1 · 20 steps');
    expect(moment).toContain('You reached Drop');
    expect(moment).toContain('Next stop: Puddle, at 60 steps.');
  });

  // 50 + 20 × (1 → 5) = 130: Puddle (60) and Stream (120) crossed, the higher shown.
  it('two stops crossed shows the higher', () => {
    const rises = Array.from({ length: 20 }, (_, i): Rise => ({ word: `w${i}`, from: 1, to: 5 }));
    const moment = visible(one(render(rises, 50), 'stop-reached'));
    expect(moment).toContain('Stop 3 · 120 steps');
    expect(moment).toContain('You reached Stream');
    expect(moment).toContain('Next stop: Brook, at 200 steps.');
    expect(moment).not.toContain('Puddle');
  });

  // R1 N1: numbers printed plain.
  it('1199 + 1 reaches Ocean 2 (stop 11), next Ocean 3 at 1350', () => {
    const moment = visible(one(render([{ word: 'mar', from: 4, to: 5 }], 1199), 'stop-reached'));
    expect(moment).toContain('Stop 11 · 1200 steps');
    expect(moment).toContain('You reached Ocean 2');
    expect(moment).toContain('Next stop: Ocean 3, at 1350 steps.');
  });

  it('landing exactly on the start count crosses nothing: 20 + 1 after Drop', () => {
    const page = render([{ word: 'sol', from: 1, to: 2 }], 20);
    expect(page).not.toContain('stop-reached');
    expect(elements(page, 'round-levels')).toHaveLength(1);
  });

  it('19 + 1 reaches Drop (the stop itself counts)', () => {
    const page = render([{ word: 'sol', from: 1, to: 2 }], 19);
    expect(visible(one(page, 'stop-reached'))).toContain('You reached Drop');
  });

  it('sits above the summary', () => {
    const page = render(TWO, 18);
    expect(page.indexOf('stop-reached')).toBeLessThan(page.indexOf('round-result'));
    expect(page.indexOf('stop-reached')).toBeLessThan(page.indexOf('round-levels'));
  });

  // R1 C2: the moment's Pip is the one; it cheers.
  it('shows one Pip, cheering, inside the moment', () => {
    const page = render(TWO, 18);
    expect(pips(page)).toBe(1);
    expect(one(page, 'stop-reached')).toContain('aria-label="Pip the brain, cheering"');
  });

  it('focus lands on the moment heading, not on "Round done"', () => {
    const page = render(TWO, 18);
    const targets = page.match(/data-focus="done"/g) ?? [];
    expect(targets).toHaveLength(1);
    const heading = one(page, 'stop-reached').match(
      /<(h\d)\b[^>]*data-focus="done"[^>]*>[\s\S]*?<\/\1>/,
    );
    expect(heading).not.toBeNull();
    expect(visible(heading![0])).toBe('You reached Drop');
  });

  it('keeps "Back to today" as the one button', () => {
    const page = render(TWO, 18);
    expect(page.match(/<button\b/g)).toHaveLength(1);
    expect(one(page, 'round-actions')).toMatch(/Back to today/);
  });
});

// Stylesheets, read from disk (vitest stubs .css imports to '').
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = read('../app.css') + '\n' + read('../design/base.css');
const declsOf = (rule: Rule, props: string[]) =>
  [...rule.body.matchAll(/(?:^|;|\s)([\w-]+)\s*:\s*([^;]+)/g)]
    .filter(([, p]) => props.includes(p))
    .map(([, , v]) => v.trim());

describe('the moment’s glow: opacity only, still under Reduce Motion (request.md:70, N3)', () => {
  const { outside, reduced } = splitReducedMotion(CSS);
  const moving = parse(outside).filter(
    (r) =>
      r.selectors.some((s) => s.includes('stop-reached')) &&
      declsOf(r, ['animation', 'animation-name']).some((v) => v !== 'none'),
  );

  it('the moment has a glow that animates', () => {
    expect(moving.length).toBeGreaterThan(0);
  });

  it('its keyframes animate only opacity or transform', () => {
    const frames = keyframes(CSS);
    const names = moving
      .flatMap((r) => declsOf(r, ['animation', 'animation-name']))
      .flatMap((v) => v.split(/[\s,]+/))
      .filter((word) => frames.has(word));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(frames.get(name)!.filter((p) => p !== 'opacity' && p !== 'transform')).toEqual([]);
    }
  });

  it('every moving selector is turned off under Reduce Motion', () => {
    const still = parse(reduced);
    const gaps = moving
      .flatMap((r) => r.selectors.filter((s) => s.includes('stop-reached')))
      .filter(
        (selector) =>
          !still.some(
            (r) =>
              r.selectors.includes(selector) &&
              declsOf(r, ['animation', 'animation-name']).includes('none'),
          ),
      );
    expect(gaps).toEqual([]);
  });
});

describe('goldSoft tint (R1 C3)', () => {
  const soft = (theme: 'light' | 'dark') =>
    (palette[theme] as unknown as Record<string, string>).goldSoft;

  it.each([
    ['light', '#fff4d6'],
    ['dark', '#3a3014'],
  ] as const)('%s goldSoft is %s', (theme, hex) => {
    expect(soft(theme)?.toLowerCase()).toBe(hex);
  });

  it.each(['light', 'dark'] as const)('%s: body ink on goldSoft is 4.5:1 or more', (theme) => {
    expect(contrast(palette[theme].text, soft(theme))).toBeGreaterThanOrEqual(4.5);
  });

  it('is written as --color-gold-soft in both themes', () => {
    const css = tokensToCss();
    expect(css).toContain('--color-gold-soft: #fff4d6;');
    expect(css).toContain('--color-gold-soft: #3a3014;');
  });

  it('.round-levels is tinted with it', () => {
    const rules = parse(splitReducedMotion(CSS).outside).filter((r) =>
      r.selectors.includes('.round-levels'),
    );
    const bg = rules.flatMap((r) => declsOf(r, ['background', 'background-color']));
    expect(bg.some((v) => v.includes('var(--color-gold-soft)'))).toBe(true);
  });
});

describe('end to end: saves on a matching board give the rises the summary shows (plan Step 2, R1 C1)', () => {
  const TODAY = localDayKey(NOW);
  const card = (key: string, front: string): StoredCard => ({
    ...{ key, front, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  });
  const CARDS = [card('k-gato', 'el gato'), card('k-perro', 'el perro'), card('k-sol', 'el sol')];
  const DAY: DayRecord = {
    ...{ day: TODAY, reviews: [], newCards: CARDS.map((c) => c.key) },
    answered: {},
  };

  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  // Each new word answered right stores best 3 (recordAnswer-best.acceptance.test.ts), so 1 → 3.
  // 17 at the start + 2 + 2 = 21: Drop crossed. el sol is missed: no rise.
  it('two right, one wrong: "2 words levelled up · +4 steps" and "You reached Drop"', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('localStorage', undefined);
    const db = await getDb();
    for (const c of CARDS) await db.put('cards', c);
    await db.put('days', DAY);
    let session: Session = { pending: CARDS.map((c) => ({ card: c, reask: false })), missed: 0 };
    let rises: Rise[] = [];
    for (const [key, outcome] of [
      ['k-perro', 'right'],
      ['k-sol', 'wrong'],
      ['k-gato', 'right'],
    ] as const) {
      const result = await submitAnswer(session, outcome, TODAY, NOW, undefined, key);
      expect(result.error).toBeUndefined();
      session = result.session;
      rises = addRise(rises, (result as { rise?: Rise }).rise);
    }
    expect(rises).toEqual([
      { word: 'el perro', from: 1, to: 3 },
      { word: 'el gato', from: 1, to: 3 },
    ]);
    const page = render(rises, 17, 3);
    const box = one(page, 'round-levels');
    expect(visible(one(page, 'round-wins__tile--levels'))).toBe('2 words levelled up');
    expect(visible(box)).toMatch(/^\+4 steps\b/);
    expect(chips(box)).toEqual(['el perro · Build', 'el gato · Build']);
    expect(visible(one(page, 'stop-reached'))).toContain('You reached Drop');
  });
});
