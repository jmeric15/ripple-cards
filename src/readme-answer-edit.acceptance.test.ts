import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 ("### 5. Docs"). request.md:234 "An **Edit** button in a round's answer
// panel. The edit updates the session's copy of the card too."; request.md:237 "Editing a card
// never cuts it off from its history". The README's points are plan step 5's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = flat(
  readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
/** The README's Today section from its first "Edit word" on. */
const editPart = () => {
  const today = section(readme, 'Today');
  const at = today.indexOf('Edit word');
  return at < 0 ? '' : today.slice(at);
};

describe('README Today section: Edit word (plan step 5)', () => {
  it('names **Edit word** in the Today section', () => {
    expect(section(readme, 'Today')).toContain('**Edit word**');
  });

  it.each([
    // plan step 5 "in a round's answer panel"
    ['says it is in the answer panel', /answer panel/i],
    // plan step 5 "the answer counts as given"
    ['says the answer counts as given', /counts as (given|you gave it)|as given/i],
    // plan step 5 "the next card follows"
    ['says the next card follows', /next card/i],
    // plan step 5 "a later re-ask uses the edit"
    ['says a later re-ask uses the edit', /(re-ask|asked again)/i],
  ])('%s', (_, pattern) => {
    expect(editPart()).toMatch(pattern);
  });

  // plan step 5 "plus the line carried from PR 3: editing a file card's front gives it an id of its
  // own, so re-importing the old file brings the old front back as a new card"
  it("says editing a file card's front makes re-importing bring the old front back as a new card", () => {
    expect(flat(readme)).toMatch(/re-import[^.]*old front[^.]*new card/i);
  });
});

describe('iPhone checklist: Edit word (plan step 5)', () => {
  it('has a check for Edit word', () => {
    expect(checklist).toContain('Edit word');
  });

  // plan step 5 "Save moves on, and Cancel returns to the panel"
  it('covers Save and Cancel', () => {
    const at = checklist.indexOf('Edit word');
    const around = checklist.slice(at, at + 1500);
    expect(around).toMatch(/Save/);
    expect(around).toMatch(/Cancel/);
  });
});
