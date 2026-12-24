import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import { LEVEL_NAMES } from '../schedule/stage';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { AnswerPanel } from './AnswerPanel';
import { questionFor } from './choice';
import { RoundView, submitAnswer, type Step } from './Round';
import { withEditedCard, type Session } from './session';

// Acceptance, plan.md step 2 ("Answer panel chip"). request.md:84 "a chip in the answer panel
// ("Build → Recall · +1 step") when an answer raises the word's best level; nothing on a drop or
// in practice". plan.md Decisions: AnswerPanel `levelUp?: {from, to}` renders id `answer-level`,
// "+N steps" when it jumps; the arrow is aria-hidden with a visually-hidden " to "; Next's
// aria-describedby becomes "answer-status answer-level" when the chip shows; RoundView passes
// levelUp = levelRise(head.card, answered, step.answeredAt) only when !practice && !head.reask;
// C3: chip and record use one answer time, so they agree.
//
// Expected levels were probed with bestAfter in a scratch copy at base c1ae70c: new card
// recognised → 2, right → 3, typo → 2; GAP4 (4 d gap, stability 2, Build) recognised → 4;
// STRADDLE (2 d gap, stability 2.5, due 1 h before the answer) recognised 2 s before UTC midnight
// → 3, but 2 s after it → 4 (ts-fsrs counts days on UTC dates).
const DAY = 86_400_000;
const AT = Date.UTC(2026, 11, 22, 3);
const DAY_KEY = '2026-12-22';
const MIDNIGHT = Date.UTC(2026, 11, 23);
const sched = (days: number, stability: number, due = AT): Schedule => ({
  ...{ due, lastReview: due - days * DAY, stability, difficulty: 5, reps: 3, lapses: 0 },
});
const GAP4 = sched(4, 2);
const STRADDLE = sched(2, 2.5, MIDNIGHT - 2000 - 3_600_000);
const card = (extra: Partial<StoredCard> & { best?: number } = {}): StoredCard =>
  ({
    ...{ key: 'front:gato', front: 'gato', back: 'cat', tags: [], archived: false },
    ...{ createdAt: 1 },
    ...extra,
  }) as StoredCard;
const POOL = ['cat', 'dog', 'owl', 'fox', 'cow'];
const noop = () => {};

type Answer = { pick: boolean } | { typed: { text: string; result: 'right' | 'typo' | 'wrong' } };
/** RoundView on one card, answered at `at`: a choice pick (right or wrong) or a typed answer. */
const roundHtml = (
  c: StoredCard,
  answer: Answer,
  { reask = false, practice = false, at = AT, dayKey = DAY_KEY } = {},
) => {
  const session: Session = { pending: [{ card: c, reask }], missed: 0 };
  let step: Step;
  if ('pick' in answer) {
    const question = questionFor(c, POOL, `${dayKey}|${c.key}`, reask);
    if (question.kind !== 'choice') throw new Error('fixture should play multiple choice');
    const index = answer.pick ? question.answer : (question.answer + 1) % question.options.length;
    step = { revealed: false, pick: { index, right: answer.pick }, answeredAt: at };
  } else {
    step = { revealed: false, typed: answer.typed, answeredAt: at };
  }
  return renderToString(
    <RoundView
      {...{ session, total: 1, started: { at: 0, cards: 1 }, dayKey, pool: POOL }}
      {...{ game: 'pick' in answer ? 'choice' : 'typing', practice, step }}
      {...{
        onReveal: noop,
        onPick: noop,
        onSubmit: noop,
        onPlace: noop,
        onRemove: noop,
        onCheck: noop,
        onAnswer: noop,
        onGrade: noop,
      }}
      onExit={noop}
    />,
  );
};

/** The balanced element whose open tag matches `open` (one capture: the tag name), from `from`. */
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
const byId = (markup: string, id: string) => {
  const span = balancedAt(markup, new RegExp(`<(\\w+)\\b[^>]*\\bid="${id}"[^>]*>`));
  return span ? markup.slice(...span) : undefined;
};
const without = (markup: string, open: RegExp) => {
  let out = markup;
  for (let span = balancedAt(out, open); span; span = balancedAt(out, open)) {
    out = out.slice(0, span[0]) + out.slice(span[1]);
  }
  return out;
};
const flat = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** What a sighted reader sees: visually-hidden text left out. */
const visible = (markup: string) =>
  flat(without(markup, /<(\w+)\b[^>]*\bclass="(?:[^"]*\s)?visually-hidden(?:\s[^"]*)?"[^>]*>/));
