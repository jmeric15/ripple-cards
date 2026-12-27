import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { reverseKey } from '../cards/reverse';
import { decls, parse, splitReducedMotion, values } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { deck, elements, props, ready, shown, stripVisuallyHidden, stylesheets } from './fixtures';
import { voiced } from './fixtures';
import { fresh, JOINED, keysOf, MORNING, MORNING_CARDS, MORNING_DONE } from './levelFixtures';
import { MORNING_DUE, ONLY_MASTER, today, word, type Ready } from './levelFixtures';
import { JOINED_ALONE, JOINED_DONE, JOINED_ONE, JOINED_RISEN } from './levelFixtures';
import { DUE_TODAY, schedule, words } from './levelFixtures';
import { buttons, spoken } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, level practice LP1b, plan.md Step 2 "Rows on Today" (TodayScreen.tsx, app.css): the
// rows through renderToString(<TodayView>), VoiceOver through voiced(), CSS from app.css and
// base.css. Names from plan.md :113-119 (TodayView's onPractiseLevel(level),
// .round-row__status--practise). Expected behaviour only from request.md (the user's words):
// - :13-15 "Today's rounds card lists Recognise, Build, Recall and Master every day, in that order,
//   whatever is queued, so each level is always in the same place and can always be tapped. Sort
//   still shows only when Recognise splits, as now. New words keeps its row exactly as now."
// - :16 "A level with cards due works exactly as now." :17 "A level with nothing due shows
//   'Nothing due · N words' and 'Practise ›'." :20 "A level with no words shows a grey 'No words
//   here yet' row that isn't a button." :21-22 the joined level "still offers Practise, and its row
//   must not say 'Nothing due'; those cards stay in the round they joined."
// - :25-27 practice "never counts towards cards left, minutes, Day complete or the streak. A
//   practice row never gets the coral 'up next' ring." :29-30 "VoiceOver reads each row as one
//   phrase, e.g. 'Practise Recall — nothing due, 9 words'. Check designed dark mode, Reduce Motion".
// - The mockup the user pointed to, as request.md :152-155 copies it: "`practise` = level circle,
//   status 'Practise ›' in text colour, bold; `off` = grey circle with a border ring, muted name and
//   meta, not a button".
// - :32 out of scope: "Keep going's tiles (Practise weak words stays)".
// - Gate 1 (:175-207, each "accepted your recommendation"): G1 the joined row's text, G2 the grey
//   row's, G3 the mockup's note, G5 a joined level with no word, G10 waiting cards not counted,
//   and "1 word" in the singular; each quoted where tested.
// - LP1b Gate 1 (:217-226, "accepted your recommendation"): G12, a level whose every word waits
//   in today's rounds, and plan round 2's CONSIDERs (a waiting card holds its word out only while
//   still live; G12 tested); plan v5 :20, :114-121, :175-182.
// The model's cases (Sort, chains) are Step 1's tests; LP2's rows (a nothing-due day, done rows
// that practise) are not tested here.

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
/** The row named `name` ("Recall"). */
const rowNamed = (state: TodayState, name: string) =>
  rowsOf(state).find((row) => nameOf(row) === name) ?? '';
const classesOf = (markup: string) =>
  (/^<\w+\b[^>]*\bclass="([^"]*)"/.exec(markup)?.[1] ?? '').split(/\s+/);
const practiseRows = (state: TodayState) =>
  rowsOf(state).filter((row) => voiced(row).startsWith('Practise '));
/** Today's row buttons as vnodes, each with what VoiceOver leads it with ("Practise Recall"). */
const rowButtons = (state: TodayState, extra: Partial<Props> = {}) =>
  buttons(TodayView({ ...props(state), ...extra }))
    .filter((b) => String((b.props as { class?: string }).class).startsWith('round-row__button'))
    .map((b) => ({ b, lead: spoken(b).replace(/\s+/g, ' ').trim().split(' — ')[0] }));

const { outside, reduced } = splitReducedMotion(stylesheets());
const css = (selector: string, property: string) =>
  values(parse(outside), selector, property).at(-1)?.replace(/\s+/g, ' ');
const SHARED = ready(deck(11)); // no card has a schedule, so no review level has a word
// Recall and Master offer Practise once every round is done (done rows practising too is LP2's).
const BOTH = ['Recall', 'Master'];

