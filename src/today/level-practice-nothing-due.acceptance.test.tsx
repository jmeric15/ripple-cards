import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { elements, props, shown, stripVisuallyHidden, voiced } from './fixtures';
import type { Ready } from './levelFixtures';
import { NOTHING, NOTHING_ALL_ARCHIVED, NOTHING_ALL_PAUSED } from './levelFixturesMore';
import { NOTHING_NEW_WAITING, NOTHING_NO_MASTER } from './levelFixturesMore';
import { buttons, spoken } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, level practice LP2, plan.md Step 5 "Nothing-due rows" (TodayScreen.tsx): a day with
// nothing due, through renderToString(<TodayView>), VoiceOver through voiced(). Names from plan.md
// :17-20 and :57-61 (the rows card `<div class="card today-job__card">` after the hero, inside the
// Today section; TodayView's onPractiseLevel(level)). Expected behaviour only from request.md:
// - :28 "On a day with nothing due, the rows show too, so every level can still be practised."
// - :13-14 the four levels "in that order"; :17 "A level with nothing due shows 'Nothing due · N
//   words' and 'Practise ›'"; :20 "A level with no words shows a grey 'No words here yet' row that
//   isn't a button"; :26-27 "A practice row never gets the coral 'up next' ring"; :29 "VoiceOver
//   reads each row as one phrase, e.g. 'Practise Recall — nothing due, 9 words'".
// - The mockup's "nothing" frame (:127-136): "todayLine: 'Nothing due today'", "showNote: true",
//   Recognise "Nothing due · 22 words", Build 12, Recall 9, Master 6 (its grey New words row left
//   out by Gate 1 G7 :195-196).
// - Gate 1 (:175-215, each "accepted your recommendation"): G3 (:186-187) the note while a row
//   offers Practise; G6 (:193-194) "the nothing-due day shows the rows card only when some level has
//   words"; G7 (:195-196) no New words row; G8 (:197-198) "The sleepy-Pip card stays on a
//   nothing-due day, the rows card under it". LP2 Gate 1 G15 (:226-228) "the rows card inside the
//   Today section under the Pip card, page shortcuts where they are"; plan round 1's CONSIDERs
//   (:233-235) "add nothing-due tests for paused/archived words and the row's tap".

type Props = Parameters<typeof TodayView>[0];
const html = (state: TodayState, extra: Partial<Props> = {}) =>
  renderToString(<TodayView {...props(state)} {...extra} />);
const one = (markup: string, cls: string) => elements(markup, cls)[0] ?? '';
/** What the eye reads: visually-hidden words left out. */
const seen = (markup: string) => shown(stripVisuallyHidden(markup));
/** The Today section (section.today-job). */
const section = (state: TodayState) => one(html(state), 'today-job');
/** Each row of the rounds card, its <li>, in order. */
const rowsOf = (state: TodayState) =>
  elements(html(state), 'round-row').filter((row) => row.startsWith('<li'));
const nameOf = (row: string) => seen(one(row, 'round-row__name'));
const rowNamed = (state: TodayState, name: string) =>
  rowsOf(state).find((row) => nameOf(row) === name) ?? '';
const classesOf = (markup: string) =>
  (/^<\w+\b[^>]*\bclass="([^"]*)"/.exec(markup)?.[1] ?? '').split(/\s+/);
const openTag = (element: string) => element.slice(0, element.indexOf('>') + 1);
/** Today's row buttons as vnodes, each with what VoiceOver leads it with ("Practise Recall"). */
const rowButtons = (state: TodayState, extra: Partial<Props> = {}) =>
  buttons(TodayView({ ...props(state), ...extra }))
    .filter((b) => String((b.props as { class?: string }).class).startsWith('round-row__button'))
    .map((b) => ({ b, lead: spoken(b).replace(/\s+/g, ' ').trim().split(' — ')[0] }));
const LEVELS = ['Recognise', 'Build', 'Recall', 'Master'];
const HERO = 'today-hero';
const ROWS = 'today-job__card';

