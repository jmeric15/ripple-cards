import { describe, expect, it } from 'vitest';
import type { ReviewEntry, StoredCard, WrongPick } from '../storage/db';
import { backPool, frontGroups, optionPool } from './choice';
import { MIX_UP_DAYS, MIX_UP_PAIRS, MIX_UP_PICKS, mixUps, type MixUp } from './mixUps';

// Acceptance, 16.5 "Words you mix up, engine", plan v1 Step 1: mixUps(entries, cards, today) in
// src/today/mixUps.ts, with MixUp, MIX_UP_DAYS, MIX_UP_PICKS and MIX_UP_PAIRS.
// Sources:
// - design ripple-m13-16-design.md:76 "**Words you mix up** (pairs you confuse, from recorded wrong
//   picks; saves nothing)"; :64 "Words confused with each other go to Words you mix up".
// - milestone plan ripple-m13-16-plan.md:168-170 (16.5) "Pairs from `picked` (text and side matched
//   to open words), picked twice or more in 30 days (D8), most frequent first, up to 5 pairs";
//   :264 "D8 A mix-up pair shows once picked twice in 30 days"; :46-47 (13.2) `picked` is "the
//   wrong option as shown and which side of a card it shows … so 16.5 can match it without guessing".
// - plan.md:12-24 (notes carried from 13.2/13.3): a text may name several words; a `rev:` cardKey
//   is read through baseKeyOf; "leave out the answered card itself".
// - plan.md:45-62 (Plan v1, "What a pair is") settles what the milestone plan leaves open: the
//   window by `day` (:57), which texts split (:48-52), unordered pairs summed (:55-58), the tie
//   order (:59-60), what counts as open (:48, :61-62). plan.md:66-69: MixUp's words "as stored now
//   … ordered by key"; `cards` are "the open cards as Today holds them, `rev:` ones ignored".
// Every expected value is a literal worked by hand. TODAY is 2026-03-10: 29 days back is 2026-02-09
// (03-10 − 10 = 02-28, − 19 = 02-09), 30 days back is 2026-02-08.
const TODAY = '2026-03-10';
const DAY_29_BACK = '2026-02-09';
const DAY_30_BACK = '2026-02-08';
const SP = 'Spanish';

const word = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], deck: SP, archived: false, createdAt: 1 },
});
// Keys sort as written: id:alt < id:can < id:gato < id:lobo < id:minino < id:perro < id:raton
// < id:sabueso. A MixUp's words are written here in that order by hand (plan.md:66-67).
const GATO = word('id:gato', 'gato', 'cat');
const MININO = word('id:minino', 'minino', 'cat'); // shares gato's back
const PERRO = word('id:perro', 'perro', 'dog');
const SABUESO = word('id:sabueso', 'sabueso', 'dog'); // shares perro's back
const RATON = word('id:raton', 'rat\u00f3n', 'mouse'); // ó precomposed (NFC)
const LOBO = word('id:lobo', 'lobo', 'wolf');
const archived = (card: StoredCard): StoredCard => ({ ...card, archived: true });
/** A met word's back-to-front card as Today holds it (cards/reverse.ts reverseOf): sides swapped. */
const rev = (card: StoredCard): StoredCard => ({
  ...card,
  ...{ key: `rev:${card.key}`, front: card.back, back: card.front },
});

const at = (day: string, time = '09:00:00') => Date.parse(`${day}T${time}Z`);
/** A wrong answer to `cardKey` that picked `text`, a field `side` of the stored words. */
const pick = (
  cardKey: string,
  side: WrongPick['side'],
  text: string,
  day = TODAY,
  time = '09:00:00',
): ReviewEntry => ({ cardKey, day, at: at(day, time), outcome: 'wrong', picked: { side, text } });
/** `n` copies of one pick, on the `n` days up to `last` (one a day, newest last). */
const picks = (n: number, cardKey: string, side: WrongPick['side'], text: string, last = 10) =>
  Array.from({ length: n }, (_, i) =>
    pick(cardKey, side, text, `2026-03-${String(last - n + 1 + i).padStart(2, '0')}`),
  );
