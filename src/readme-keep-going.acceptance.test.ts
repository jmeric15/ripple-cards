import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 4 (docs): README Today gets a "Keep going" paragraph (D10, C2) and the
// iPhone checklist checks it under Today and Round done and Day complete. request.md:7 "Keep going"
// after Day complete, never unticking the day: learn new cards.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const keepGoing = (text: string) => {
  const at = text.indexOf('Keep going');
  return at < 0 ? '' : text.slice(at, at + 900);
};

describe('README Today section: Keep going', () => {
  const paragraph = keepGoing(section(readme, 'Today'));

  it.each([
    ['names the Keep going card', /Keep going/],
    ['says it comes after the day is complete', /Day complete|day is complete|finished/i],
    ['says the day stays complete (streak and ring unchanged)', /stays (done|complete)/i],
    ['says the words are new words learnt beyond the daily cap', /new words?/i],
    ['says each extra word adds to later reviews (D10)', /later reviews|comes? back/i],
    ['says a day with nothing due gets no Keep going (C2)', /nothing (was )?due/i],
  ])('%s', (_, pattern) => {
    expect(paragraph).toMatch(pattern);
  });
});

describe('iPhone checklist: Keep going', () => {
  it.each([['Today'], ['Round done and Day complete']])('the %s section checks it', (heading) => {
    expect(section(checklist, heading)).toMatch(/Keep going/);
  });
});

// M16 16.2 plan v3 Step 3 (docs). Design :73-75 "Tiles, each with what it does and how long: …
// **Learn 5 more words** (counts), **Practise weak words** (saves nothing)"; milestone plan
// :159-160 "Tiles with what each does and how long: Learn 5 more words (counts; new-word block
// 10 → 5)".
// Plan Step 3: "README :295-310: Keep going's card holds tiles, each with what it does and its
// minutes; **Learn 5 more words** (up to 5, or as many as are left) …"; "Checklist: the Keep going
// items (:176-179 …; :294 Learn starts Test it first; :512 Learn opens the intro) say 'Learn 5 more
// words' … A Milestone 16 item: the tiles at 320 and 390 pt in light and dark (name and line wrap,
// minutes on one line), and VoiceOver reads each tile as one phrase: name, line, minutes."
// (readme-no-round-size checks "Learn 5 more words** … up to 5"; colour-roles-docs keeps Practise
// "outlined".)
describe('Keep going tiles in the docs (16.2 plan Step 3)', () => {
  /** The README paragraph starting "**Keep going**" (blank-line separated), whitespace collapsed. */
  const keepGoingParagraph =
    readme
      .split(/\n\s*\n/)
      .map(flat)
      .find((p) => p.startsWith('**Keep going**')) ?? '';
  /** Every checklist item (ticked or not), whitespace collapsed. */
  const items = flat(checklist).split(/(?=- \[[ x]\] )/);

  it("the README's Keep going paragraph says the card holds tiles, each with its minutes", () => {
    expect(keepGoingParagraph).toMatch(/\btiles?\b/i);
    expect(keepGoingParagraph).toMatch(/\bminutes?\b/i);
    expect(keepGoingParagraph).toContain('**Learn 5 more words**');
  });

  it('neither the README nor the checklist still says "Learn N new words"', () => {
    expect(flat(readme)).not.toMatch(/Learn N new words/);
    expect(flat(checklist)).not.toMatch(/Learn N new words/);
  });

  // Plan Step 3: :176-179 (Today), :294 (Test it first), :512 (Round done and Day complete)
  it.each([['Today'], ['Test it first'], ['Round done and Day complete']])(
    'the checklist %s section names Keep going\'s "Learn 5 more words"',
    (heading) => {
      expect(section(checklist, heading)).toContain('Learn 5 more words');
    },
  );

  it('a Milestone 16 item checks the tiles at 320 and 390 pt, light and dark', () => {
    const found = items.filter(
      (i) => /Milestone 16/.test(i) && /\btiles?\b/i.test(i) && /\b320\b/.test(i),
    );
    expect(found.some((i) => /\b390\b/.test(i) && /light and dark/i.test(i))).toBe(true);
    expect(found.some((i) => /wrap/i.test(i) && /one line/i.test(i))).toBe(true);
  });

  it('an item checks VoiceOver reads each tile as one phrase: name, line, minutes', () => {
    expect(
      items.some(
        (i) =>
          /VoiceOver/.test(i) && /\btiles?\b/i.test(i) && /phrase/i.test(i) && /minutes/.test(i),
      ),
    ).toBe(true);
  });
});
