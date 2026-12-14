import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements as htmlElements, props, shown } from './fixtures';
import { classes, elements } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 4 (Today rows as a path). request.md:20 "Today's rows read as a learning
// path, reviews first and new words last". plan.md:32–34 row name "Review" or "New words" (was
// "Round N"), meta "5 left · Typing" / "done · Typing" as now; Start's aria-label stays "Start
// round N"; row <li> keyed by index (`round-${index}`). Standing rule (request.md:45): keep
// VoiceOver labels. Built from DayRecords directly (not fixtures.ready).
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    return {
      key,
      front: key,
      back: `back ${key}`,
      tags: [],
      archived: w.endsWith('!'),
      createdAt: 1,
    };
  });
const state = (
  record: { reviews: string; typing: string; newCards: string; answered?: string },
  stored: string,
): TodayState => {
  const day: DayRecord & { typing: string[] } = {
    ...{ day: '2026-03-10', reviews: words(record.reviews), newCards: words(record.newCards) },
    answered: Object.fromEntries(words(record.answered ?? '').map((k) => [k, 'right' as const])),
    typing: words(record.typing),
  };
  return { status: 'ready', day, cards: cards(stored), streak: 0 };
};
const rowTexts = (s: TodayState) => {
  const markup = renderToString(<TodayView {...props(s)} />);
  return htmlElements(markup, 'round-row')
    .filter((r) => r.startsWith('<li'))
    .map((r) => shown(r).replace(/^✓ /, ''));
};
const startLabels = (s: TodayState) =>
  renderToString(<TodayView {...props(s)} />).match(/aria-label="Start round \d+"/g) ?? [];

// 4 multiple-choice reviews (a–d), 3 typing reviews (e–g), 4 new words (h–k)
const PATH = state(
  { reviews: 'a b c d e f g', typing: 'e f g', newCards: 'h i j k' },
  'a b c d e f g h i j k',
);

describe('Today rows as a learning path (plan.md Step 4)', () => {
  // request.md:20 reviews first, new words last; plan.md:32–33 names "Review" / "New words", meta
  // "N left · Game" as now
  it('names the rows Review and New words, reviews first', () => {
    expect(rowTexts(PATH)).toEqual([
      'Review — 4 left · Multiple choice Start',
      'Review — 3 left · Typing Start',
      'New words — 4 left · Matching pairs Start',
    ]);
  });

  // plan.md:33 "done · Typing" as now; a finished row has no Start (existing rule)
  it('shows a finished typing row as done', () => {
    const s = state(
      { reviews: 'a b c d e f g', typing: 'e f g', newCards: 'h i j k', answered: 'e f g' },
      'a b c d e f g h i j k',
    );
    expect(rowTexts(s)[1]).toBe('Review — done · Typing');
  });

  // plan.md:33 "Start's aria-label stays 'Start round N'" (request.md:45 keep VoiceOver labels)
  it('keeps the Start labels "Start round N"', () => {
    expect(startLabels(PATH)).toEqual([
      'aria-label="Start round 1"',
      'aria-label="Start round 2"',
      'aria-label="Start round 3"',
    ]);
  });

  // plan.md:33–34 "Row <li> keyed by index (`round-${index}`), since names now repeat"
  it('keys each row by its index', () => {
    const rows = elements(TodayView(props(PATH))).filter(
      (el) => el.type === 'li' && classes(el).includes('round-row'),
    );
    expect(rows.map((el) => el.key)).toEqual(['round-0', 'round-1', 'round-2']);
  });

  // plan.md:35 named test "two Review rows where the first drops out": 9 multiple-choice reviews cut
  // 5 + 4 (a–e, f–i); a–e archived since → one Review row of 4, then New words, renumbered Start
  it('two Review rows where the first drops out leave one Review row, then New words', () => {
    const record = { reviews: 'a b c d e f g h i', typing: '', newCards: 'j k l m' };
    const before = state(record, 'a b c d e f g h i j k l m');
    expect(rowTexts(before)).toEqual([
      'Review — 5 left · Multiple choice Start',
      'Review — 4 left · Multiple choice Start',
      'New words — 4 left · Matching pairs Start',
    ]);
    const after = state(record, 'a! b! c! d! e! f g h i j k l m');
    expect(rowTexts(after)).toEqual([
      'Review — 4 left · Multiple choice Start',
      'New words — 4 left · Matching pairs Start',
    ]);
    expect(startLabels(after)).toEqual([
      'aria-label="Start round 1"',
      'aria-label="Start round 2"',
    ]);
    const keys = elements(TodayView(props(after)))
      .filter((el) => el.type === 'li' && classes(el).includes('round-row'))
      .map((el) => el.key);
    expect(keys).toEqual(['round-0', 'round-1']);
  });
});
