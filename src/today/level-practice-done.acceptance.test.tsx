import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { decls, parse, splitReducedMotion, type Rule } from '../design/testReading';
import { elements, props, shown, stripVisuallyHidden, stylesheets, voiced } from './fixtures';
import { MORNING_DONE } from './levelFixtures';
import { AFTERNOON, ONLY_DONE, RISEN_DONE, SPLIT_DONE } from './levelFixturesMore';
import { buttons, spoken } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, level practice LP2, plan.md Step 6 "Done rows" (rounds.ts, TodayScreen.tsx, app.css):
// the rows through renderToString(<TodayView>), VoiceOver through voiced(), CSS from app.css and
// base.css. Names from plan.md :9-16 and :48-56 (TodayView's onPractiseLevel(level); a done
// review-level round's row gets `practise?: { level; words }`). Expected behaviour only from
// request.md (the user's words, the mockup's rows and the Gate answers):
// - :18-19 "A level whose round is done keeps its ✓ and 'Done · R of T right', and becomes a button
//   that opens practice." :15 "New words keeps its row exactly as now." :14-15 "Sort still shows
//   only when Recognise splits, as now." :26-27 "A practice row never gets the coral 'up next'
//   ring." :29-30 "VoiceOver reads each row as one phrase … Check designed dark mode, Reduce Motion".
// - The mockup's "later" frame (:138-148): "row('new', 'done', '5 new words', 'Done · 5 of 5
//   right')" (its Practise on New words dropped, :9-10, Gate 1 G6 :193-194), "row('recognise',
//   'done', 'Recognise', 'Done · 11 of 12 right')", "row('build', 'now', …)"; its row kinds
//   (:152-156): "`done` = green ✓ circle, meta in green bold, status 'Practise ›'"; "Accessible
//   names: … `Practise NAME — META`".
// - LP2 Gate 1 (:217-235, each "accepted your recommendation"): G13 (:221-223) "one look for every
//   done Recognise/Build/Recall/Master row ('Done · R of T right'; the button and Practise › only
//   with words)"; G14 (:224-225) "Sort's done row: the done look, never a Practise button"; G17
//   (:231-232) the note keeps "the mockup's words" when only done rows offer Practise.
// - Plan v2 :14-15: VoiceOver "Practise Recognise — done, 11 of 12 right" with words, "Recognise —
//   done, 11 of 12 right" without (request.md:29's "Practise NAME — META" phrase).

type Props = Parameters<typeof TodayView>[0];
const html = (state: TodayState, extra: Partial<Props> = {}) =>
  renderToString(<TodayView {...props(state)} {...extra} />);
/** Each row of the rounds card, its <li>, in order. */
const rowsOf = (state: TodayState) =>
  elements(html(state), 'round-row').filter((row) => row.startsWith('<li'));
const one = (markup: string, cls: string) => elements(markup, cls)[0] ?? '';
/** What the eye reads: visually-hidden words left out. */
const seen = (markup: string) => shown(stripVisuallyHidden(markup));
const nameOf = (row: string) => seen(one(row, 'round-row__name'));
const rowNamed = (state: TodayState, name: string) =>
  rowsOf(state).find((row) => nameOf(row) === name) ?? '';
const classesOf = (markup: string) =>
  (/^<\w+\b[^>]*\bclass="([^"]*)"/.exec(markup)?.[1] ?? '').split(/\s+/);
const practiseRows = (state: TodayState) =>
  rowsOf(state).filter((row) => voiced(row).startsWith('Practise '));
/** The rows ringed coral as the round up next (.round-row__button--now), by name. */
const ringed = (state: TodayState) =>
  rowsOf(state)
    .filter((row) => one(row, 'round-row__button--now') !== '')
    .map(nameOf);
/** Today's row buttons as vnodes, each with what VoiceOver leads it with ("Practise Recognise"). */
const rowButtons = (state: TodayState, extra: Partial<Props> = {}) =>
  buttons(TodayView({ ...props(state), ...extra }))
    .filter((b) => String((b.props as { class?: string }).class).startsWith('round-row__button'))
    .map((b) => ({ b, lead: spoken(b).replace(/\s+/g, ' ').trim().split(' — ')[0] }));

