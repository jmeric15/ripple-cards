import { describe, expect, it } from 'vitest';

// Acceptance, 17.3 plan v1 Step 4 (Docs); lands with Step 4. Only the words that step names:
// "README's Paste a list paragraph (from Quizlet: the export steps; a line without a tab in a tab
// paste continues the line above). Checklist Milestone 17 **mine** item: on the iPhone, paste a
// real Quizlet set's export (Tab, New line, Copy text) into Paste a list: every term is one card
// with its whole definition, including one that runs onto a second line." request.md:16 "Also check
// that a real Quizlet export imports"; plan-gate Q4 "a real paste is a mine check at M17's end".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const pasteParagraph = flat(
  readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .split(/\n\s*\n/)
    .find((p) => p.startsWith('**Paste a list**')) ?? '',
);
const m17Items = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat)
  .filter((item) => /Milestone 17/.test(item));

describe("README: Paste a list's Quizlet steps (plan Step 4)", () => {
  it.each<[string, RegExp]>([
    ['Quizlet', /Quizlet/],
    ['Export', /Export/],
    ['Tab', /\bTab\b/],
    ['New line', /New line/],
    ['Copy text', /Copy text/],
    ['a line without a tab continues the line above', /without a tab.*continues the line above/i],
  ])('names %s', (_, pattern) => {
    expect(pasteParagraph).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 17 Quizlet item (plan Step 4)', () => {
  it('has an item to paste a real Quizlet export into Paste a list', () => {
    const patterns = [
      /real Quizlet/i,
      /\bTab\b/,
      /New line/,
      /Copy text/,
      /Paste a list/,
      /one card/i,
      /whole definition/i,
      /second line/i,
    ];
    expect(m17Items.filter((item) => patterns.every((p) => p.test(item)))).not.toEqual([]);
  });
});
