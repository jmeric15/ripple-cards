import type { ComponentChildren } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { BackupView } from '../backup/BackupScreen';
import { SettingsView } from '../settings/SettingsScreen';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { StatsView } from '../stats/StatsScreen';
import type { StoredCard } from '../storage/db';
import { TodayView } from '../today/TodayScreen';
import { Icon, type IconName } from './Icon';

// Acceptance, plan step 4 (inline icons). request.md:100 "inline SVG icons"; request.md:95 and
// :102 "UI icons copied from Phosphor (MIT) with their licence text"; request.md:82 keeps
// VoiceOver labels.

// Path data copied verbatim from @phosphor-icons/core 2.1.1 assets/bold/<name>-bold.svg.
const PHOSPHOR_BOLD = {
  'gear-six':
    'M128,76a52,52,0,1,0,52,52A52.06,52.06,0,0,0,128,76Zm0,80a28,28,0,1,1,28-28A28,28,0,0,1,128,156Zm113.86-49.57A12,12,0,0,0,236,98.34L208.21,82.49l-.11-31.31a12,12,0,0,0-4.25-9.12,116,116,0,0,0-38-21.41,12,12,0,0,0-9.68.89L128,37.27,99.83,21.53a12,12,0,0,0-9.7-.9,116.06,116.06,0,0,0-38,21.47,12,12,0,0,0-4.24,9.1l-.14,31.34L20,98.35a12,12,0,0,0-5.85,8.11,110.7,110.7,0,0,0,0,43.11A12,12,0,0,0,20,157.66l27.82,15.85.11,31.31a12,12,0,0,0,4.25,9.12,116,116,0,0,0,38,21.41,12,12,0,0,0,9.68-.89L128,218.73l28.14,15.74a12,12,0,0,0,9.7.9,116.06,116.06,0,0,0,38-21.47,12,12,0,0,0,4.24-9.1l.14-31.34,27.81-15.81a12,12,0,0,0,5.85-8.11A110.7,110.7,0,0,0,241.86,106.43Zm-22.63,33.18-26.88,15.28a11.94,11.94,0,0,0-4.55,4.59c-.54,1-1.11,1.93-1.7,2.88a12,12,0,0,0-1.83,6.31L184.13,199a91.83,91.83,0,0,1-21.07,11.87l-27.15-15.19a12,12,0,0,0-5.86-1.53h-.29c-1.14,0-2.3,0-3.44,0a12.08,12.08,0,0,0-6.14,1.51L93,210.82A92.27,92.27,0,0,1,71.88,199l-.11-30.24a12,12,0,0,0-1.83-6.32c-.58-.94-1.16-1.91-1.7-2.88A11.92,11.92,0,0,0,63.7,155L36.8,139.63a86.53,86.53,0,0,1,0-23.24l26.88-15.28a12,12,0,0,0,4.55-4.58c.54-1,1.11-1.94,1.7-2.89a12,12,0,0,0,1.83-6.31L71.87,57A91.83,91.83,0,0,1,92.94,45.17l27.15,15.19a11.92,11.92,0,0,0,6.15,1.52c1.14,0,2.3,0,3.44,0a12.08,12.08,0,0,0,6.14-1.51L163,45.18A92.27,92.27,0,0,1,184.12,57l.11,30.24a12,12,0,0,0,1.83,6.32c.58.94,1.16,1.91,1.7,2.88A11.92,11.92,0,0,0,192.3,101l26.9,15.33A86.53,86.53,0,0,1,219.23,139.61Z',
  'chart-bar':
    'M224,196h-4V40a12,12,0,0,0-12-12H152a12,12,0,0,0-12,12V76H96A12,12,0,0,0,84,88v36H48a12,12,0,0,0-12,12v60H32a12,12,0,0,0,0,24H224a12,12,0,0,0,0-24ZM164,52h32V196H164Zm-56,48h32v96H108ZM60,148H84v48H60Z',
  'floppy-disk':
    'M222.14,69.17,186.83,33.86A19.86,19.86,0,0,0,172.69,28H48A20,20,0,0,0,28,48V208a20,20,0,0,0,20,20H208a20,20,0,0,0,20-20V83.31A19.86,19.86,0,0,0,222.14,69.17ZM164,204H92V160h72Zm40,0H188V156a20,20,0,0,0-20-20H88a20,20,0,0,0-20,20v48H52V52H171l33,33ZM164,84a12,12,0,0,1-12,12H96a12,12,0,0,1,0-24h56A12,12,0,0,1,164,84Z',
  'upload-simple':
    'M228,144v64a12,12,0,0,1-12,12H40a12,12,0,0,1-12-12V144a12,12,0,0,1,24,0v52H204V144a12,12,0,0,1,24,0ZM96.49,80.49,116,61v83a12,12,0,0,0,24,0V61l19.51,19.52a12,12,0,1,0,17-17l-40-40a12,12,0,0,0-17,0l-40,40a12,12,0,1,0,17,17Z',
  'arrow-left':
    'M228,128a12,12,0,0,1-12,12H69l51.52,51.51a12,12,0,0,1-17,17l-72-72a12,12,0,0,1,0-17l72-72a12,12,0,0,1,17,17L69,116H216A12,12,0,0,1,228,128Z',
} as const;
type Name = keyof typeof PHOSPHOR_BOLD;
const NAMES = Object.keys(PHOSPHOR_BOLD) as Name[];

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const attr = (markup: string, name: string) =>
  new RegExp(`<svg\\b[^>]*\\s${name}="([^"]*)"`).exec(markup)?.[1];