const pair = (first: StoredCard, second: StoredCard, count: number): MixUp => ({
  ...{ words: [first, second], picks: count },
});

describe('the approved numbers', () => {
  // D8 (milestone plan :264) "picked twice in 30 days"; milestone plan :170 "up to 5 pairs";
  // plan.md:57-60 names them MIX_UP_DAYS, MIX_UP_PICKS, MIX_UP_PAIRS.
  it('a pair shows at 2 picks within 30 days, and at most 5 pairs show', () => {
    expect([MIX_UP_DAYS, MIX_UP_PICKS, MIX_UP_PAIRS]).toEqual([30, 2, 5]);
  });
});

describe('when a pair shows: picked twice or more in 30 days (D8, milestone plan :169)', () => {
  // plan.md:105 "empty log → []"
  it('an empty log → []', () => {
    expect(mixUps([], [PERRO, GATO], TODAY)).toEqual([]);
  });

  // D8 "shows once picked twice": once is not enough
  it('picked once → []', () => {
    expect(mixUps([pick('id:perro', 'back', 'cat')], [PERRO, GATO], TODAY)).toEqual([]);
  });

  // D8; plan.md:55-56 (answered word perro, named word gato, one pick per entry)
  it('perro answered with "cat" picked twice → gato and perro, 2 picks', () => {
    const entries = [
      pick('id:perro', 'back', 'cat', '2026-03-05'),
      pick('id:perro', 'back', 'cat'),
    ];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([pair(GATO, PERRO, 2)]);
  });

  // milestone plan :169 "twice or more"; MixUp.picks counts them (plan.md:66)
  it('picked three times → 3 picks', () => {
    expect(mixUps(picks(3, 'id:perro', 'back', 'cat'), [PERRO, GATO], TODAY)).toEqual([
      pair(GATO, PERRO, 3),
    ]);
  });

  // plan.md:46 "An entry is a review-log answer with `picked`": answers without one add nothing
  it('answers without a pick (right, or wrong before 13.3) add nothing to a single pick', () => {
    const entries: ReviewEntry[] = [
      pick('id:perro', 'back', 'cat'),
      { cardKey: 'id:perro', day: TODAY, at: at(TODAY, '10:00:00'), outcome: 'wrong' },
      { cardKey: 'id:perro', day: TODAY, at: at(TODAY, '11:00:00'), outcome: 'right' },
      { cardKey: 'id:gato', day: TODAY, at: at(TODAY, '12:00:00'), outcome: 'wrong' },
    ];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([]);
  });

  // plan.md:55 "A pair is two open forward words, unordered"; :58 "either direction counted
  // together" (D8 counts a pair: decisions.md "Pairs unordered, both directions summed")
  it('perro picking "cat" once and gato picking "dog" once count together → 2 picks', () => {
    const entries = [pick('id:perro', 'back', 'cat', '2026-03-09'), pick('id:gato', 'back', 'dog')];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([pair(GATO, PERRO, 2)]);
  });

  // plan.md:16 / :46-47 "The answered word is `baseKeyOf(entry.cardKey)` (a `rev:` answer is its
  // forward word's)"; milestone plan :47 "reverse cards the other way" (a back-to-front card shows
  // fronts, side 'front'); plan.md:66-69 words "as stored now", `rev:` cards ignored.
  it('a back-to-front answer counts for its forward word, and the pair holds the forward cards', () => {
    const cards = [PERRO, GATO, rev(PERRO), rev(GATO)];
    const entries = [
      pick('rev:id:perro', 'front', 'gato', '2026-03-09'),
      pick('id:perro', 'back', 'cat'),
    ];
    expect(mixUps(entries, cards, TODAY)).toEqual([pair(GATO, PERRO, 2)]);
  });

  // plan.md:69 "Pure"
  it('leaves its entries and cards as they were', () => {
    const cards = [MININO, PERRO, GATO];
    const entries = [
      pick('id:perro', 'back', 'cat'),
      pick('id:perro', 'back', 'cat', '2026-03-09'),
    ];
    const before = structuredClone({ cards, entries });
    mixUps(entries, cards, TODAY);
    expect({ cards, entries }).toEqual(before);
  });
});

