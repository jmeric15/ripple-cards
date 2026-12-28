import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { keys, props, shown, stripAriaHidden, voiced } from './fixtures';
import { buttons, elements as nodes, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT3 plan Steps 1 and 2: Words mastered takes over Your words' level counts, and the
// Your words card goes. Every expected value is from request.md (line cited per test): the Main
// board's Words mastered card (request.md:153-158), the prompt's "Words mastered takes over Your
// words' level counts" (request.md:26-29), VoiceOver (request.md:37) and U3 (request.md:168).
// Names and seams (TodayView, chosenDeck, onChooseDeck, onJourney) are plan.md's (B1, B4, Step 1).
// "+N this week" needs the week log, which TodayScreen reads: see mastered-week-deck.acceptance.
// No class names: the card is found by its h2 "Words mastered" and aria-labelledby.
const DAY = 86_400_000;
const TODAY = '2026-03-10';
type ViewProps = Parameters<typeof TodayView>[0];
type Extra = Partial<ViewProps>;

/** A word whose last answer left a gap of `gapDays`; none = never answered (Meet). */
const word = (key: string, gapDays?: number, deck?: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck !== undefined && { deck }),
  ...(gapDays !== undefined && {
    schedule: {
      ...{ due: gapDays * DAY, lastReview: 0 },
      ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
    },
  }),
});
// Gaps by level (README Today): Meet none, Recognise < 3, Build 3+, Recall 7+, Master 21+.
const GAPS = [undefined, 1, 4, 10, 30];
/** `counts[i]` words at level i + 1 (Meet … Master), keys prefixed per level. */
const levels = (counts: number[], deck?: string, tag = ''): StoredCard[] =>
  counts.flatMap((n, i) => keys(n, `${tag}L${i + 1}-`).map((k) => word(k, GAPS[i], deck)));

const ready = (cards: StoredCard[], reviews: string[]): TodayState => ({
  ...{ status: 'ready', cards, streak: 0 },
  day: { day: TODAY, reviews, newCards: [], answered: {} },
});
const html = (state: TodayState, extra: Extra = {}) =>
  renderToString(<TodayView {...props(state)} {...extra} />);

// The Main board (request.md:155-157): 120 Meet, 94 Recognise, 70 Build, 42 Recall, 86 Master;
// "86 of 412 words". One Recognise word due keeps the day open.
const MAIN_CARDS = levels([120, 94, 70, 42, 86]);
const MAIN = ready(MAIN_CARDS, ['L2-0']);
const NOTHING_DUE = ready(MAIN_CARDS, []);
const MAIN_PHRASE = '120 Meet, 94 Recognise, 70 Build, 42 Recall, 86 Master';
const MAIN_GRID = '120 Meet 94 Recognise 70 Build 42 Recall 86 Master';