describe('Recognise, Build, Recall and Master every day, in that order (plan Step 2)', () => {
  // request.md:13-15: whatever is queued; New words as now; no Sort (12 Recognise don't split).
  it.each<[string, string[], TodayState]>([
    ["the mockup's morning", ['5 new words', 'Recognise', 'Build', 'Recall', 'Master'], MORNING],
    ['only Master due', ['Recognise', 'Build', 'Recall', 'Master'], ONLY_MASTER],
    ['the shared fixtures', ['Recognise', 'Build', 'Recall', 'Master'], SHARED],
    ['Build with Recall joined', ['Recognise', 'Build', 'Recall', 'Master'], JOINED],
    ['every round done', ['5 new words', 'Recognise', 'Build', 'Recall', 'Master'], MORNING_DONE],
  ])('%s: %j', (_, names, state) => {
    expect(rowsOf(state).map(nameOf)).toEqual(names);
  });

  // request.md:15 "New words keeps its row exactly as now"; :16 "A level with cards due works
  // exactly as now". Deliberate guard (passes before the change): the strings are today's, from
  // the code at 37cc90a, and Build's row still starts round 2.
  it('(guard) New words, Recognise and Build read and start exactly as now', () => {
    expect(rowsOf(MORNING).slice(0, 3).map(voiced)).toEqual([
      'Start 5 new words — Fits your 15-min goal, 5 cards · 2 min, up next',
      'Start Recognise — Choice · Swipe, 12 cards · 2 min',
      'Start Build — Spell, 6 cards · 2 min',
    ]);
    const onStart = vi.fn();
    rowButtons(MORNING, { onStart })
      .find(({ lead }) => lead === 'Start Build')
      ?.b.props.onClick?.();
    expect(onStart.mock.calls).toEqual([[2]]);
  });
});

describe('a level with nothing due: "Nothing due · N words" and "Practise ›" (plan Step 2)', () => {
  // request.md:17; the mockup's morning frame :123-124.
  it.each([
    ['Recall', 'Nothing due · 9 words'],
    ['Master', 'Nothing due · 6 words'],
  ])('%s reads "%s" with "Practise ›", as one button', (name, meta) => {
    const row = rowNamed(MORNING, name);
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(seen(one(row, 'round-row__meta'))).toBe(meta);
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
  });

  // request.md:17 with :23: the N words are the level's open words, "not archived, not in a paused
  // deck". Recall has 9 open words, 1 archived and 2 in the paused deck.
  it("counts only the level's open words: archived and paused ones left out", () => {
    const paused = { deck: 'Paused' };
    const cards = [
      ...[...MORNING_CARDS, word('c-archived', 'recall', { archived: true })],
      ...[word('c-paused0', 'recall', paused), word('c-paused1', 'recall', paused)],
    ];
    const lists = { newCards: keysOf(fresh(5)) };
    const state = today(MORNING_DUE, cards, lists, { paused: ['Paused'] });
    expect(seen(one(rowNamed(state, 'Recall'), 'round-row__meta'))).toBe('Nothing due · 9 words');
  });

  // request.md:13-14 "can always be tapped"; :17 "Practise ›" opens practice (plan: onPractiseLevel).
  it("each level's Practise button calls onPractiseLevel with its level, never onStart", () => {
    const onPractiseLevel = vi.fn();
    const onStart = vi.fn();
    const found = rowButtons(ONLY_MASTER, { onPractiseLevel, onStart });
    expect(found.map(({ lead }) => lead)).toEqual([
      ...['Practise Recognise', 'Practise Build', 'Practise Recall', 'Start Master'],
    ]);
    found.slice(0, 3).forEach(({ b }) => b.props.onClick?.());
    expect(onPractiseLevel.mock.calls).toEqual([['recognise'], ['build'], ['recall']]);
    expect(onStart).not.toHaveBeenCalled();
  });

  // request.md:29 "VoiceOver reads each row as one phrase, e.g. 'Practise Recall — nothing due, 9
  // words'": the whole row, nothing more (no "›", no second "Practise"). Master by the same
  // pattern, with the mockup's 6 words (request.md:124).
  it.each([
    ['Recall', 'Practise Recall — nothing due, 9 words'],
    ['Master', 'Practise Master — nothing due, 6 words'],
  ])('VoiceOver reads the %s row as "%s"', (name, phrase) => {
    expect(voiced(rowNamed(MORNING, name))).toBe(phrase);
  });

  // Gate 1 (request.md:205-207): '"1 word" in the singular … Picked: as the plan says'.
  it('one word reads "Nothing due · 1 word", voiced "Practise Recall — nothing due, 1 word"', () => {
    const cards = [...MORNING_DUE.recognise, ...MORNING_DUE.build, word('c0', 'recall')];
    const row = rowNamed(today(MORNING_DUE, cards), 'Recall');
    expect(seen(one(row, 'round-row__meta'))).toBe('Nothing due · 1 word');
    expect(voiced(row)).toBe('Practise Recall — nothing due, 1 word');
  });

  // The mockup (request.md:153-155): "`practise` = level circle, status 'Practise ›' in text
  // colour, bold".
  it("its circle is its level's, hidden from VoiceOver; its status is in text colour, bold", () => {
    const row = rowNamed(MORNING, 'Recall');
    const circle = one(row, 'round-row__circle');
    expect(classesOf(circle)).toEqual(['round-row__circle', 'round-row__circle--recall']);
    expect(circle).toMatch(/^<\w+\b[^>]*\baria-hidden="true"/);
    expect(classesOf(one(row, 'round-row__status'))).toContain('round-row__status--practise');
    expect(css('.round-row__status--practise', 'color')).toBe('var(--color-text)');
    expect(css('.round-row__status--practise', 'font-weight')).toMatch(/^(700|800|bold)$/);
  });
});