describe('a done review row with words: ✓, "Done · R of T right", one Practise button (Step 6)', () => {
  // request.md:18-19; the mockup's later frame (:143) and its `done` kind (:152-153).
  it('the later frame\'s Recognise: ✓, "Done · 11 of 12 right" and "Practise ›", as one button', () => {
    const row = rowNamed(AFTERNOON, 'Recognise');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(seen(one(row, 'round-row__meta'))).toBe('Done · 11 of 12 right');
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    // The eye reads the ✓, the name, the meta and Practise ›, each once ("11 of 12" not repeated).
    expect(seen(row)).toBe('✓ Recognise Done · 11 of 12 right Practise ›');
  });

  // request.md:18 "keeps its ✓"; :152 "`done` = green ✓ circle": the done circle it has now, hidden
  // from VoiceOver (the phrase says "done").
  it('keeps its green ✓ circle, hidden from VoiceOver, inside the one button', () => {
    const row = rowNamed(AFTERNOON, 'Recognise');
    const circle = one(row, 'round-row__circle');
    expect(one(row, 'round-row__button')).toContain(circle);
    expect(seen(circle)).toBe('✓');
    expect(classesOf(circle)).toContain('round-row__circle--done');
    expect(circle).toMatch(/^<\w+\b[^>]*\baria-hidden="true"/);
  });

  // request.md:29 "VoiceOver reads each row as one phrase"; :155 "Practise NAME — META"; plan v2
  // :14: the whole row, nothing more (no "›", no second "Practise", no games).
  it('VoiceOver reads it as "Practise Recognise — done, 11 of 12 right"', () => {
    expect(voiced(rowNamed(AFTERNOON, 'Recognise'))).toBe(
      'Practise Recognise — done, 11 of 12 right',
    );
  });

  // request.md:18 "becomes a button that opens practice" (plan: onPractiseLevel(level)); a done
  // round isn't started again.
  it("tapping it calls onPractiseLevel('recognise'), never onStart", () => {
    const onPractiseLevel = vi.fn();
    const onStart = vi.fn();
    const found = rowButtons(AFTERNOON, { onPractiseLevel, onStart });
    expect(found.map(({ lead }) => lead)).toEqual([
      ...['Practise Recognise', 'Start Build', 'Practise Recall'],
    ]);
    found[0].b.props.onClick?.();
    expect(onPractiseLevel.mock.calls).toEqual([['recognise']]);
    expect(onStart).not.toHaveBeenCalled();
  });

  // request.md:26-27 "A practice row never gets the coral 'up next' ring"; the later frame (:144)
  // rings Build, the round to do now.
  it('is never ringed: the later frame rings Build alone', () => {
    const row = rowNamed(AFTERNOON, 'Recognise');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(ringed(AFTERNOON)).toEqual(['Build']);
    expect(voiced(row)).not.toMatch(/up next/);
  });

  // Gate G13 (request.md:221-223) "one look for every done Recognise/Build/Recall/Master row":
  // every round done (MORNING_DONE: Recognise 12 and Build 6, all right), each with its words.
  it.each([
    ['Recognise', 'Done · 12 of 12 right', 'Practise Recognise — done, 12 of 12 right'],
    ['Build', 'Done · 6 of 6 right', 'Practise Build — done, 6 of 6 right'],
  ])('every round done: %s reads "%s", voiced "%s"', (name, meta, phrase) => {
    const row = rowNamed(MORNING_DONE, name);
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(seen(one(row, 'round-row__meta'))).toBe(meta);
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    expect(voiced(row)).toBe(phrase);
  });

  // request.md:26-27 with every round done and no Keep going round open: nothing is up next, so no
  // row is ringed, while all four review rows offer Practise.
  it('every round done: no ring, while Recognise, Build, Recall and Master offer Practise', () => {
    expect(practiseRows(MORNING_DONE).map(nameOf)).toEqual([
      ...['Recognise', 'Build', 'Recall', 'Master'],
    ]);
    expect(ringed(MORNING_DONE)).toEqual([]);
  });
});