describe('the window: today and the 29 days before (D8 "in 30 days"; plan.md:57)', () => {
  it.each([
    ['29 days back (2026-02-09) and today: both count', DAY_29_BACK, [pair(GATO, PERRO, 2)]],
    ['30 days back (2026-02-08) and today: only today counts', DAY_30_BACK, []],
  ])('%s', (_, older, expected) => {
    const entries = [pick('id:perro', 'back', 'cat', older), pick('id:perro', 'back', 'cat')];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual(expected);
  });

  // plan.md:57 the window is the 30 days, not "picked today": two old picks inside it still show
  it('two picks 29 and 28 days back, none since → shows', () => {
    const entries = [
      pick('id:perro', 'back', 'cat', DAY_29_BACK),
      pick('id:perro', 'back', 'cat', '2026-02-10'),
    ];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([pair(GATO, PERRO, 2)]);
  });

  // plan.md:57 only picks inside the window are counted: 3 logged, 2 inside → picks 2
  it('picks 30 days back, 29 days back and today → 2 picks', () => {
    const entries = [
      pick('id:perro', 'back', 'cat', DAY_30_BACK),
      pick('id:perro', 'back', 'cat', DAY_29_BACK),
      pick('id:perro', 'back', 'cat'),
    ];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([pair(GATO, PERRO, 2)]);
  });

  // plan.md:57 "entries whose `day` is …" (decisions.md "Window by `day`"): an answer saved to
  // 30 days back, given at 00:00:04 on the next day (a round open across midnight), is outside.
  it('saved to 30 days back at 00:00:04 the day after → still outside', () => {
    const acrossMidnight: ReviewEntry = {
      ...pick('id:perro', 'back', 'cat', DAY_30_BACK),
      at: at(DAY_29_BACK, '00:00:04'),
    };
    const entries = [acrossMidnight, pick('id:perro', 'back', 'cat')];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([]);
  });
});

