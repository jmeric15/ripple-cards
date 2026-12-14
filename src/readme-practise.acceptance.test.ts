import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 3 (docs): "README (Keep going paragraph + practice), iPhone checklist."
// request.md:7 "Keep going" after Day complete ... or practise weak cards; request.md:18 "Practise
// weak cards (most-missed/least-stable, choice then typing, no schedule change)"; request.md:31–33
// "each asked as multiple choice and then typed; practice changes nothing stored".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** From the first "Keep going" in the README's Today section to the section's end. */
const keepGoing = () => {
  const today = section(readme, 'Today');
  const at = today.indexOf('Keep going');
  return at < 0 ? '' : today.slice(at);
};

describe('README Today section: Keep going practice (plan step 3)', () => {
  it.each([
    // D2 button label; README names buttons in bold with N ("Learn N new words")
    ['names the Practise button', /Practise N weak words/],
    // D1 "least-stable", "most-missed"; D2 "the words you find hardest"
    ['says which words: the weakest / hardest', /weak|hardest|least stable|most missed/i],
    // request.md:32 "each asked as multiple choice and then typed"
    ['says each is asked as multiple choice, then typed', /multiple choice[^.]*then[^.]*typ/i],
    // request.md:32–33 "practice changes nothing stored"; D2 "nothing is saved"
    ['says nothing is saved', /nothing is saved|saves nothing|isn't saved|not saved/i],
    // request.md:18 "no schedule change"
    ['says the schedule does not change', /schedule/i],
  ])('%s', (_, pattern) => {
    expect(keepGoing()).toMatch(pattern);
  });

  // PR 5's README says "the card also hides when no new word is left", which D2 makes untrue
  it('no longer says the card hides when no new word is left', () => {
    expect(keepGoing()).not.toMatch(/hides when no new word is left/);
  });
});

describe('iPhone checklist: Practise (plan step 3)', () => {
  it('checks the Practise button and its round', () => {
    expect(flat(checklist)).toMatch(/Practise/);
  });
});