describe('a day with nothing due shows the rows too (request.md:28; plan Step 5)', () => {
  // G8 (request.md:197-198) "The sleepy-Pip card stays … the rows card under it"; :13-14 in order.
  it('the sleepy-Pip "Nothing due today" card stays, then Recognise, Build, Recall and Master', () => {
    const body = section(NOTHING);
    const hero = one(body, HERO);
    expect(hero).toContain('aria-label="Pip the brain, sleepy"');
    expect(seen(hero)).toMatch(/^Nothing due today\b/);
    expect(rowsOf(NOTHING).map(nameOf)).toEqual(LEVELS);
    expect(body.indexOf(one(body, 'round-list'))).toBeGreaterThan(body.indexOf(hero));
  });

  // G15 (request.md:226-228) "inside the Today section under the Pip card"; plan G15 :79-81 "order
  // head, streak, hero, rows card, as a complete day's". The mockup's nothing frame (:128):
  // "todayLine: 'Nothing due today'": the Today line holds no count (practice counts for none, :25-26).
  it('the Today section holds the head ("Today", no count), the streak, the Pip card, the rows card', () => {
    const body = section(NOTHING);
    const parts = ['today-job__head', 'today-job__streak', HERO, ROWS].map((cls) => one(body, cls));
    expect(parts.every((part) => part !== '')).toBe(true);
    expect(body).toBe(`${openTag(body)}${parts.join('')}</section>`);
    expect(seen(parts[0])).toBe('Today');
    expect(seen(body)).not.toMatch(/cards? (left|done)/);
  });

  // The mockup's nothing frame (:132-135) and request.md:17; VoiceOver by :29's phrase.
  it.each([
    ['Recognise', 'Nothing due · 22 words', 'Practise Recognise — nothing due, 22 words'],
    ['Build', 'Nothing due · 12 words', 'Practise Build — nothing due, 12 words'],
    ['Recall', 'Nothing due · 9 words', 'Practise Recall — nothing due, 9 words'],
    ['Master', 'Nothing due · 6 words', 'Practise Master — nothing due, 6 words'],
  ])('%s reads "%s" with "Practise ›", as one button voiced "%s"', (name, meta, phrase) => {
    const row = rowNamed(NOTHING, name);
    expect(elements(row, 'round-row__button')).toHaveLength(1);
    expect(seen(one(row, 'round-row__meta'))).toBe(meta);
    expect(seen(one(row, 'round-row__status'))).toBe('Practise ›');
    expect(voiced(row)).toBe(phrase);
  });

  // request.md:20 and Gate 1 G2 (:184-185) "No words here yet" alone; VoiceOver its name, then that.
  it('a level with no words (Master) is the grey "No words here yet" row, not a button', () => {
    expect(rowsOf(NOTHING_NO_MASTER).map(nameOf)).toEqual(LEVELS);
    const row = rowNamed(NOTHING_NO_MASTER, 'Master');
    expect(classesOf(row)).toContain('round-row--off');
    expect(row).not.toContain('<button');
    expect(seen(one(row, 'round-row__meta'))).toBe('No words here yet');
    expect(voiced(row)).toMatch(/^Master — no words here yet$/i);
  });

  // request.md:28 "so every level can still be practised"; plan: onPractiseLevel(level).
  it("each row's Practise calls onPractiseLevel with its level, never onStart", () => {
    const onPractiseLevel = vi.fn();
    const onStart = vi.fn();
    const found = rowButtons(NOTHING, { onPractiseLevel, onStart });
    expect(found.map(({ lead }) => lead)).toEqual(LEVELS.map((name) => `Practise ${name}`));
    found.forEach(({ b }) => b.props.onClick?.());
    expect(onPractiseLevel.mock.calls).toEqual([['recognise'], ['build'], ['recall'], ['master']]);
    expect(onStart).not.toHaveBeenCalled();
  });

  // request.md:26-27: no row is ringed coral (.round-row__button--now; VoiceOver ", up next").
  it('no row gets the coral "up next" ring', () => {
    const rows = rowsOf(NOTHING);
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => one(row, 'round-row__button--now') !== '')).toEqual([]);
    expect(rows.map(voiced).join(' | ')).not.toMatch(/up next/);
  });
});

// Gate 1 G7 (request.md:195-196): "The 'nothing' frame's grey New words row left out", with no new
// words left (the frame's) or with new words waiting for tomorrow's queue.
describe('no New words row on a nothing-due day (G7)', () => {
  it.each<[string, Ready]>([
    ['no new words left', NOTHING],
    ['new words waiting for tomorrow', NOTHING_NEW_WAITING],
  ])('%s: only the four level rows, no "No new words today"', (_, state) => {
    expect(rowsOf(state).map(nameOf)).toEqual(LEVELS);
    expect(seen(html(state))).not.toContain('No new words today');
  });
});

// Gate 1 G3 (request.md:186-187) "keep it while any row offers Practise"; the nothing frame has
// "showNote: true" (:130). Its words, as the mockup draws it (:156-158).
const NOTE =
  'A level with nothing due still opens: Practise plays its words in its own games. ' +
  'Practice saves nothing, so your schedule, streak and Stats stay as they are.';
describe("the mockup's note under the rows (G3)", () => {
  it('the note, once, under the Master row, inside the rows card', () => {
    const card = one(section(NOTHING), ROWS);
    const master = rowNamed(NOTHING, 'Master');
    expect(master).not.toBe('');
    expect(seen(html(NOTHING)).split(NOTE)).toHaveLength(2);
    expect(seen(card.slice(card.indexOf(master) + master.length))).toContain(NOTE);
  });
});

// Gate 1 G6 (request.md:193-194) "the nothing-due day shows the rows card only when some level has
// words"; plan round 1 CONSIDER 5 (:233-235): every reviewed word in a paused deck, or archived
// (request.md:23 "open words (not archived, not in a paused deck)"). The day looks exactly as now.
// Deliberate guards (pass before the change, which has no rows on a nothing-due day).
describe('no level with an open word: the nothing-due day as now (G6)', () => {
  it.each<[string, Ready]>([
    ['every reviewed word in a paused deck', NOTHING_ALL_PAUSED],
    ['every reviewed word archived', NOTHING_ALL_ARCHIVED],
  ])(
    '(guard) %s: no rows card, no rows; the section ends with the Nothing due card',
    (_, state) => {
      const markup = html(state);
      for (const cls of [ROWS, 'round-list', 'round-row']) {
        expect(elements(markup, cls), `.${cls}`).toEqual([]);
      }
      const body = section(state);
      const hero = one(body, HERO);
      expect(seen(hero)).toMatch(/^Nothing due today\b/);
      expect(body.endsWith(`${hero}</section>`)).toBe(true);
      expect(seen(markup)).not.toMatch(/Practise|No words here yet/);
    },
  );
});

// G15 (request.md:226-228) "page shortcuts where they are": below, outside the Today section, not
// moved into the rows card. Deliberate guard (passes before the change).
describe('the page shortcuts stay where they are (G15)', () => {
  it('(guard) the shortcuts sit after the Today section, not inside it', () => {
    const markup = html(NOTHING);
    const body = section(NOTHING);
    const shortcuts = one(markup, 'today-shortcuts');
    expect(shortcuts).not.toBe('');
    expect(body).not.toContain('today-shortcuts');
    expect(markup.indexOf(shortcuts)).toBeGreaterThan(markup.indexOf(body) + body.length - 1);
  });
});
