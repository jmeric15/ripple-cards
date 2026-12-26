import { describe, expect, it } from 'vitest';

// Acceptance, 19.2 plan v3 Steps 2.4 (README) and 2.5 (iPhone checklist). milestone:N =
// .git/ripple-m17-20-plan.md line N. Loose on wording the milestone doesn't fix.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const m19Items = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat)
  .filter((item) => /Milestone 19/.test(item));

describe('README: importing an Anki deck (plan Step 2.4)', () => {
  it.each<[string, RegExp]>([
    // milestone:352 the picker takes .apkg
    ['an Anki deck (.apkg)', /Anki.{0,40}\.apkg/],
    // milestone:367 "desktop: File → Export → Anki Deck Package"
    ['File → Export', /File → Export/],
    ['Anki Deck Package', /Anki Deck Package/],
    // milestone:367-368 "AnkiMobile: Export"
    ['AnkiMobile', /AnkiMobile/],
    // milestone:368 "either export setting works"; the setting's name: milestone:104
    ['the "Support older Anki versions" setting', /Support older Anki versions/],
    // milestone:357-358 cloze notes skipped
    ['cloze notes', /cloze/i],
    // milestone:363-364 and request.md:55-58: Anki's review history isn't carried
    ['review history', /review history/i],
    // milestone:338-339 .gitignore gained *.apkg; README.md:11 lists what it blocks
    ['*.apkg among what .gitignore blocks', /`\.gitignore` blocks.{0,80}`\*\.apkg`/],
  ])('names %s', (_, pattern) => {
    expect(readme).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 19 import items (plan Step 2.5)', () => {
  // milestone:383-385 "pick an `.apkg` in Files, import a real deck (a shared deck from AnkiWeb,
  // and one exported from AnkiMobile or desktop with default settings), a deck with lots of audio"
  it.each<[string, RegExp[]]>([
    ['picking an .apkg in Files', [/\.apkg/, /\bFiles\b/]],
    ['a shared deck from AnkiWeb', [/AnkiWeb/]],
    ['a deck exported with default settings', [/default settings/i]],
    ['a deck with lots of audio', [/audio/i]],
  ])('has an item for %s', (_, patterns) => {
    expect(m19Items.some((item) => patterns.every((p) => p.test(item)))).toBe(true);
  });
});
