import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { OwnPace } from '../schedule/pace';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, voiced } from './fixtures';
import type { MixUp } from './mixUps';
import { buttons, byClass, iconOf, text, type ButtonNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, M16 16.6 "Words you mix up tile and round", plan v2 Step 3 (TodayScreen.tsx: the
// tile; Icon.tsx). Sources:
// - design ripple-m13-16-design.md:73-76 "Tiles, each with what it does and how long: … **Words you
//   mix up** (pairs you confuse, from recorded wrong picks; saves nothing)", the last of four.
// - milestone plan ripple-m13-16-plan.md:171-172 "Practice (saves nothing): each pair's words as
//   Multiple choice with the other's meaning among the options".
// - plan.md:106-110 (v1 Step 3): TodayView gets `mixUps?: MixUp[]` and `onMixUps?: (pairs) => void`;
//   "Tile (last, design order) … name "Words you mix up", line "N pairs you confuse; nothing is
//   saved" (plural), minutes = estimateMinutes(stageSeconds(mixUpStages(words), pace)). Shown when
//   Keep going is open and at least one pair exists."
// - plan.md:164-168 (v2 F9) mixUpRound "feeds both the tile (count, minutes)": only pairs it can
//   ask count; :193-195 (v2 F6) icon `two-arrows`. (Its place and key 'mixUps': mix-ups-offers.)
// - 16.2's tiles (keep-going-tiles.acceptance): VoiceOver reads a tile as "name — line, N min".
// Guessed seconds: a multiple-choice card 8 s; minutes round up (estimateMinutes = ceil(s / 60)).

const DAY_MS = 86_400_000;
const LATER = Date.UTC(2026, 3, 20, 9); // 20 Apr: not ahead, not overdue
const sched = (due: number, days = 30): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3, lapses: 0 },
});
const word = (key: string, front: string, back: string): StoredCard => ({
  ...{ key: `id:${key}`, front, back, tags: [], archived: false, createdAt: 1 },
  schedule: sched(LATER),
});
// Ten reviewed words in five confusable pairs (each MixUp's words in key order), and KOSHKA, which
// shares KOT's meaning.
const [KIT, KOT] = [word('kit', 'кит', 'whale'), word('kot', 'кот', 'cat')];
const [DOM, DYM] = [word('dom', 'дом', 'house'), word('dym', 'дым', 'smoke')];
const [LES, VES] = [word('les', 'лес', 'forest'), word('ves', 'вес', 'weight')];
const [MIR, PIR] = [word('mir', 'мир', 'peace'), word('pir', 'пир', 'feast')];
const [SOK, SUK] = [word('sok', 'сок', 'juice'), word('suk', 'сук', 'bough')];
const ROT = word('rot', 'рот', 'mouth');
const KOSHKA = word('koshka', 'кошка', 'cat');
const GONE = word('zzz', 'зуб', 'tooth'); // in a pair, but no longer stored
const WORDS = [KIT, KOT, DOM, DYM, LES, VES, MIR, PIR, SOK, SUK, ROT, KOSHKA];
const NEW: StoredCard = { ...word('new', 'новый', 'new'), schedule: undefined };
const pair = (first: StoredCard, second: StoredCard): MixUp => ({
  words: [first, second],
  picks: 2,
});
const FIVE = [pair(KIT, KOT), pair(DOM, DYM), pair(LES, VES), pair(MIR, PIR), pair(SOK, SUK)];

// Today's one review, R, answered and next due in ten days: the day is complete.
const R: StoredCard = { ...word('r', 'r', 'back r'), schedule: sched(LATER, 10) };
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: [R.key], newCards: [], answered: { [R.key]: 'right' } },
  ...{ games: { [R.key]: 'choice' }, complete: true },
};
type Ready = Extract<TodayState, { status: 'ready' }>;
const done = (cards: StoredCard[] = WORDS, extra: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', day: DONE, cards: [R, ...cards], streak: 3 },
  ...extra,
});

type Props = Parameters<typeof TodayView>[0];
const viewProps = (state: TodayState, extra: Partial<Props> = {}): Props => ({
  ...props(state),
  ...{ onLearnMore: () => {}, onPractise: () => {} },
  ...extra,
});
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const tilesOf = (state: TodayState, mixUps?: MixUp[]) => {
  const html = decode(renderToString(<TodayView {...viewProps(state, { mixUps })} />));
  return elements(elements(html, 'keep-going')[0] ?? '', 'keep-going__tile');
};
const textOf = (markup: string, cls: string) => elements(markup, cls).map(shown).join(' ');
const MIX = 'Words you mix up';
const mixTile = (state: TodayState, mixUps?: MixUp[]) =>
  tilesOf(state, mixUps).find((tile) => textOf(tile, 'keep-going__tile-name') === MIX) ?? '';