describe('the words a pick names (milestone plan :169 "text and side matched to open words"; plan.md:48-56)', () => {
  // plan.md:16 / :48-49 compared "by `sameKey`" (trim, NFC, case-fold: choice.ts sameKey)
  it.each([
    ['a back in another case', 'back', 'CAT', [GATO, PERRO]],
    ['a back with spaces around it', 'back', ' cat ', [GATO, PERRO]],
    ['a front with its accent decomposed (NFD)', 'front', 'rato\u0301n', [PERRO, RATON]],
  ] as const)('%s names the word, by sameKey', (_, side, text, [first, second]) => {
    const entries = [pick('id:perro', side, text, '2026-03-09'), pick('id:perro', side, text)];
    expect(mixUps(entries, [PERRO, GATO, RATON], TODAY)).toEqual([pair(first, second, 2)]);
  });

  // plan.md:48 "whose `side` field equals the text"; milestone plan :46-47 (side decided so
  // 16.5 matches "without guessing"): a front's text picked as a back names nothing, and back.
  it('the side decides the field: "gato" as a back and "cat" as a front name nothing', () => {
    const entries = [
      ...picks(2, 'id:perro', 'back', 'gato'),
      ...picks(2, 'id:perro', 'front', 'cat'),
    ];
    expect(mixUps(entries, [PERRO, GATO], TODAY)).toEqual([]);
  });

  // plan.md:13-14 / :52-53 "One text may name several words (a shared back …)"; :55-56 "Each entry
  // adds one pick to every pair it names"
  it('a back shared by gato and minino names both: two pairs of 2 picks', () => {
    const result = mixUps(picks(2, 'id:perro', 'back', 'cat'), [PERRO, GATO, MININO], TODAY);
    expect(result).toHaveLength(2);
    expect(result).toEqual(expect.arrayContaining([pair(GATO, PERRO, 2), pair(MININO, PERRO, 2)]));
  });

  // plan.md:14-15 "a back-to-front option is a group of fronts joined by ' / '"; :49-50 "so it
  // names each part's words too". The option text is the one choice.ts shows perro's reverse card.
  it('a group of fronts (a back-to-front option) names each word in it', () => {
    const cards = [PERRO, GATO, MININO, rev(PERRO)];
    expect(optionPool(rev(PERRO), backPool(cards), frontGroups(cards))).toContain('gato / minino');
    const result = mixUps(picks(2, 'rev:id:perro', 'front', 'gato / minino'), cards, TODAY);
    expect(result).toHaveLength(2);
    expect(result).toEqual(expect.arrayContaining([pair(GATO, PERRO, 2), pair(MININO, PERRO, 2)]));
  });

  // plan.md:48-49 the words "whose `side` field equals the text by `sameKey`" (the whole text),
  // and a group's parts "too" (:50): Pick the word showing a front that holds " / " names its word.
  it('a front text equal to a whole front holding " / " names that word', () => {
    const ALT = word('id:alt', 'can / chucho', 'hound');
    const result = mixUps(picks(2, 'id:perro', 'front', 'can / chucho'), [PERRO, ALT], TODAY);
    expect(result).toEqual([pair(ALT, PERRO, 2)]);
  });

  // plan.md:50-52 "a back-side text is one back exactly as shown …, matched whole, never split, so
  // 'dog, hound' doesn't name a word whose back is 'dog'" (decisions.md: the user never saw "dog")
  it.each([', ', ' / '])('a back text "dog%shound" names only the word with that back', (sep) => {
    const CAN = word('id:can', 'can', `dog${sep}hound`);
    const result = mixUps(picks(2, 'id:gato', 'back', `dog${sep}hound`), [GATO, PERRO, CAN], TODAY);
    expect(result).toEqual([pair(CAN, GATO, 2)]);
  });

  // plan.md:20-21 / :53-54 "The answered word itself is left out (after Edit word its new back can
  // equal an old pick's text)"; read through baseKeyOf for a `rev:` answer (plan.md:16, :46-47)
  it.each([
    ['perro, its back now "dog", with "dog" picked', 'id:perro', 'back', 'dog', [PERRO, GATO], []],
    [
      'perro back to front with "perro" picked',
      'rev:id:perro',
      'front',
      'perro',
      [PERRO, rev(PERRO)],
      [],
    ],
    [
      'perro with "dog", shared with sabueso: sabueso only',
      'id:perro',
      'back',
      'dog',
      [PERRO, SABUESO],
      [pair(PERRO, SABUESO, 2)],
    ],
  ] as const)(
    'the answered word never pairs with itself: %s',
    (_, key, side, text, cards, expected) => {
      expect(mixUps(picks(2, key, side, text), [...cards], TODAY)).toEqual(expected);
    },
  );
});

describe('words no longer open count for nothing (plan.md:48, :61-62)', () => {
  // plan.md:61-62 "Picks naming no open word (deleted, archived, edited away, paused deck) count
  // for nothing; a pair whose answered word is no longer open is dropped." Paused and deleted words
  // are absent from Today's open cards (plan.md:69), so they are tested as missing.
  it.each([
    ['the named word archived', [PERRO, archived(GATO)]],
    ['the named word not in the open cards (deleted, edited away, paused deck)', [PERRO]],
    ['the answered word archived', [archived(PERRO), GATO]],
    ['the answered word not in the open cards', [GATO]],
    ['no open cards at all', []],
  ])('%s → []', (_, cards) => {
    expect(mixUps(picks(2, 'id:perro', 'back', 'cat'), cards, TODAY)).toEqual([]);
  });

  // plan.md:61 picks naming no open word count for nothing, so a group's open part still counts
  it('a group of fronts with one word archived names the other', () => {
    const cards = [PERRO, GATO, archived(MININO), rev(PERRO)];
    const result = mixUps(picks(2, 'rev:id:perro', 'front', 'gato / minino'), cards, TODAY);
    expect(result).toEqual([pair(GATO, PERRO, 2)]);
  });

  // plan.md:48 "the open forward words (not archived, not `rev:`)"; :69 "`rev:` ones ignored".
  // perro's reverse card has front "dog" and back "perro"; no forward word has those fields.
  it('back-to-front cards in the list are never named', () => {
    const entries = [
      ...picks(2, 'id:gato', 'back', 'perro'),
      ...picks(2, 'id:gato', 'front', 'dog'),
    ];
    expect(mixUps(entries, [GATO, PERRO, rev(PERRO)], TODAY)).toEqual([]);
  });
});