describe('a level with no words: a grey "No words here yet" row, not a button (plan Step 2)', () => {
  // request.md:20; the mockup's `off` row (request.md:154-155) is the grey row Today already draws
  // for "No new words today": .round-row--off.
  it.each(['Build', 'Recall', 'Master'])(
    'the shared fixtures: %s is grey, not a button',
    (name) => {
      const row = rowNamed(SHARED, name);
      expect(classesOf(row)).toEqual(['round-row', 'round-row--off']);
      expect(row).not.toContain('<button');
      expect(seen(one(row, 'round-row__meta'))).toContain('No words here yet');
    },
  );

  // request.md:20 with :23 "open words (not archived, not in a paused deck)": a level whose only
  // words are archived, or all in a paused deck, has none to practise, so it is grey too.
  it.each<[string, Partial<Ready>, StoredCard]>([
    ['archived', {}, word('c-archived', 'recall', { archived: true })],
    ['in a paused deck', { paused: ['Paused'] }, word('c-paused', 'recall', { deck: 'Paused' })],
  ])('a level whose only words are %s is grey, not a button', (_, extra, recall) => {
    const cards = [...MORNING_DUE.recognise, ...MORNING_DUE.build, recall];
    const row = rowNamed(today(MORNING_DUE, cards, {}, extra), 'Recall');
    expect(classesOf(row)).toContain('round-row--off');
    expect(row).not.toContain('<button');
    expect(seen(row)).toContain('No words here yet');
  });

  // request.md:29 "VoiceOver reads each row as one phrase": the name, then why, together.
  it('VoiceOver reads the grey row as its name, then "no words here yet"', () => {
    expect(voiced(rowNamed(SHARED, 'Master'))).toMatch(/^Master\b.*\bno words here yet$/i);
  });

  // Gate 1 G2 (request.md:184-185): 'The grey row's text. Options: "No words here yet" alone ·
  // with the mockup's "a word gets here after a 21-day gap". Picked: "No words here yet" alone'.
  it.each(['Build', 'Recall', 'Master'])(
    '%s reads "No words here yet" alone, and VoiceOver its name and that (Gate 1 G2)',
    (name) => {
      const row = rowNamed(SHARED, name);
      expect(seen(one(row, 'round-row__meta'))).toBe('No words here yet');
      expect(voiced(row)).toMatch(new RegExp(`^${name} — no words here yet$`, 'i'));
    },
  );
});

