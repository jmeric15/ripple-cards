import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { ImportView } from '../import/ImportScreen';
import { StatsView } from '../stats/StatsScreen';
import { parse, values } from '../design/testReading';
import { buttons, byClass, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { SettingsView } from './SettingsScreen';

// Acceptance, plan step 3. request.md:132 "Settings as a grouped list with a Stepper for new cards
// per day and a Switch for accents"; request.md:133 (not a dropdown and a bare checkbox);
// request.md:135 screen titles "clearly distinct from the brand bar". Ids, classes: plan step 3.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const APP = parse(
  readFileSync(new URL('../app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
);
const HINT_NEW = 'Raising it adds new words to today straight away.';
const HINT_ACCENTS = 'Off: cafe counts as café.';

const attr = (el: { props: unknown }, name: string) => (el.props as Record<string, unknown>)[name];
const render = (newPerDay = 10, accentsMustMatch = false) => {
  const [onChange, onBack] = [vi.fn(), vi.fn()];
  const tree = SettingsView({
    settings: {
      newPerDay,
      accentsMustMatch,
      sound: false,
      autoAdvance: true,
      welcomed: false,
      pausedDecks: [],
      reverseDecks: [], // M11 9.1a
    },
    onChange,
    onBack,
  });
  return { tree, all: elements(tree), onChange, onBack };
};
const byId = (all: ElementNode[], id: unknown) => all.find((el) => attr(el, 'id') === id);
const titleOf = (markup: string) => /<h2\b[^>]*>/.exec(markup)?.[0] ?? '';

describe('Settings as a grouped list', () => {
  // plan step 3: ul.settings-list with two li.settings-row; no select or checkbox (request.md:133)
  it('is one list of rows, with no dropdown or checkbox', () => {
    const { tree, all } = render();
    const [list] = byClass(tree, 'settings-list');
    expect(list?.type).toBe('ul');
    const rows = byClass(tree, 'settings-row');
    expect(rows.map((r) => r.type)).toEqual(['li', 'li', 'li', 'li']); // M4: Cards per round went; 6.9: Move on
    expect(all.some((el) => el.type === 'select' || el.type === 'input')).toBe(false);
    expect(text(rows[0])).toContain('New cards per day');
    expect(text(rows[0])).toContain(HINT_NEW);
    expect(text(rows[1])).toContain('Accents must match');
    expect(text(rows[1])).toContain(HINT_ACCENTS);
  });

  // plan step 3 + decisions round 1: the Stepper is named "New cards per day", shows the stored
  // value, and its hint is reached through aria-describedby
  it.each([0, 7, 50])('the stepper shows newPerDay %i with its name and hint', (newPerDay) => {
    const { all } = render(newPerDay);
    const group = all.find((el) => attr(el, 'role') === 'group')!;
    const name = attr(group, 'aria-label') ?? text(byId(all, attr(group, 'aria-labelledby')));
    expect(name).toBe('New cards per day');
    expect(text(byId(all, attr(group, 'aria-describedby')))).toContain(HINT_NEW);
    expect(text(all.find((el) => el.type === 'output')).trim()).toBe(String(newPerDay));
    expect(text(byId(all, 'new-per-day-label'))).toBe('New cards per day');
  });

  // plan step 3: the Switch is labelled by span#accents-label, checked = accentsMustMatch,
  // described by its hint
  it.each([true, false])('the switch reflects accentsMustMatch %s', (accents) => {
    const { all } = render(10, accents);
    const sw = all.find((el) => attr(el, 'role') === 'switch')!;
    expect(String(attr(sw, 'aria-checked'))).toBe(String(accents));
    expect(attr(sw, 'aria-labelledby')).toBe('accents-label');
    expect(text(byId(all, 'accents-label'))).toBe('Accents must match');
    expect(text(byId(all, attr(sw, 'aria-describedby')))).toContain(HINT_ACCENTS);
  });

  // request.md:39–40 an adjustable new-per-day setting, saved on change as whole Settings (the
  // existing onChange contract); plan step 3 Back is btn--ghost btn--block
  it('reports each change as whole settings, and Back goes back', () => {
    const { tree, onChange, onBack } = render(10, false);
    const tap = (pick: (b: ElementNode) => boolean) => buttons(tree).find(pick)?.props.onClick?.();
    tap((b) => attr(b, 'aria-label') === 'Increase');
    tap((b) => attr(b, 'aria-label') === 'Decrease');
    tap((b) => attr(b, 'aria-labelledby') === 'accents-label');
    expect(onChange.mock.calls).toEqual([
      [
        {
          newPerDay: 11,
          accentsMustMatch: false,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [], // M10 8.2b-1
          reverseDecks: [], // M11 9.1a
        },
      ],
      [
        {
          newPerDay: 9,
          accentsMustMatch: false,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [],
          reverseDecks: [], // M11 9.1a
        },
      ],
      [
        {
          newPerDay: 10,
          accentsMustMatch: true,
          sound: false,
          autoAdvance: true,
          welcomed: false,
          pausedDecks: [],
          reverseDecks: [], // M11 9.1a
        },
      ],
    ]);
    const back = buttons(tree).find((b) => text(b).trim() === 'Back')!;
    expect(classes(back)).toEqual(expect.arrayContaining(['btn', 'btn--ghost', 'btn--block']));
    back.props.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe('screen titles', () => {
  // plan step 3: the h2 of Settings, Stats and Import carries .screen-title (request.md:135), and
  // keeps its focus target (request.md:82 focus moves)
  it.each([
    [
      'Settings',
      () =>
        renderToString(
          SettingsView({
            settings: {
              newPerDay: 10,
              accentsMustMatch: false,
              sound: false,
              autoAdvance: true,
              welcomed: false,
              pausedDecks: [], // M10 8.2b-1
              reverseDecks: [], // M11 9.1a
            },
            onChange: () => {},
            onBack: () => {},
          }),
        ),
    ],
    [
      'Stats',
      () =>
        renderToString(
          <StatsView
            state={undefined}
            cards={[]}
            streak={0}
            now={0}
            onBack={() => {}}
            onRetry={() => {}}
          />,
        ),
    ],
    [
      'Import',
      () =>
        renderToString(
          <ImportView
            installed
            state={{ status: 'idle' }}
            onPick={() => {}}
            onPaste={() => {}}
            onAddDeck={() => {}}
            onArchive={() => {}}
            onRetry={() => {}}
            onDone={() => {}}
          />,
        ),
    ],
  ])('%s h2 is a screen title', (_, page) => {
    const h2 = titleOf(page());
    expect(h2).toMatch(/class="[^"]*\bscreen-title\b/);
    expect(h2).toContain('data-focus="screen"');
  });

  // plan step 3: .screen-title is --text-2xl 800, left-aligned, larger than .top-bar__title's
  // --text-xl (request.md:135 "clearly distinct from the brand bar")
  it('is larger than the brand bar title', () => {
    expect(values(APP, '.screen-title', 'font-size').at(-1)).toBe('var(--text-2xl)');
    expect(values(APP, '.screen-title', 'font-weight').at(-1)).toBe('800');
    expect(values(APP, '.screen-title', 'text-align').at(-1)).toBe('left');
    expect(values(APP, '.top-bar__title', 'font-size').at(-1)).toBe('var(--text-xl)');
  });

  // plan step 3: Settings and Backup leave the centred column (full width, stretch)
  it.each(['.settings', '.backup'])('%s stretches its content', (selector) => {
    expect(values(APP, selector, 'align-items').at(-1)).toBe('stretch');
  });
});
