import { describe, expect, it } from 'vitest';

// Acceptance, plan step 7 ("### 7. Docs"). request.md "This PR": "Search, then each word with its
// next review date. Tap a word to edit it. Archive and unarchive from here. Archive comes with an
// undo toast"; 5.5 "Ripple never deletes outright". The points listed are plan step 7's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
/** The README paragraph that starts with the bold name. */
const paragraph = (name: string) => {
  const raw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  return flat(raw.split(/\n\s*\n/).find((p) => p.trimStart().startsWith(`**${name}**`)) ?? '');
};
/** The checklist's Milestone 5 lines that mention the Word list or its toast. */
const wordListChecks = () =>
  checklist
    .split('- [ ]')
    .filter((line) => /Word list|Undo|Unarchive|toast/.test(line))
    .join(' ');

describe('README: the Word list (plan step 7)', () => {
  it('a **Word list** paragraph covers search, next review, edit, Undo, Unarchive, never deleted', () => {
    const text = paragraph('Word list');
    for (const pattern of [
      /search/i,
      /next review/i,
      /edit/i,
      /undo/i,
      /unarchive/i,
      /never delet|isn't deleted|not deleted/i,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });

  it("the Add a word paragraph's archived hint points at the Word list", () => {
    expect(paragraph('Add a word')).toContain('Word list');
    expect(readme).not.toMatch(/archived one says to paste it with its meaning/);
  });
});

describe('iPhone checklist: the Word list (plan step 7)', () => {
  // light and dark; search with an accent; archive then Undo; unarchive; VoiceOver hears the
  // toast; the toast doesn't overlap the update bar
  it("covers each of the plan's Word list checks", () => {
    const checks = wordListChecks();
    for (const pattern of [
      /light and dark/i,
      /accent|caf[eé]/i,
      /Undo/,
      /Unarchive/,
      /VoiceOver/,
      /update (bar|prompt)/i,
    ])
      expect(checks, String(pattern)).toMatch(pattern);
  });
});