// Gate G13 (request.md:221-223): "the button and Practise › only with words". RISEN_DONE: Recognise's
// 12 answered right and gone up to Build since, so no word is at Recognise now.
describe('a done review row with no word to practise: the done look, not a button (G13)', () => {
  it('reads ✓, "Recognise", "Done · 12 of 12 right" and nothing more: no button, no Practise', () => {
    const row = rowNamed(RISEN_DONE, 'Recognise');
    expect(row).not.toContain('<button');
    expect(seen(one(row, 'round-row__meta'))).toBe('Done · 12 of 12 right');
    expect(seen(row)).toBe('✓ Recognise Done · 12 of 12 right');
  });

  // Plan v2 :15 'VoiceOver "Recognise — done, 11 of 12 right"' (here 12 of 12).
  it('VoiceOver reads it as "Recognise — done, 12 of 12 right"', () => {
    expect(voiced(rowNamed(RISEN_DONE, 'Recognise'))).toBe('Recognise — done, 12 of 12 right');
  });
});

// Gate G14 (request.md:224-225): "Sort's done row: the done look, never a Practise button". 16
// Recognise words split into Recognise and Sort (:14-15), every one answered right; their words are
// still at Recognise, so Recognise's done row offers them.
describe("Sort's done row: the done look, never a button (G14)", () => {
  // Deliberate guard (passes before the change): the day splits, as now.
  it('(guard) the split day lists Recognise, Sort, Build, Recall, Master', () => {
    expect(rowsOf(SPLIT_DONE).map(nameOf)).toEqual([
      ...['Recognise', 'Sort', 'Build', 'Recall', 'Master'],
    ]);
  });

  it('Sort reads ✓, "Sort", "Done · N of N right", with no button and no Practise', () => {
    const row = rowNamed(SPLIT_DONE, 'Sort');
    expect(row).not.toContain('<button');
    expect(seen(one(row, 'round-row__meta'))).toMatch(/^Done · (\d+) of \1 right$/);
    expect(seen(row)).toMatch(/^✓ Sort Done · (\d+) of \1 right$/);
    expect(voiced(row)).toMatch(/^Sort — done, (\d+) of \1 right$/);
  });

  it("Recognise's done row is the split day's Practise for those words; there is no Practise Sort", () => {
    const onPractiseLevel = vi.fn();
    const found = rowButtons(SPLIT_DONE, { onPractiseLevel });
    expect(found.map(({ lead }) => lead)).toEqual(['Practise Recognise', 'Practise Recall']);
    found[0].b.props.onClick?.();
    expect(onPractiseLevel.mock.calls).toEqual([['recognise']]);
  });
});

// request.md:15 "New words keeps its row exactly as now"; :9-10 "ignore the Practise drawn on the
// done New words row"; Gate 1 G6 (:193-194) "New words' done row stays as now". Deliberate guard
// (passes before the change): the strings are today's, from the code at bbbb2ac.
describe("New words' done row, exactly as now", () => {
  it('(guard) the later frame\'s New words: ✓ and "5 of 5 right" on the right, not a button', () => {
    const row = rowNamed(AFTERNOON, '5 new words');
    expect(row).not.toContain('<button');
    expect(seen(row)).toBe('✓ 5 new words Fits your 15-min goal 5 of 5 right');
    expect(voiced(row)).toBe('5 new words — Fits your 15-min goal, done, 5 of 5 right');
  });
});

// Gate 1 G3 (request.md:186-187) keeps the mockup's note "while any row offers Practise"; LP2 G17
// (:231-232) keeps its words when only done rows offer it. ONLY_DONE: Recognise done with its
// words; Build, Recall and Master have none (grey). Its words, as the mockup draws it (:156-158).
const NOTE =
  'A level with nothing due still opens: Practise plays its words in its own games. ' +
  'Practice saves nothing, so your schedule, streak and Stats stay as they are.';
describe('the note when only done rows offer Practise (G3, G17)', () => {
  it("the mockup's note, once, under the rows", () => {
    expect(practiseRows(ONLY_DONE).map(nameOf)).toEqual(['Recognise']);
    const markup = html(ONLY_DONE);
    const master = rowNamed(ONLY_DONE, 'Master');
    expect(master).not.toBe('');
    expect(seen(markup).split(NOTE)).toHaveLength(2);
    expect(seen(markup.slice(markup.indexOf(master) + master.length))).toContain(NOTE);
  });
});

