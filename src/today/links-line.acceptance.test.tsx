import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse } from '../design/testReading';
import { deck, props, ready, shown, stylesheets } from './fixtures';
import { buttons, elements as nodes, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT3 plan Step 3: the links line. request.md:30-31 "Backup, Import cards and Settings
// become one quiet line of text links. Backup keeps its 'saved…' line, and the no-words cases (Add
// a word, Word list, Restore a backup) still show"; request.md:37 "the links line reads each link's
// name"; request.md:120 "Backup · Import · Settings tiles | One quiet line of links"; request.md:162
// the Main board: 'nav "More": Backup · 2 days ago   Import cards   Settings (centred, wrapping
// text buttons, 44 px tall, muted, 14 px bold)'. No class names are assumed: the nav is found by
// its label, and its CSS by the classes it renders with.
const DAY = 86_400_000;
const NOON = new Date(2026, 4, 20, 12).getTime(); // local noon, far from a DST change
beforeEach(() => vi.useFakeTimers({ now: NOON }));
afterEach(() => vi.useRealTimers());
type ViewProps = Parameters<typeof TodayView>[0];

const html = (state: TodayState, extra: Partial<ViewProps> = {}) =>
  renderToString(<TodayView {...props(state)} {...extra} />);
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
const navMore = (markup: string) => {
  const found = [...markup.matchAll(/<nav\b[^>]*\baria-label="More"[^>]*>/g)].map((m) =>
    outerAt(markup, m.index),
  );
  expect(found, 'one nav "More"').toHaveLength(1);
  return found[0];
};
const links = (markup: string) =>
  [...navMore(markup).matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map((m) => m[0]);
/** A button's accessible name: aria-hidden parts cut, tags dropped without adding spaces. */
const nameOf = (button: string) => {
  let out = button;
  for (let m = /<(\w+)\b[^>]*\baria-hidden="true"[^>]*>/.exec(out); m;) {
    out = out.slice(0, m.index) + out.slice(m.index + outerAt(out, m.index).length);
    m = /<(\w+)\b[^>]*\baria-hidden="true"[^>]*>/.exec(out);
  }
  return out
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};
/** What the eye reads: visually-hidden parts cut. */
const seen = (button: string) => {
  let out = button;
  const hidden = /<\w+\b[^>]*\bclass="(?:[^"]*\s)?visually-hidden(?:\s[^"]*)?"[^>]*>/;
  for (let m = hidden.exec(out); m; m = hidden.exec(out)) {
    out = out.slice(0, m.index) + out.slice(m.index + outerAt(out, m.index).length);
  }
  return shown(out);
};

const ACTIVE = ready(deck(9));
const ALL_ARCHIVED = ready(deck(3, { archived: true }));
const EMPTY: TodayState = { status: 'ready', day: undefined, cards: [], streak: 0 };

describe('the links line (plan Step 3)', () => {
  // request.md:162 'nav "More": Backup · … Import cards Settings'; request.md:37 "reads each
  // link's name"; request.md:30 "Backup keeps its 'saved…' line". Guard: the names and order are
  // as at base.
  it('[guard] one nav "More": Backup (saved 2 days ago), Import cards, Settings, in that order', () => {
    const names = links(html(ACTIVE, { lastBackupAt: NOON - 2 * DAY })).map(nameOf);
    expect(names).toHaveLength(3);
    expect(names[0]).toMatch(/^Backup\b.*\bsaved 2 days ago$/);
    expect(names.slice(1)).toEqual(['Import cards', 'Settings']);
  });

  it('[guard] never saved: Backup\'s name says "never saved"', () => {
    expect(nameOf(links(html(ACTIVE))[0])).toMatch(/^Backup\b.*\bnever saved$/);
  });

  // request.md:162 "Backup · 2 days ago" (one line of text), request.md:30 keeping "saved…".
  it.each([
    ['saved 2 days ago', 'Backup · saved 2 days ago', NOON - 2 * DAY],
    ['never saved', 'Backup · never saved', undefined],
  ])('%s: Backup reads "%s" on the line', (_, line, at) => {
    expect(seen(links(html(ACTIVE, { lastBackupAt: at }))[0])).toBe(line);
  });

  // request.md:162 "muted": the links are quiet text, in the muted ink.
  it("the links' styles give them the muted ink", () => {
    const nav = navMore(html(ACTIVE));
    const classes = new Set(
      [...nav.matchAll(/<(?:nav|button)\b[^>]*\bclass="([^"]*)"/g)].flatMap((m) =>
        m[1].split(/\s+/),
      ),
    );
    classes.delete('');
    const own = (selector: string) =>
      [...classes].some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(selector));
    const colours = decls(parse(stylesheets()), own).filter(([p]) => p === 'color');
    expect(colours.map(([, v]) => v)).toContain('var(--color-text-muted)');
  });

  // request.md:31 "the no-words cases (Add a word, Word list, Restore a backup) still show".
  // Guards: as at base.
  it.each([
    ['all archived', ['Add a word', 'Word list', 'Restore a backup'], ALL_ARCHIVED],
    ['no words', ['Add a word', 'Restore a backup'], EMPTY],
  ])('[guard] %s: the line has %j, Import cards and Settings; no Backup', (_, want, state) => {
    const names = links(html(state)).map(nameOf);
    for (const name of [...want, 'Import cards', 'Settings']) expect(names).toContain(name);
    expect(names.filter((n) => n.startsWith('Backup'))).toEqual([]);
    if (!want.includes('Word list')) expect(names).not.toContain('Word list');
  });

  // request.md:30 the links do what the tiles did. Guard: as at base.
  it('[guard] each link opens its screen', () => {
    const calls: string[] = [];
    const tap = (name: string) => () => calls.push(name);
    const extra = {
      ...{ onBackup: tap('backup'), onImport: tap('import'), onSettings: tap('settings') },
    };
    const root = TodayView({ ...props(ACTIVE), ...extra } as ViewProps);
    const nav = nodes(root).find((el) => el.type === 'nav' && el.props['aria-label'] === 'More');
    expect(nav, 'nav "More"').toBeDefined();
    for (const b of buttons(nav as ElementNode) as unknown as ElementNode[]) {
      (b.props.onClick as () => void)();
    }
    expect(calls).toEqual(['backup', 'import', 'settings']);
    expect(text((nav as ElementNode).props.children)).toContain('Import cards');
  });
});
