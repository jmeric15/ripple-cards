import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import type { TodayView } from './TodayScreen';

// Shared acceptance fixtures (pattern from TodayRows.test.tsx). Rounds hold at most 8 cards. Reviews
// play multiple choice (flip with under 4 distinct backs) unless listed in `typing`; new cards play
// matching (choice or flip in a round of under 4).
export const keys = (n: number, prefix = 'k') =>
  Array.from({ length: n }, (_, i) => `${prefix}${i}`);

/** n live cards; `sameBack` gives them one back, so the deck plays flip instead of choice. */
export const deck = (n: number, { sameBack = false, archived = false } = {}): StoredCard[] =>
  keys(n).map((key) => ({
    ...{ key, front: key, back: sameBack ? 'same' : `back ${key}`, tags: [] },
    ...{ archived, createdAt: 1 },
  }));

/** A ready day over `cards`: each is a review unless in `newCards`; `typing` reviews are typed. */
export const ready = (
  cards: StoredCard[],
  answered: string[] = [],
  { typing = [], newCards = [] }: { typing?: string[]; newCards?: string[] } = {},
): TodayState => {
  const day: DayRecord = {
    day: '2026-03-10',
    reviews: cards.map((c) => c.key).filter((key) => !newCards.includes(key)),
    ...{ newCards, typing },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  return { status: 'ready', day, cards, streak: 0 };
};

type Props = Parameters<typeof TodayView>[0];
export const props = (state: TodayState): Props => ({
  ...{ state, onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
  ...{ backupDue: false, onBackup: () => {}, onSettings: () => {} },
});

export const shown = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** `markup` without each element whose opening tag matches `open`, contents and all. */
const cutAll = (markup: string, open: RegExp): string => {
  let out = markup;
  for (let m = open.exec(out); m; m = open.exec(out)) {
    const re = new RegExp(`<${m[1]}\\b[^>]*>|</${m[1]}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = re.lastIndex;
    for (let t = re.exec(out); t && depth > 0; t = re.exec(out)) {
      depth += t[0].startsWith('</') ? -1 : 1;
      end = re.lastIndex;
    }
    out = out.slice(0, m.index) + out.slice(end);
  }
  return out;
};

/** Markup without its aria-hidden="true" elements: what VoiceOver reads. */
export const stripAriaHidden = (markup: string) =>
  cutAll(markup, /<(\w+)\b[^>]*\baria-hidden="true"[^>]*>/);

/** Markup without its visually-hidden elements: what the eye reads. */
export const stripVisuallyHidden = (markup: string) =>
  cutAll(markup, /<(\w+)\b[^>]*\bclass="visually-hidden"[^>]*>/);

/** What VoiceOver reads; shown()'s space before a comma is a tag, not speech. */
export const voiced = (markup: string) => shown(stripAriaHidden(markup)).replace(/\s+,/g, ',');

/** Each open row's button as VoiceOver leads it, the action and the level: "Start Recognise". */
export const rowLeads = (markup: string) =>
  elements(markup, 'round-row__button').map((button) => voiced(button).split(' — ')[0]);

/** The outer HTML of every element whose class list has `cls`, balanced on its tag name. */
export const elements = (markup: string, cls: string): string[] => {
  const open = new RegExp(`<(\\w+)\\b[^>]*\\bclass="(?:[^"]*\\s)?${cls}(?:\\s[^"]*)?"[^>]*>`, 'g');
  return [...markup.matchAll(open)].map((m) => {
    const tag = m[1];
    const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'g');
    re.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = re.lastIndex;
    for (let t = re.exec(markup); t && depth > 0; t = re.exec(markup)) {
      depth += t[0].startsWith('</') ? -1 : 1;
      end = re.lastIndex;
    }
    return markup.slice(m.index, end);
  });
};

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
// Vitest stubs .css imports to '', so stylesheets are read from disk.
export const stylesheets = () =>
  (
    readFileSync(new URL('../app.css', import.meta.url), 'utf8') +
    readFileSync(new URL('../design/base.css', import.meta.url), 'utf8')
  ).replace(/\/\*[\s\S]*?\*\//g, '');
