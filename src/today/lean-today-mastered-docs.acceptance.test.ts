import { describe, expect, it } from 'vitest';

// Acceptance, LT3 plan Step 4 (docs). request.md:38-40 "Update README (Today, …) and
// docs/iphone-checklist.md in the parts that change them; remove the items for removed sections";
// request.md:26-29 Words mastered takes over Your words' level counts and the Your words card goes;
// request.md:30 "Backup, Import cards and Settings become one quiet line of text links";
// request.md:37 VoiceOver. Key phrases only: the wording is the implementer's.
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = README.slice(todayStart, README.indexOf('\n## ', todayStart + 1));
const PARAGRAPHS = TODAY_SECTION.split(/\n\s*\n/).map(flat);
// Each check with its wrapped continuation lines joined, so a wrapped item reads as one.
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat);
const LEVELS = ['Meet', 'Recognise', 'Build', 'Recall', 'Master'];

describe('README (plan Step 4)', () => {
  it('[guard] has a ## Today section', () => {
    expect(todayStart).toBeGreaterThan(-1);
  });

  // request.md:27 "The Your words card goes".
  it('no longer describes a Your words card anywhere', () => {
    expect(flat(README).match(/.{0,60}\bYour words\b.{0,60}/g)).toBeNull();
  });

  // request.md:30, :120 the tiles fold into a line of links.
  it("Today's section no longer describes the bottom tiles", () => {
    const today = flat(TODAY_SECTION);
    expect(today.match(/.{0,40}plain tiles.{0,40}/)).toBeNull();
    expect(today.match(/.{0,40}\bthe tiles are\b.{0,40}/)).toBeNull();
    expect(today.match(/.{0,40}short last row is centred.{0,40}/)).toBeNull();
  });

  // request.md:26-27 Words mastered gains the level counts, names and "Your journey ›".
  it('a Today paragraph has Words mastered with each level and Your journey', () => {
    const found = PARAGRAPHS.filter(
      (p) =>
        /Words mastered/.test(p) && LEVELS.every((l) => p.includes(l)) && /Your journey/.test(p),
    );
    expect(found).not.toEqual([]);
  });

  // request.md:30-31 one line of links: Backup ("saved…"), Import cards, Settings; the no-words cases.
  it('a Today paragraph describes the line of links: Backup, Import cards, Settings', () => {
    const found = PARAGRAPHS.filter(
      (p) =>
        /\blinks?\b/.test(p) &&
        ['Backup', 'Import cards', 'Settings', 'saved'].every((w) => p.includes(w)),
    );
    expect(found).not.toEqual([]);
    expect(found.some((p) => /Restore a backup/.test(p) && /Add a word/.test(p))).toBe(true);
  });
});

describe('iPhone checklist (plan Step 4)', () => {
  // request.md:40 "remove the items for removed sections".
  it('no item checks a Your words card', () => {
    expect(ITEMS.filter((i) => /\bYour words\b/.test(i))).toEqual([]);
  });

  it('no item checks the bottom tiles', () => {
    expect(
      ITEMS.filter((i) => /bottom tiles|With 4 or 5 tiles|inside its tile; a wrapped row/.test(i)),
    ).toEqual([]);
  });

  // request.md:26 the level counts in Words mastered; request.md:37 VoiceOver, 320 px, large text.
  it('an item checks Words mastered with its level counts', () => {
    const found = ITEMS.filter(
      (i) => /Words mastered/.test(i) && LEVELS.every((l) => i.includes(l)),
    );
    expect(found).not.toEqual([]);
  });

  it('an item checks VoiceOver reading Words mastered as one phrase with the level counts', () => {
    const found = ITEMS.filter(
      (i) => /Words mastered/.test(i) && /VoiceOver/.test(i) && /\d+ Meet, \d+ Recognise/.test(i),
    );
    expect(found).not.toEqual([]);
  });

  // request.md:30, :37 the links line, and VoiceOver reading each link's name.
  it('an item checks the line of links (Backup, Import cards, Settings)', () => {
    const found = ITEMS.filter(
      (i) =>
        /\blinks?\b/.test(i) && ['Backup', 'Import cards', 'Settings'].every((w) => i.includes(w)),
    );
    expect(found).not.toEqual([]);
  });
});
