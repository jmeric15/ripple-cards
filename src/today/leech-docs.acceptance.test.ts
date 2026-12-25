import { describe, expect, it } from 'vitest';

// Acceptance, plan step 3 (docs). request.md:57-58 "A word missed 6 or more times gets a nudge to
// rewrite it or add a hint, linking to the edit form"; request.md:104 the nudge's words. Where it's
// written (README after the Edit word paragraph; an iPhone checklist line) is plan step 3's.
//
// 16.1 (feat/fix-word, plan v3 Step 3): the nudge paragraph and its checklist item describe the
// stuck note instead. Sources: request.md:25-27 → design.md:62-63 "After a word's **4th miss** …
// its answer offers **Fix this word** (opens the edit form …), with Next beside it";
// ripple-m13-16-plan.md:156-158 'the miss shows "This is your 4th miss of this word · An example,
// a hint or a note often makes it stick." and **Fix this word** beside Next (the edit form) …
// README'; :269-270 every part adds its iPhone checks. plan.md Step 3 (:67-74) README (:395-398,
// the nudge paragraph) and the checklist item (:334-337) rewritten as a Milestone 16 item.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
// From the Edit word paragraph up to the next one on its own topic (Undo, at base).
const editAt = readme.indexOf('**Edit word** sits under Next');
const section = readme.slice(editAt, readme.indexOf('**Undo** sits', editAt));

describe('docs for stuck words (16.1 plan Step 3)', () => {
  // 16.1 changed (plan Step 3): was "a word missed 6 or more times gets a nudge to rewrite it or add
  // a hint". Now, still after Edit word (the nudge paragraph's place, plan :67): the 4th miss or
  // more (design.md:62), the note's two lines (ms:156-157), **Fix this word** beside Next (ms:157)
  // opening the same form as Edit word (design.md:62-63 "opens the edit form"; plan :69).
  it('the README, after Edit word, says the 4th miss or more shows the note and **Fix this word** beside Next, which opens the same form', () => {
    expect(editAt).toBeGreaterThanOrEqual(0);
    expect(section).toMatch(/\b(4th|fourth)\b/i);
    expect(section).toMatch(/This is your (Nth|4th|\w+) miss of this word/);
    expect(section).toContain('An example, a hint or a note often makes it stick.');
    expect(section).toMatch(
      /\*\*Fix this word\*\*[^.]*\bbeside Next\b|\bNext\b[^.]*\bbeside\b[^.]*\*\*Fix this word\*\*/,
    );
    expect(section).toMatch(/\bsame form\b|\bedit form\b/i);
    expect(section).not.toMatch(/\b(6|six) or more times\b/i);
  });

  // 16.1 changed (plan Step 3 :71-73): was "a Milestone 8 check for the nudge at 320 pt". Now a
  // Milestone 16 check: the 4th miss shows the note and Fix this word beside Next, side by side
  // from 375 pt, Fix this word over Next at 320 pt, fitting with I was right on a typed miss, light
  // and dark (design.md:63 "with Next beside it"; request.md:34-35 "dark mode designed").
  it('the iPhone checklist has a Milestone 16 check for the note and Fix this word at 375 and 320 pt, with I was right, light and dark', () => {
    const lines = checklist.split('- [ ]').filter((l) => l.includes('Milestone 16'));
    const check = (l: string) =>
      /\b(4th|fourth) miss\b/i.test(l) &&
      l.includes('Fix this word') &&
      /\bside by side\b/i.test(l) &&
      l.includes('375 pt') &&
      l.includes('320 pt') &&
      /\b(over|above) Next\b/.test(l) &&
      l.includes('I was right') &&
      /\blight and dark\b/i.test(l);
    expect(lines.some(check)).toBe(true);
  });
});
