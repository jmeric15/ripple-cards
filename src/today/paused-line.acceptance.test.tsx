import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { WordListScreen } from '../words/WordList';
import { elements as byClass, props, shown } from './fixtures';
import { buttons, elements, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, plan step 3 (Today line + entry). plan.md Decisions: "a line under the job card,
// '1 deck paused' / '2 decks paused' (counting paused names that still have cards), shown only when
// one is paused, as a link-style button that opens the Decks screen ... When every deck is paused
// it reads 'All your decks are paused'"; "CatchUp's 'N today' counts open queued reviews only".
// Mode { screen: 'words', decks: true } → WordListScreen startOnDecks; Back returns to the Word
// list. TodayView's `onDecks` and screenFor's `decks` field are this suite's names (index.md).
// WordListScreen called as a function: its state is the first render's.
vi.mock('preact/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('preact/hooks')>()),
  useState: (init: unknown) => [
    typeof init === 'function' ? (init as () => unknown)() : init,
    () => {},
  ],
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));

const DAY = '2026-03-10';
const OLD = Date.UTC(2025, 0, 1);
const FAR = Date.UTC(2030, 0, 1);
const due = (key: string, deck: string, at = OLD): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
  schedule: { due: at, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});
const dayOf = (reviews: string[]): DayRecord => ({ day: DAY, reviews, newCards: [], answered: {} });
type Ready = Extract<TodayState, { status: 'ready' }>;
const state = (cards: StoredCard[], reviews: string[], paused: string[]): Ready => ({
  ...{ status: 'ready', day: dayOf(reviews), cards, streak: 3, paused },
});
const CARDS = [due('s0', 'Spanish'), due('f0', 'French'), due('l0', 'Latin')];
const ALL = ['s0', 'f0', 'l0'];
const LINE = /\d+ decks? paused|All your decks are paused/;
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
const page = (s: Ready) => decode(shown(renderToString(<TodayView {...props(s)} />)));
const lineButton = (s: Ready, onDecks = () => {}) =>
  buttons(TodayView({ ...props(s), onDecks } as Parameters<typeof TodayView>[0])).find((b) =>
    LINE.test(text(b)),
  );

describe("Today's paused line (plan step 3)", () => {
  it.each([
    [['French'], '1 deck paused'],
    [['French', 'Latin'], '2 decks paused'],
    // plan: counting paused names that still have cards
    [['French', 'Greek'], '1 deck paused'],
  ])('paused %j reads "%s"', (paused, line) => {
    expect(text(lineButton(state(CARDS, ALL, paused))).trim()).toBe(line);
  });

  it('reads "All your decks are paused" when every deck is paused', () => {
    const cards = CARDS.map((c) => ({ ...c, schedule: { ...c.schedule!, due: FAR } }));
    const s = state(cards, ALL, ['Spanish', 'French', 'Latin']);
    expect(text(lineButton(s)).trim()).toBe('All your decks are paused');
    expect(page(s)).not.toMatch(/\d decks? paused/);
  });

  it.each([[[]], [['Greek']]])('no line when no deck with cards is paused (%j)', (paused) => {
    expect(page(state(CARDS, ALL, paused))).not.toMatch(LINE);
  });

  it.each([
    ['one paused', ['French']],
    ['all paused', ['Spanish', 'French', 'Latin']],
  ])('tapping the line (%s) opens the Decks screen', (_, paused) => {
    const onDecks = vi.fn();
    lineButton(state(CARDS, ALL, paused), onDecks)?.props.onClick?.();
    expect(onDecks).toHaveBeenCalledOnce();
  });

  it('screenFor opens the Word list on Decks for { screen: "words", decks: true }', () => {
    const s = state(CARDS, ALL, ['French']);
    const shown_ = screenFor({ screen: 'words', decks: true } as never, s);
    expect(shown_).toMatchObject({ name: 'words', decks: true });
    expect(screenFor({ screen: 'words' }, s)).not.toMatchObject({ decks: true });
  });
});

describe('Catching up counts open reviews (plan step 3)', () => {
  // s0, s1 open and queued; f0–f2 queued but paused; h0 open and overdue outside the day.
  it('"N today" leaves out a paused deck\'s queued reviews', () => {
    const cards = ['s0', 's1', 'h0'].map((k) => due(k, 'Spanish'));
    cards.push(...['f0', 'f1', 'f2'].map((k) => due(k, 'French')));
    const markup = renderToString(
      <TodayView {...props(state(cards, ['s0', 's1', 'f0', 'f1', 'f2'], ['French']))} />,
    );
    expect(byClass(markup, 'today-job__catch-up').map((el) => shown(el))).toEqual([
      'Catching up: 2 today, the rest over the next day',
    ]);
  });
});

describe('WordListScreen startOnDecks (plan step 3)', () => {
  type ScreenProps = Parameters<typeof WordListScreen>[0] & { startOnDecks?: boolean };
  const heading = (startOnDecks?: boolean) => {
    const p = { cards: CARDS, day: undefined, now: OLD, onBack: () => {}, onEdited: () => {} };
    const tree = (WordListScreen as (p: ScreenProps) => VNode)({ ...p, startOnDecks });
    return text(elements(tree).find((el) => el.type === 'h2')).trim();
  };

  it('opens on the Decks screen with it, on the Word list without it', () => {
    expect(heading(true)).toBe('Decks');
    expect(heading()).toBe('Word list');
  });
});