// request.md:25-26 practice "never counts towards cards left, minutes"; the later frame's Today line
// (:139) "6 cards left · 2 min": Build's 6 alone. Deliberate guard (passes before the change).
describe("the later frame's Today line", () => {
  it('(guard) reads "6 cards left · 2 min" while Recognise\'s done row offers Practise', () => {
    expect(seen(one(html(AFTERNOON), 'today-job__count'))).toBe('6 cards left · 2 min');
  });
});

// request.md:153 "`done` = green ✓ circle, meta in green bold"; :29-30 "Check designed dark mode,
// Reduce Motion"; :56 "designed dark mode and Reduce Motion": the done meta's colour is a token
// (dark mode redefines tokens), the done green, bold, and nothing on it moves.
const GREEN = 'var(--color-success)'; // the done ✓ circle's and "R of T right"'s green at bbbb2ac
const { outside, reduced } = splitReducedMotion(stylesheets());
const tagClasses = (markup: string) =>
  [...markup.matchAll(/<\w+\b[^>]*>/g)].map(([tag]) =>
    (/\bclass="([^"]*)"/.exec(tag)?.[1] ?? '').split(/\s+/).filter(Boolean),
  );
/** Whether a compound selector of classes only (".a.b") has every class in `have`. */
const compoundIn = (compound: string, have: Set<string>) =>
  /^(\.[\w-]+)+$/.test(compound) &&
  compound
    .split('.')
    .slice(1)
    .every((cls) => have.has(cls));
/**
 * The rules that style the text of `row`'s meta: a selector whose last part names classes of the
 * meta or of a visible element inside it, and whose earlier parts name classes in the row.
 */
const metaRules = (sheet: string, row: string): (Rule & { order: number })[] => {
  const tags = tagClasses(one(row, 'round-row__meta'));
  const own = new Set(tags.filter((cls) => !cls.includes('visually-hidden')).flat());
  const around = new Set(tagClasses(row).flat());
  const applies = (selector: string) => {
    const parts = selector.split(' ');
    return compoundIn(parts.at(-1)!, own) && parts.slice(0, -1).every((p) => compoundIn(p, around));
  };
  return parse(sheet)
    .map((rule, order) => ({ ...rule, order, selectors: rule.selectors.filter(applies) }))
    .filter((rule) => rule.selectors.length > 0);
};
/** The meta text's `property`: the most specific applying rule's, the later on a tie. */
const metaValue = (row: string, property: string) => {
  const specificity = (rule: Rule) => Math.max(...rule.selectors.map((s) => s.split('.').length));
  const set = metaRules(outside, row)
    .map((rule) => ({ rule, value: decls([rule], () => true).find(([p]) => p === property)?.[1] }))
    .filter(({ value }) => value !== undefined)
    .sort((a, b) => specificity(a.rule) - specificity(b.rule) || a.rule.order - b.rule.order);
  return set.at(-1)?.value?.replace(/\s+/g, ' ');
};

describe('designed dark mode and Reduce Motion: the done meta (Step 6)', () => {
  const row = rowNamed(AFTERNOON, 'Recognise');

  it('"Done · 11 of 12 right" is in the done green, a token, and bold', () => {
    expect(seen(one(row, 'round-row__meta'))).toBe('Done · 11 of 12 right');
    expect(metaValue(row, 'color')).toBe(GREEN);
    expect(metaValue(row, 'font-weight')).toMatch(/^(700|800|bold)$/);
  });

  it('every colour on it is a token, and nothing on it moves', () => {
    expect(seen(one(row, 'round-row__meta'))).toBe('Done · 11 of 12 right');
    const colours = metaRules(outside, row)
      .flatMap((rule) => decls([rule], () => true))
      .filter(([p]) => /color|background|border|shadow/.test(p));
    for (const [property, value] of colours) {
      expect(`${property}: ${value}`).toMatch(/^[\w-]+: (var\(--[\w-]+\)\s*)+$/);
    }
    const moving = [...metaRules(outside, row), ...metaRules(reduced, row)]
      .flatMap((rule) => decls([rule], () => true))
      .filter(([p]) => /^(animation|transition)/.test(p));
    expect(moving).toEqual([]);
  });
});