describe('a level whose few due cards joined another round (plan Step 2)', () => {
  // request.md:21-22 "still offers Practise, and its row must not say 'Nothing due'".
  it("Recall offers Practise and never says 'Nothing due'", () => {
    const row = rowNamed(JOINED, 'Recall');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(voiced(row)).toMatch(/^Practise Recall — /);
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    expect(`${seen(row)} | ${voiced(row)}`).not.toMatch(/nothing due/i);
  });

  // request.md:22 "those cards stay in the round they joined". Deliberate guard (passes before).
  it("(guard) Recall's 2 due cards stay in Build's round: Build starts 7 cards", () => {
    const build = voiced(rowNamed(JOINED, 'Build'));
    expect(build).toMatch(/^Start Build — .*, 7 cards · \d+ min, up next$/);
  });
});

// Gate 1 G1 (request.md:181-183): '"2 due in Build · 9 words" (unanswered joined cards; "Done in
// Build · 9 words" once all are answered)'; (:205-207) "a joined row reads "Done in X" once its
// round is done". G10 (:201-202): "Practice leaves out the day's cards still waiting unanswered",
// so Recall's words are its 4 not due, then 5 and 6 as its 2 joined cards are answered. VoiceOver
// by request.md:29's pattern ("Practise Recall — nothing due, 9 words").
describe('a joined row says how many are still due where they went (Gate 1 G1, G10; plan Step 2)', () => {
  it.each([
    ['none of the 2 answered', '2 due in Build · 4 words', JOINED, '2 due in Build, 4 words'],
    ['1 of the 2 answered', '1 due in Build · 5 words', JOINED_ONE, '1 due in Build, 5 words'],
    ["Build's round done", 'Done in Build · 6 words', JOINED_DONE, 'done in Build, 6 words'],
  ])('%s: "%s" with "Practise ›"', (_, meta, state, phrase) => {
    const row = rowNamed(state, 'Recall');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(seen(one(row, 'round-row__meta'))).toBe(meta);
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    expect(voiced(row)).toBe(`Practise Recall — ${phrase}`);
  });
});

// Gate 1 G5 (request.md:190-192): "A joined level with no word to practise. Options: its joined
// meta on a row that isn't a button · "No words here yet". Picked: its joined meta, not a button".
// With no word, its meta is G1's without a count to practise (plan G5: "2 due in Build" / "Done
// in Build"); whether " · 0 words" follows is not asserted.
describe('a joined level with no word to practise: its joined meta, not a button (Gate 1 G5)', () => {
  it.each([
    ["Recall's only words waiting in Build's round", '2 due in Build', JOINED_ALONE],
    ["Recall's only words answered, gone up to Master", 'Done in Build', JOINED_RISEN],
  ])('%s: "%s", not a button', (_, meta, state) => {
    const row = rowNamed(state, 'Recall');
    expect(row).not.toContain('<button');
    expect(seen(one(row, 'round-row__meta'))).toMatch(new RegExp(`^${meta}\\b`));
    expect(voiced(row)).toMatch(new RegExp(`^Recall\\b.*\\b${meta}\\b`, 'i'));
    expect(`${seen(row)} | ${voiced(row)}`).not.toMatch(/practise|nothing due|no words here yet/i);
  });
});

// Gate 1 G3 (request.md:186-187): "The mockup's note under the rows. Options: keep it while any
// row offers Practise · leave it out. Picked: keep it". Its words, as the mockup draws it
// (request.md:156-158).
const NOTE =
  'A level with nothing due still opens: Practise plays its words in its own games. ' +
  'Practice saves nothing, so your schedule, streak and Stats stay as they are.';
describe("the mockup's note under the rows, while a row offers Practise (Gate 1 G3)", () => {
  it.each([
    ["the mockup's morning", MORNING],
    ['only Master due', ONLY_MASTER],
    ['Build with Recall joined', JOINED],
  ])('%s: the note, once, under the level rows', (_, state) => {
    const markup = html(state);
    const master = rowNamed(state, 'Master');
    const after = markup.indexOf(master) + master.length;
    expect(master).not.toBe('');
    expect(seen(markup).split(NOTE)).toHaveLength(2);
    expect(seen(markup.slice(after))).toContain(NOTE);
  });

  // No row offers Practise: the shared fixtures' levels have no words; JOINED_ALONE's Recall row
  // is joined with no word (G5), its other levels grey. Deliberate guards (pass before the change,
  // which has no note): they fail a note shown whatever the rows.
  it.each([
    ['the shared fixtures', SHARED],
    ['only a joined row with no word to practise', JOINED_ALONE],
  ])('(guard) %s: no note', (_, state) => {
    expect(seen(html(state))).not.toContain('Practise plays its words');
  });
});