describe('order and at most 5 (milestone plan :169-170 "most frequent first, up to 5 pairs"; plan.md:59-60)', () => {
  // milestone plan :169 "most frequent first". The fewest picks are the most recent and listed
  // first, so neither recency nor list order gives this order.
  it('most picks first: ratón 4, lobo 3, gato 2', () => {
    const entries = [
      ...picks(2, 'id:perro', 'back', 'cat', 9),
      ...picks(3, 'id:perro', 'back', 'wolf', 7),
      ...picks(4, 'id:perro', 'back', 'mouse', 4),
    ];
    expect(mixUps(entries, [PERRO, GATO, RATON, LOBO], TODAY)).toEqual([
      pair(PERRO, RATON, 4),
      pair(LOBO, PERRO, 3),
      pair(GATO, PERRO, 2),
    ]);
  });

  // plan.md:59 "ties: the most recent pick (`at`) first". Gato's pair is listed first, has the
  // later first pick, and the same latest day as ratón's; ratón's latest pick is an hour later.
  it('equal picks: the pair with the most recent pick (by time) first', () => {
    const entries = [
      pick('id:perro', 'back', 'cat', '2026-03-08', '20:00:00'),
      pick('id:perro', 'back', 'cat', TODAY, '07:00:00'),
      pick('id:perro', 'back', 'mouse', '2026-02-20', '09:00:00'),
      pick('id:perro', 'back', 'mouse', TODAY, '08:00:00'),
    ];
    expect(mixUps(entries, [PERRO, GATO, RATON], TODAY)).toEqual([
      pair(PERRO, RATON, 2),
      pair(GATO, PERRO, 2),
    ]);
  });

  // plan.md:59-60 "then by the two keys, so the order is stable" (read as ascending: the first key,
  // then the second). A shared back gives both pairs the same picks and the same latest pick; the
  // cards are listed against the expected order.
  it.each([
    [
      'the first keys decide: gato+perro before minino+perro',
      'id:perro',
      'cat',
      [PERRO, MININO, GATO],
      [pair(GATO, PERRO, 2), pair(MININO, PERRO, 2)],
    ],
    [
      'the first keys equal, the second decides: gato+perro before gato+sabueso',
      'id:gato',
      'dog',
      [GATO, SABUESO, PERRO],
      [pair(GATO, PERRO, 2), pair(GATO, SABUESO, 2)],
    ],
  ] as const)('equal picks and latest pick: %s', (_, key, back, cards, expected) => {
    expect(mixUps(picks(2, key, 'back', back), [...cards], TODAY)).toEqual(expected);
  });

  // milestone plan :170 "up to 5 pairs"; plan.md:60 "At most 5 pairs … Pairs may share a word".
  // w is mixed up with n1 … n7, picked 8, 7, … 2 times (all show); the fewest are listed first.
  const W = word('id:w', 'w', 'w meaning');
  const named = Array.from({ length: 7 }, (_, i) =>
    word(`id:n${i + 1}`, `n${i + 1}`, `n${i + 1} meaning`),
  );
  const [N1, N2, N3, N4, N5] = named;
  it.each([
    ['5 pairs show → all 5', 5],
    ['7 pairs show → the 5 with most picks', 7],
  ])('%s', (_, count) => {
    const entries = named
      .slice(0, count)
      .flatMap((n, i) => picks(8 - i, 'id:w', 'back', n.back))
      .reverse();
    expect(mixUps(entries, [W, ...named.slice(0, count)], TODAY)).toEqual([
      pair(N1, W, 8),
      pair(N2, W, 7),
      pair(N3, W, 6),
      pair(N4, W, 5),
      pair(N5, W, 4),
    ]);
  });
});