/** What VoiceOver reads: aria-hidden parts left out. */
const spoken = (markup: string) => flat(without(markup, /<(\w+)\b[^>]*\baria-hidden="true"[^>]*>/));
const chip = (markup: string) => byId(markup, 'answer-level');
const nextDescribedBy = (markup: string) =>
  /<button\b[^>]*\baria-describedby="([^"]*)"[^>]*>\s*Next\s*<\/button>/
    .exec(markup)?.[1]
    .split(/\s+/) ?? [];
const chipShows = (markup: string, from: string, to: string, steps: string) => {
  const found = chip(markup);
  expect(found, 'an element with id="answer-level"').toBeDefined();
  const arrow = new RegExp(`^${from}\\s*→\\s*${to}\\s*·\\s*\\${steps}$`);
  expect(visible(found ?? '')).toMatch(arrow);
};

describe('AnswerPanel levelUp (plan step 2)', () => {
  const panel = (levelUp?: { from: 1 | 2 | 3 | 4 | 5; to: 1 | 2 | 3 | 4 | 5 }) =>
    renderToString(
      <AnswerPanel
        result={{ tone: 'right', status: 'Correct!' }}
        onNext={noop}
        levelUp={levelUp}
      />,
    );

  // request.md:84 literal "Build → Recall · +1 step"
  it('shows "Build → Recall · +1 step" for a one-level rise', () => {
    chipShows(panel({ from: 3, to: 4 }), 'Build', 'Recall', '+1 step');
  });

  // plan: "+N steps when it jumps, e.g. a right first answer Meet → Build is +2"
  it('says "+2 steps" (plural) for Meet → Build', () => {
    chipShows(panel({ from: 1, to: 3 }), 'Meet', 'Build', '+2 steps');
  });

  // plan: arrow aria-hidden + visually-hidden " to " → VoiceOver "Build to Recall, +1 step"
  it('reads "Build to Recall" then "+1 step" to VoiceOver, without the arrow', () => {
    const said = spoken(chip(panel({ from: 3, to: 4 })) ?? '');
    expect(said).toMatch(/^Build to Recall\W+\+1 step\W*$/);
    expect(said).not.toContain('→');
  });

  // plan R1 C2: Next's aria-describedby becomes "answer-status answer-level" when the chip shows
  it("adds answer-level to Next's description when it shows, and only then", () => {
    expect(nextDescribedBy(panel({ from: 3, to: 4 }))).toEqual(['answer-status', 'answer-level']);
    expect(nextDescribedBy(panel())).toEqual(['answer-status']);
    expect(chip(panel())).toBeUndefined();
  });

  it('each level chip in it is a LevelChip of that level', () => {
    const found = chip(panel({ from: 3, to: 4 })) ?? '';
    expect(found).toMatch(/class="[^"]*\blevel-chip--build\b/);
    expect(found).toMatch(/class="[^"]*\blevel-chip--recall\b/);
  });
});

describe('RoundView shows the chip when an answer raises the best level (plan step 2)', () => {
  // plan step 2 test list: "a choice pick on a new word → Meet → Recognise · +1 step"
  it('a right pick on a new word: Meet → Recognise · +1 step', () => {
    chipShows(roundHtml(card(), { pick: true }), 'Meet', 'Recognise', '+1 step');
  });

  // plan step 2: "a choice pick on a Build card with a 4-day gap → Build → Recall · +1 step"
  it('a right pick on a 4-day Build card: Build → Recall · +1 step', () => {
    const html = roundHtml(card({ schedule: GAP4 }), { pick: true });
    chipShows(html, 'Build', 'Recall', '+1 step');
    expect(nextDescribedBy(html)).toContain('answer-level');
  });

  // plan step 2: "a typo (right tone) still shows its chip"
  it('a typo on a new word still shows Meet → Recognise · +1 step', () => {
    const html = roundHtml(card(), { typed: { text: 'caat', result: 'typo' } });
    chipShows(html, 'Meet', 'Recognise', '+1 step');
  });

  // plan: "a right first answer Meet → Build is +2"; levelRise "new card typed right 1 → 3"
  it('a typed right answer on a new word: Meet → Build · +2 steps', () => {
    const html = roundHtml(card(), { typed: { text: 'cat', result: 'right' } });
    chipShows(html, 'Meet', 'Build', '+2 steps');
  });
});

