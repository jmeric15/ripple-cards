import { describe, expect, it } from 'vitest';

// Acceptance, plan step 3 (docs): the README paragraph after Edit word and the iPhone checklist.
// request.md:44-46 "6.3 Undo the last answer. Reverts the schedule, the log entry and the day's
// answer in one transaction. Available until the next answer."; request.md:92 (Gate 1) "until the
// next answer or leaving the round; not on a matching board".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The paragraph on a round's Undo (Word list's archive **Undo** is another one). */
const undoParagraph = () =>
  flat(readme.split(/\n\s*\n/).find((p) => /\*\*Undo\*\*/.test(p) && /round/.test(p)) ?? '');

describe('README: Undo (plan step 3)', () => {
  it('has a paragraph on **Undo**, after the Edit word one', () => {
    expect(undoParagraph()).not.toBe('');
    const at = flat(readme).indexOf(undoParagraph());
    expect(at).toBeGreaterThan(flat(readme).indexOf('**Edit word** sits'));
  });

  // request.md:45 "Reverts the schedule, the log entry and the day's answer"
  it('says it takes back the saved answer, its log entry included', () => {
    expect(undoParagraph()).toMatch(/last/i);
    expect(undoParagraph()).toMatch(/log/i);
  });

  // request.md:46 "Available until the next answer"; :92 "not on a matching board"
  it('says when it goes: the next answer, a matching board', () => {
    expect(undoParagraph()).toMatch(/next answer/i);
    expect(undoParagraph()).toMatch(/matching/i);
  });
});

describe('iPhone checklist: Undo (plan step 3)', () => {
  it("has a VoiceOver check of the Undo button's name", () => {
    const items = checklist.split(/\n(?=- \[)/).map(flat);
    expect(items.some((i) => /VoiceOver/.test(i) && i.includes('Undo last answer'))).toBe(true);
  });
});