describe('Icon (request.md:100, :102)', () => {
  it.each(NAMES)('%s renders the Phosphor bold path', (name) => {
    const html = renderToString(<Icon name={name} />);
    expect(attr(html, 'viewBox')).toBe('0 0 256 256');
    expect(html).toContain(`d="${PHOSPHOR_BOLD[name]}"`);
  });

  // request.md:82: icons add nothing to VoiceOver; the button text stays the accessible name.
  it.each(NAMES)('%s is hidden from assistive tech and takes the text colour', (name) => {
    const html = renderToString(<Icon name={name} />);
    expect(attr(html, 'aria-hidden')).toBe('true');
    expect(attr(html, 'focusable')).toBe('false');
    expect(html.toLowerCase()).toContain('currentcolor');
  });
});

describe('Phosphor licence ships with the icons (request.md:95, :102)', () => {
  it('is the MIT licence naming Phosphor Icons', () => {
    const licence = readFileSync(new URL('./icons/LICENSE-phosphor.md', import.meta.url), 'utf8');
    expect(licence).toContain('MIT License');
    expect(licence).toContain('Copyright (c) 2023 Phosphor Icons');
    expect(licence).toContain('Permission is hereby granted, free of charge');
  });
});

// request.md:82 "Keep ... VoiceOver labels": whatever icons the buttons gain, each button's text is
// unchanged and any SVG inside it is aria-hidden. Guards: these pass before the change too.
const buttons = (markup: string) => [...markup.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)];
const label = (inner: string) =>
  inner
    .replace(/<svg\b[\s\S]*?<\/svg>/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const svgsHidden = (markup: string) =>
  buttons(markup).every(([, inner]) =>
    [...inner.matchAll(/<svg\b[^>]*>/g)].every(([tag]) => /\saria-hidden="true"/.test(tag)),
  );
const labels = (markup: string) => buttons(markup).map(([, inner]) => label(inner));

const card = (key: string): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
});
const today = (cards: StoredCard[]) =>
  renderToString(
    <TodayView
      state={{ status: 'ready', day: undefined, cards, streak: 0 }}
      {...{ onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} }}
      {...{ backupDue: true, onBackup: () => {}, onSettings: () => {} }}
    />,
  );

describe('button labels unchanged (request.md:82)', () => {
  it.each([
    [
      'Today with cards',
      today([card('a'), card('b')]),
      // M7 T1.3: Backup's tile carries its sub-line ("Backup, never saved").
      ['Back up now', 'Stats', 'Import cards', 'Settings'],
    ],
    [
      'Today without cards',
      today([]),
      ['Back up now', 'Restore a backup', 'Import cards', 'Settings'],
    ],
  ])('%s keeps its button labels and hides any icon', (_screen, html, expected) => {
    expect(labels(html)).toEqual(expect.arrayContaining(expected));
    expect(svgsHidden(html)).toBe(true);
  });

  const backs: [string, () => ComponentChildren][] = [
    [
      'Stats',
      () => (
        <StatsView
          state={undefined}
          cards={[]}
          streak={0}
          now={0}
          onBack={() => {}}
          onRetry={() => {}}
        />
      ),
    ],
    [
      'Settings',
      () => <SettingsView settings={DEFAULT_SETTINGS} onChange={() => {}} onBack={() => {}} />,
    ],
    [
      'Backup',
      () => (
        <BackupView
          {...{ save: undefined, lastBackupAt: undefined, saving: false, result: undefined }}
          {...{ onSave: () => {}, onDownload: () => {}, onBack: () => {} }}
          {...{ installed: true, snapshot: undefined, restore: { status: 'idle' } }}
          {...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} }}
        />
      ),
    ],
  ];
  it.each(backs)('%s still has a button labelled exactly "Back", any icon hidden', (_s, view) => {
    const html = renderToString(<>{view()}</>);
    expect(labels(html)).toContain('Back');
    expect(svgsHidden(html)).toBe(true);
  });
});

// Plan step 4 rule: a button that opens Stats, Backup, Import or Settings shows that screen's icon.
// M7 T1.3 retired it for Today's bottom tiles (the design's tiles carry no icon); the Stats shortcut
// and the backup reminder keep theirs.
describe('which buttons carry which icon (plan step 4)', () => {
  const iconOf = (html: string, text: string) => {
    const hit = buttons(html).find(([, inner]) => label(inner) === text);
    const d = hit && /<path d="([^"]+)"/.exec(hit[1])?.[1];
    return (Object.keys(PHOSPHOR_BOLD) as (keyof typeof PHOSPHOR_BOLD)[]).find(
      (n) => PHOSPHOR_BOLD[n] === d,
    );
  };
  it.each([
    ['Stats', 'chart-bar', today([card('a')])],
    ['Back up now', 'floppy-disk', today([card('a')])],
  ])('Today: %s shows %s', (text, icon, html) => {
    expect(iconOf(html, text)).toBe(icon);
  });
});

// GAME_ICONS' icons, a Keep going row's mark (from game-colours.test and unscramble-colour.test).
// LT2b: list-checks, keyboard, link-simple and tiles went with Keep going's extra rows (their only use).
describe('game icons', () => {
  it.each(['cards'] as IconName[])('%s renders an svg path', (name) => {
    const html = renderToString(<Icon name={name} />);
    expect(html).toMatch(/^<svg\b/);
    expect(html).toMatch(/<path d="M[^"]+"/);
  });
});