/** The element opened at `at` in `markup`, balanced on its tag name. */
const outerAt = (markup: string, at: number): string => {
  const tag = /^<(\w+)/.exec(markup.slice(at))![1];
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'g');
  re.lastIndex = at;
  let depth = 0;
  for (let t = re.exec(markup); t; t = re.exec(markup)) {
    if (!t[0].startsWith('</') && t[0].endsWith('/>')) continue;
    depth += t[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return markup.slice(at, re.lastIndex);
  }
  return markup.slice(at);
};
/** The Words mastered card: the element labelled by the h2 "Words mastered". */
const masteredCards = (markup: string): string[] => {
  const h2 = [...markup.matchAll(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/g)].find(
    (m) => shown(m[2]) === 'Words mastered',
  );
  const id = h2 && /\bid="([^"]+)"/.exec(h2[1])?.[1];
  if (!id) return [];
  const open = new RegExp(`<\\w+\\b[^>]*\\baria-labelledby="${id}"[^>]*>`, 'g');
  return [...markup.matchAll(open)].map((m) => outerAt(markup, m.index));
};
const card = (markup: string) => {
  const found = masteredCards(markup);
  expect(found, 'one element labelled "Words mastered"').toHaveLength(1);
  return found[0];
};
/** Markup without visually-hidden elements: what the eye reads (aria-hidden parts kept). */
const visible = (markup: string): string => {
  const m = /<\w+\b[^>]*\bclass="(?:[^"]*\s)?visually-hidden(?:\s[^"]*)?"[^>]*>/.exec(markup);
  if (!m) return markup;
  const outer = outerAt(markup, m.index);
  return visible(markup.slice(0, m.index) + markup.slice(m.index + outer.length));
};
/** The outermost aria-hidden="true" elements, in order (none nested in another). */
const topHidden = (markup: string): string[] => {
  const found: string[] = [];
  let end = 0;
  for (const m of markup.matchAll(/<\w+\b[^>]*\baria-hidden="true"[^>]*>/g)) {
    if (m.index < end) continue;
    const outer = outerAt(markup, m.index);
    found.push(outer);
    end = m.index + outer.length;
  }
  return found;
};
/** The bars: aria-hidden parts with no text that hold elements of their own. */
const bars = (markup: string) =>
  topHidden(markup).filter((el) => shown(el) === '' && /^<\w+[^>]*>[\s\S]*<\w/.test(el));
/** Text nodes as VoiceOver reads them: each leaf element's own text, aria-hidden cut out. */
const spokenLeaves = (markup: string) =>
  [...stripAriaHidden(markup).matchAll(/<(\w+)\b[^>]*>([^<]*)<\/\1>/g)].map((m) => shown(m[2]));
const countLine = (markup: string) =>
  /(\d[\d,]*) of ([\d,]+) words?/.exec(shown(visible(markup)))?.[0];
const buttonTexts = (markup: string) =>
  [...markup.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => shown(m[0]));

/** The card as a vnode (for taps): the element whose aria-labelledby is the h2's id. */
const cardNode = (extra: Extra, state: TodayState) => {
  const all = nodes(TodayView({ ...props(state), ...extra } as ViewProps));
  const h2 = all.find(
    (el) => el.type === 'h2' && text(el.props.children).trim() === 'Words mastered',
  );
  expect(h2, 'an h2 "Words mastered"').toBeDefined();
  const found = all.filter((el) => el.props['aria-labelledby'] === h2!.props.id);
  expect(found).toHaveLength(1);
  return found[0];
};
const named = (node: ElementNode, name: RegExp) =>
  (buttons(node) as unknown as ElementNode[]).filter((b) =>
    name.test(text(b.props.children).trim()),
  );

describe('Words mastered shows each level (plan Step 1)', () => {
  // request.md:155 "86 of 412 words": the total is every level's words. Guard: as at base.
  it('[guard] the Main board\'s words: "86 of 412 words"', () => {
    expect(countLine(card(html(MAIN)))).toBe('86 of 412 words');
  });

  // request.md:157 "● 120 Meet · ● 94 Recognise · … (count with colour dot over name)";
  // request.md:26 "each level's count and name under it".
  it.each([
    ['an open day', MAIN],
    ['a nothing-due day', NOTHING_DUE],
  ])("%s: each level's count over its name, Meet to Master", (_, state) => {
    expect(shown(visible(card(html(state))))).toContain(MAIN_GRID);
  });

  // request.md:158 "bar and level grid aria-hidden": no level count is read from the grid.
  it('the level counts on show are hidden from VoiceOver', () => {
    const section = card(html(MAIN));
    expect(shown(visible(section))).toContain(MAIN_GRID); // guard: the grid is there
    expect(shown(stripAriaHidden(visible(section)))).not.toMatch(
      /\d+ (Meet|Recognise|Build|Recall|Master)\b/,
    );
  });

  // request.md:156 "[one bar: Meet 120 grey · Recognise 94 blue · Build 70 violet · Recall 42
  // teal · Master 86 gold]"; request.md:158 "bar ... aria-hidden"; request.md:26 "one bar in the
  // five level colours". The bar is the one text-less aria-hidden part; its parts carry each
  // level's size (its count), in level order.
  it("one bar, hidden from VoiceOver, sized by each level's count from Meet to Master", () => {
    const found = bars(card(html(MAIN)));
    expect(found, 'one text-less aria-hidden bar with parts').toHaveLength(1);
    expect(found[0]).toMatch(/\b120\b[\s\S]*\b94\b[\s\S]*\b70\b[\s\S]*\b42\b[\s\S]*\b86\b/);
  });

  // request.md:37 "Words mastered reads as one phrase with the level counts"; request.md:158
  // VoiceOver hidden text "120 Meet, 94 Recognise, 70 Build, 42 Recall, 86 Master".
  it('VoiceOver reads the count, total and level counts as one phrase, each once', () => {
    const section = card(html(MAIN));
    const phrase = spokenLeaves(section).filter((t) => t.includes(MAIN_PHRASE));
    expect(phrase, 'one spoken text holding the level counts').toHaveLength(1);
    expect(phrase[0]).toContain('86 of 412 words');
    const heard = voiced(section);
    expect(heard.split(MAIN_PHRASE)).toHaveLength(2);
    expect(heard.split('412')).toHaveLength(2);
  });

  // request.md:154 "WORDS MASTERED   Your journey ›"; request.md:27 "'Your journey ›' in the
  // card's head": the card's button, the only Your journey on Today.
  it('"Your journey ›" is a button in the card, the only one on Today', () => {
    const page = html(MAIN);
    expect(buttonTexts(card(page))).toContain('Your journey ›');
    expect(buttonTexts(page).filter((t) => t.startsWith('Your journey'))).toHaveLength(1);
  });

  // request.md:154 the mockup's link to "#journey": "Your journey ›" opens Journey.
  it('tapping "Your journey ›" in the card opens Journey', () => {
    const onJourney = vi.fn();
    const [button, ...more] = named(cardNode({ onJourney }, MAIN), /^Your journey/);
    expect(button, 'a Your journey button in the card').toBeDefined();
    expect(more).toEqual([]);
    (button.props.onClick as () => void)();
    expect(onJourney).toHaveBeenCalledTimes(1);
  });
});

// request.md:28 "Keep its deck chips in the card, shown only with 2 or more decks as now";
// request.md:168 (U3) "What a chosen deck filters → everything in Words mastered".
// Spanish: 1 Meet, 1 Recognise, 1 Build, 1 Recall, 2 Master (6). French: 2 Meet, 1 Recognise,
// 2 Build, 1 Recall, 1 Master (7). All: 3, 2, 3, 2, 3 (13).
const TWO_DECKS = [
  ...levels([1, 1, 1, 1, 2], 'Spanish', 's'),
  ...levels([2, 1, 2, 1, 1], 'French', 'f'),
];
const TWO = ready(TWO_DECKS, []);
const GROUP = /<div\b(?=[^>]*\brole="group")(?=[^>]*\baria-label="Deck")[^>]*>/g;
const groups = (markup: string) => [...markup.matchAll(GROUP)].map((m) => outerAt(markup, m.index));

describe('deck chips in Words mastered (plan Step 1)', () => {
  it('two decks: the Deck chips (All, then each deck) are in the card, and only there', () => {
    const page = html(TWO);
    const inCard = groups(card(page));
    expect(inCard, 'a Deck group in the card').toHaveLength(1);
    expect(groups(page)).toHaveLength(1);
    const chips = buttonTexts(inCard[0]);
    expect(chips[0]).toBe('All');
    expect([...chips].sort()).toEqual(['All', 'French', 'Spanish']);
  });

  // Guard: as now, one deck shows no chips (passes at base).
  it('[guard] one deck: no Deck chips anywhere on Today', () => {
    expect(groups(html(MAIN))).toEqual([]);
  });

  it('a chip in the card chooses its deck; All chooses every deck', () => {
    const onChooseDeck = vi.fn();
    const node = cardNode({ onChooseDeck }, TWO);
    const [spanish] = named(node, /^Spanish$/);
    const [all] = named(node, /^All$/);
    expect([spanish, all].every(Boolean), 'Spanish and All chips in the card').toBe(true);
    (spanish.props.onClick as () => void)();
    (all.props.onClick as () => void)();
    expect(onChooseDeck.mock.calls).toEqual([['Spanish'], [undefined]]);
  });

  it('All: "3 of 13 words" and every deck\'s levels, seen and read', () => {
    const section = card(html(TWO));
    expect(countLine(section)).toBe('3 of 13 words');
    expect(shown(visible(section))).toContain('3 Meet 2 Recognise 3 Build 2 Recall 3 Master');
    expect(voiced(section)).toContain('3 Meet, 2 Recognise, 3 Build, 2 Recall, 3 Master');
  });

  // request.md:168 U3: the count, total and level counts follow the chosen deck.
  it.each([
    ['Spanish', '2 of 6 words', '1 Meet 1 Recognise 1 Build 1 Recall 2 Master'],
    ['French', '1 of 7 words', '2 Meet 1 Recognise 2 Build 1 Recall 1 Master'],
  ])('%s chosen: "%s" and that deck\'s levels, seen and read', (deck, line, grid) => {
    const section = card(html(TWO, { chosenDeck: deck }));
    expect(countLine(section)).toBe(line);
    expect(shown(visible(section))).toContain(grid);
    const heard = voiced(section);
    expect(heard).toContain(grid.replace(/ (\d)/g, ', $1'));
    expect(heard).toContain(line);
  });

  // request.md:168 U3: the bar follows the chosen deck too (Spanish sizes 1, 1, 1, 1, 2).
  it("Spanish chosen: the bar is sized by Spanish's counts", () => {
    const [bar, ...more] = bars(card(html(TWO, { chosenDeck: 'Spanish' })));
    expect(bar, 'the bar').toBeDefined();
    expect(more).toEqual([]);
    expect(bar).toMatch(/\b1\b[\s\S]*\b1\b[\s\S]*\b1\b[\s\S]*\b1\b[\s\S]*\b2\b/);
    expect(bar).not.toMatch(/\b3\b/);
  });
});

// Plan Step 2. request.md:27 "The Your words card goes"; request.md:119 "Your words | Its counts
// move into Words mastered | Folds in".
describe('Your words is gone (plan Step 2)', () => {
  it.each([
    ['an open day', MAIN],
    ['a nothing-due day', NOTHING_DUE],
    ['two decks', TWO],
  ])('%s: no "Your words" heading or text anywhere on Today', (_, state) => {
    const page = html(state);
    expect(page).not.toMatch(/<h\d\b[^>]*>\s*Your words\s*<\/h\d>/);
    expect(shown(page)).not.toContain('Your words');
  });

  // request.md:119 "Folds in": the level counts show and are read once on Today, in Words mastered.
  it('the level counts show once on Today, inside Words mastered', () => {
    const page = html(MAIN);
    expect(shown(visible(page)).split(MAIN_GRID)).toHaveLength(2);
    expect(voiced(page).split(MAIN_PHRASE)).toHaveLength(2);
    expect(shown(visible(card(page)))).toContain(MAIN_GRID);
  });
});