describe('RoundView shows no chip (plan step 2; request.md:84 "nothing on a drop or in practice")', () => {
  const cases: [string, () => string][] = [
    ['a wrong pick', () => roundHtml(card({ schedule: GAP4 }), { pick: false })],
    ['a wrong typed answer', () => roundHtml(card(), { typed: { text: 'dog', result: 'wrong' } })],
    ['a re-ask answered right', () => roundHtml(card(), { pick: true }, { reask: true })],
    ['practice answered right', () => roundHtml(card(), { pick: true }, { practice: true })],
    [
      'a stored best above what the answer reaches',
      () => roundHtml(card({ schedule: GAP4, best: 5 }), { pick: true }),
    ],
  ];
  it.each(cases)('%s', (_, html) => {
    const markup = html();
    expect(markup, 'the answer panel is showing').toContain('id="answer-status"');
    expect(chip(markup)).toBeUndefined();
    expect(nextDescribedBy(markup)).toEqual(['answer-status']);
  });
});

describe('The chip agrees with what is stored (plan step 2 end to end; C3)', () => {
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  const storedBest = async (key: string) =>
    ((await (await getDb()).get('cards', key)) as (StoredCard & { best?: number }) | undefined)
      ?.best;
  const seed = async (c: StoredCard) => {
    const db = await getDb();
    await db.put('cards', c);
    const day: DayRecord = { day: DAY_KEY, reviews: [c.key], newCards: [], answered: {} };
    await db.put('days', day);
  };
  /** The level name the chip says the word reaches. */
  const chipTo = (markup: string) => {
    const said = spoken(chip(markup) ?? '');
    const to = / to (\w+)/.exec(said)?.[1];
    return LEVEL_NAMES.indexOf(to as (typeof LEVEL_NAMES)[number]) + 1;
  };

  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    await closeShared();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  // plan step 2: "the chip's "to" level equals the stored card's best after Next"
  it('after Next, the stored best is the chip\'s "to" level (Build → Recall)', async () => {
    const c = card({ schedule: GAP4 });
    await seed(c);
    const to = chipTo(roundHtml(c, { pick: true }));
    expect(to).toBe(4);
    const session: Session = { pending: [{ card: c, reask: false }], missed: 0 };
    expect((await submitAnswer(session, 'recognised', DAY_KEY, AT)).error).toBeUndefined();
    expect(await storedBest(c.key)).toBe(to);
  });

  // plan step 2: "... and after Edit word" (the edit keeps the key: back only)
  it('after Edit word, the stored best is the chip\'s "to" level', async () => {
    const c = card({ schedule: GAP4 });
    await seed(c);
    const to = chipTo(roundHtml(c, { pick: true }));
    expect(to).toBe(4);
    const saved = await saveWord({ front: 'gato', back: 'cat (m.)' }, AT, c.key);
    if (!saved.ok) throw new Error(`save refused: ${saved.message}`);
    const session: Session = { pending: [{ card: c, reask: false }], missed: 0 };
    const next = withEditedCard(session, saved.from ?? c.key, saved.card);
    expect((await submitAnswer(next, 'recognised', DAY_KEY, AT)).error).toBeUndefined();
    expect(await storedBest(saved.card.key)).toBe(to);
  });

  // plan R1 C1: one answer time. Answer stamped 2 s before UTC midnight, the clock 2 s after it.
  // The chip must use the step's answeredAt (Recognise → Build), not the clock (→ Recall); and
  // recording at that same time stores the chip's level.
  it('across UTC midnight, the chip uses the answer time and matches the stored best', async () => {
    const answeredAt = MIDNIGHT - 2000;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MIDNIGHT + 2000);
    const c = card({ schedule: STRADDLE });
    await seed(c);
    const html = roundHtml(c, { pick: true }, { at: answeredAt });
    chipShows(html, 'Recognise', 'Build', '+1 step');
    const session: Session = { pending: [{ card: c, reask: false }], missed: 0 };
    expect((await submitAnswer(session, 'recognised', DAY_KEY, answeredAt)).error).toBeUndefined();
    expect(await storedBest(c.key)).toBe(chipTo(html));
  });
});