describe('a practice row never gets the coral "up next" ring (plan Step 2)', () => {
  // request.md:26-27. The ring is .round-row__button--now; VoiceOver hears ", up next".
  const ringed = (state: TodayState) =>
    rowsOf(state)
      .filter((row) => one(row, 'round-row__button--now') !== '')
      .map(nameOf);

  it('only Master due: the ring is on Master, after three Practise rows', () => {
    expect(practiseRows(ONLY_MASTER).map(nameOf)).toEqual(['Recognise', 'Build', 'Recall']);
    expect(practiseRows(ONLY_MASTER).filter((row) => /up next/.test(voiced(row)))).toEqual([]);
    expect(ringed(ONLY_MASTER)).toEqual(['Master']);
  });

  // Every round done and a Keep going round open: the ring is the Keep going row's.
  it('every round done, a Keep going round open: the ring is on More new words', () => {
    const extra = fresh(4, 'x');
    const state = today(MORNING_DUE, [...MORNING_CARDS, ...extra], {
      newCards: keysOf(fresh(5)),
      answered: keysOf([...MORNING_DUE.recognise, ...MORNING_DUE.build, ...fresh(5)]),
      extraRounds: [keysOf(extra)],
    });
    expect(practiseRows(state).map(nameOf)).toEqual(expect.arrayContaining(BOTH));
    expect(ringed(state)).toEqual(['More new words']);
  });

  it('every round done, nothing else open: no ring, while Recall and Master offer Practise', () => {
    expect(practiseRows(MORNING_DONE).map(nameOf)).toEqual(expect.arrayContaining(BOTH));
    expect(ringed(MORNING_DONE)).toEqual([]);
  });
});

describe('practice counts towards no cards left, minutes or Day complete (plan Step 2)', () => {
  // request.md:25-26 "never counts towards cards left, minutes, Day complete or the streak".
  const line = (state: TodayState) => seen(one(html(state), 'today-job__count'));

  // 5 new words × 20 s + 12 Recognise × 8 s + 6 Spell × 12 s = 268 s → 5 min (rounded up once).
  it('the morning reads "23 cards left · 5 min" while Recall and Master offer Practise', () => {
    expect(practiseRows(MORNING).map(nameOf)).toEqual(['Recall', 'Master']);
    expect(line(MORNING)).toBe('23 cards left · 5 min');
    expect(practiseRows(MORNING).map(seen).join(' ')).not.toMatch(/\bmin\b/);
  });

  it('every round done: Day complete and "23 cards done", while Recall and Master offer Practise', () => {
    expect(practiseRows(MORNING_DONE).map(nameOf)).toEqual(expect.arrayContaining(BOTH));
    expect(seen(html(MORNING_DONE))).toContain('Day complete!');
    expect(line(MORNING_DONE)).toBe('23 cards done');
  });

  // request.md:32 out of scope: "Keep going's tiles (Practise weak words stays)". Deliberate guard.
  it('(guard) Keep going still offers Practise weak words on the done day', () => {
    const tiles = elements(html(MORNING_DONE), 'keep-going__tile-name').map(seen);
    expect(tiles).toContain('Practise 10 weak words');
  });
});

describe('designed dark mode and Reduce Motion (plan Step 2)', () => {
  // request.md:29-30 "Check designed dark mode, Reduce Motion", :56: the practice status takes its
  // colour from a token (which dark mode redefines), and nothing for practice rows moves.
  const practiseDecls = (sheet: string) => decls(parse(sheet), (s) => s.includes('practise'));

  it('every colour on the practice status is a token, and nothing on it moves', () => {
    const colours = practiseDecls(outside).filter(([p]) =>
      /color|background|border|shadow/.test(p),
    );
    expect(colours.length).toBeGreaterThan(0);
    for (const [property, value] of colours) {
      expect(`${property}: ${value}`).toMatch(/^[\w-]+: (var\(--[\w-]+\)\s*)+$/);
    }
    const moving = [...practiseDecls(outside), ...practiseDecls(reduced)].filter(([p]) =>
      /^(animation|transition)/.test(p),
    );
    expect(moving).toEqual([]);
  });
});