const nameOf = (b: ButtonNode) =>
  byClass(b, 'keep-going__tile-name')
    .map((el) => text(el).trim())
    .join(' ');

describe('the Words you mix up tile (plan v1 Step 3)', () => {
  // plan.md:107-109 the name, line and minutes (4 words × 8 s = 32 s, 1 min); v2 F6 the icon,
  // drawn (a path) in the 256 viewBox every icon uses; one phrase for VoiceOver.
  it('says what it does, with its minutes and the two-arrows icon, as one VoiceOver phrase', () => {
    const tile = mixTile(done(), [pair(KIT, KOT), pair(DOM, DYM)]);
    const line = '2 pairs you confuse; nothing is saved';
    expect(textOf(tile, 'keep-going__tile-what')).toBe(line);
    expect(textOf(tile, 'keep-going__tile-time')).toBe('1 min');
    expect(voiced(tile)).toBe(`${MIX} — ${line}, 1 min`);
    expect(tile).toMatch(/<svg\b[^>]*viewBox="0 0 256 256"[^>]*>\s*<path d="M[^"]+"/);
    const view = TodayView(viewProps(done(), { mixUps: [pair(KIT, KOT)] }));
    const icons = byClass(view, 'keep-going__tile').map((el) => [
      nameOf(el as ButtonNode),
      iconOf(el),
    ]);
    expect(icons.find(([name]) => name === MIX)?.[1]).toBe('two-arrows');
  });

  // The words a tap would ask, at the pace of multiple choice; two pairs sharing KOT ask 3 words.
  // v2 F9: a pair sharing a meaning, or with a word gone, is not one it can ask, so not counted.
  it.each<[string, MixUp[], OwnPace, string, string]>([
    ['1 pair: 2 words, 16 s', [pair(KIT, KOT)], {}, '1 pair', '1 min'],
    ['5 pairs: 10 words, 80 s', FIVE, {}, '5 pairs', '2 min'],
    ['5 pairs at an own pace of 13 s: 130 s', FIVE, { choice: 13 }, '5 pairs', '3 min'],
    [
      '2 pairs over 3 words at 20 s: 60 s',
      [pair(KIT, KOT), pair(KOT, ROT)],
      { choice: 20 },
      '2 pairs',
      '1 min',
    ],
    [
      'only the pairs it can ask',
      [pair(KOSHKA, KOT), pair(KIT, KOT), pair(DOM, GONE)],
      {},
      '1 pair',
      '1 min',
    ],
  ])('%s', (_, mixUps, pace, count, minutes) => {
    const tile = mixTile(done(WORDS, { pace }), mixUps);
    expect(textOf(tile, 'keep-going__tile-what')).toBe(`${count} you confuse; nothing is saved`);
    expect(textOf(tile, 'keep-going__tile-time')).toBe(minutes);
  });

  // The tap hands the pairs on to TodayScreen (plan.md:106 onMixUps).
  it('calls onMixUps once when tapped', () => {
    const onMixUps = vi.fn();
    const view = TodayView(viewProps(done(), { mixUps: [pair(KIT, KOT)], onMixUps }));
    const tile = buttons(view).find((b) => nameOf(b) === MIX);
    expect(tile, 'the Words you mix up tile').toBeDefined();
    tile!.props.onClick?.();
    expect(onMixUps).toHaveBeenCalledOnce();
  });
});

describe('when the tile stays away (plan.md:109-110 "Keep going is open and at least one pair")', () => {
  const UNFINISHED: DayRecord = { ...DONE, answered: {}, complete: undefined };
  const OPEN_EXTRA: DayRecord = { ...DONE, extraRounds: [[NEW.key]] };
  // Each row first shows the same words with an askable pair on a done day do show the tile.
  it.each<[string, Ready, MixUp[] | undefined]>([
    ['no pairs have been read', done(), undefined],
    ['no word is mixed up', done(), []],
    ['no pair can be asked', done(), [pair(KOSHKA, KOT), pair(DOM, GONE)]],
    ['the day is unfinished', done(WORDS, { day: UNFINISHED }), [pair(KIT, KOT)]],
    ['an extra round is still open', done([NEW, ...WORDS], { day: OPEN_EXTRA }), [pair(KIT, KOT)]],
  ])('is absent when %s', (_, state, mixUps) => {
    expect(mixTile(done([NEW, ...WORDS]), [pair(KIT, KOT)])).not.toBe('');
    expect(mixTile(state, mixUps)).toBe('');
  });
});