// LP1b Gate 1 G12 (request.md:220-223): "A level whose open words are all held out because a card
// of each waits in today's rounds, none joined: what does its row show? … Picked: "Words in today's
// rounds", not a button". Plan G12 (plan.md:175-181): never "No words here yet" (it has words),
// never "Practise" (nothing to play until they're answered); VoiceOver "Master — words in today's
// rounds". Plan round 2's CONSIDERs (request.md:224-226, "adopt both"; plan Step 2 :118-121): a
// waiting card holds its word out only while it is still live in today's rounds, so Back to front
// switched off mid-day frees the words. The day: Back to front on for Spanish; Master's 4 words are
// all Spanish, none due, and each one's reverse card waits in Recognise's round (those 4 cards, its
// own round); Build has 5 due; Recall has no word.
const SPANISH = 'Spanish';
const MASTER_ES: StoredCard[] = Array.from({ length: 4 }, (_, i) => ({
  ...word(`es${i}`, 'master', { deck: SPANISH, stability: i + 1 }),
  reverse: { schedule: schedule('recognise', DUE_TODAY) },
}));
const REVERSES = MASTER_ES.map((card) => ({ ...card, key: reverseKey(card.key) }));
const BUILD_DUE = words('build', 5, 'b', DUE_TODAY);
/** The G12 day with `answered` answered and Back to front on for `reverseDecks`. */
const reverseDay = (answered: string[] = [], reverseDecks = [SPANISH]) =>
  today(
    { recognise: REVERSES, build: BUILD_DUE },
    [...BUILD_DUE, ...MASTER_ES],
    { answered },
    { reverseDecks },
  );
const HELD = reverseDay();
const IN_ROUNDS = "Words in today's rounds";
const metaOf = (state: TodayState, name: string) =>
  seen(one(rowNamed(state, name), 'round-row__meta'));
const wordedPractise = (row: string) => /practise/i.test(`${seen(row)} | ${voiced(row)}`);

describe("a level whose every word waits in today's rounds (LP1b Gate 1 G12)", () => {
  it(`Master reads "${IN_ROUNDS}", not a button, never Practise, Nothing due or No words here yet`, () => {
    // The premise: Master's 4 reverse cards are Recognise's own round.
    expect(voiced(rowNamed(HELD, 'Recognise'))).toMatch(/^Start Recognise — .*\b4 cards\b/);
    const row = rowNamed(HELD, 'Master');
    expect(metaOf(HELD, 'Master')).toBe(IN_ROUNDS);
    expect(row).not.toContain('<button');
    expect(`${seen(row)} | ${voiced(row)}`).not.toMatch(/practise|nothing due|no words here yet/i);
  });

  it(`VoiceOver reads the row as "Master — words in today's rounds"`, () => {
    expect(voiced(rowNamed(HELD, 'Master'))).toBe("Master — words in today's rounds");
  });

  // Gate 1 G3 (request.md:186-187): the note shows "while any row offers Practise". Here none does:
  // Recognise and Build are rounds, Recall grey, Master G12's row.
  it('with no other row offering Practise, the note is left out', () => {
    expect(metaOf(HELD, 'Master')).toBe(IN_ROUNDS);
    expect(rowsOf(HELD).filter(wordedPractise).map(nameOf)).toEqual([]);
    expect(seen(html(HELD))).not.toContain('Practise plays its words');
  });

  // Plan G12 (plan.md:178-179): "nothing to play until they're answered"; once they are, Master's
  // 4 words are its to practise again, read by request.md:17's and :29's patterns.
  it('once the 4 reverse cards are answered, Master reads "Nothing due · 4 words", "Practise ›"', () => {
    const state = reverseDay(keysOf(REVERSES));
    const row = rowNamed(state, 'Master');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(metaOf(state, 'Master')).toBe('Nothing due · 4 words');
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    expect(voiced(row)).toBe('Practise Master — nothing due, 4 words');
  });

  // Plan round 2's first CONSIDER (request.md:224-225, "Back to front switched off mid-day"): Spanish
  // off, the 4 rev: keys still in the day's lists, unanswered, but no round deals them any more.
  it('Back to front switched off, the rev: keys still in the day: "Nothing due · 4 words"', () => {
    const state = reverseDay([], []);
    expect(state.day?.reviews).toEqual(expect.arrayContaining(keysOf(REVERSES)));
    const row = rowNamed(state, 'Master');
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(metaOf(state, 'Master')).toBe('Nothing due · 4 words');
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
  });
});
