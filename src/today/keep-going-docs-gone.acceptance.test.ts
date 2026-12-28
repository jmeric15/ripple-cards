import { describe, expect, it } from 'vitest';

// Acceptance, LT2b plan step 4 "Docs" (and step 5's checklist wording). request.md:20-21 Keep
// going, Learn N more words and the extra rounds' rows leave the app; :39-40 "Update README (Today,
// Keep going, …) and docs/iphone-checklist.md in the parts that change them; remove the items for
// removed sections." Matched case-insensitively; "More new words" was the extra rows' name.

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const DOCS = ['../../README.md', '../../docs/iphone-checklist.md'];
const GONE: [string, RegExp][] = [
  ['Keep going', /Keep going/i],
  ['Learn N more words', /Learn (N |\d+ )?more words?/i],
  ['More new words', /More new words/i],
];

describe('README and the iPhone checklist no longer describe Keep going', () => {
  it.each(DOCS.flatMap((doc) => GONE.map(([name, re]) => [doc, name, re] as const)))(
    '%s: no %s',
    (doc, _name, re) => {
      expect(read(doc).match(re)?.[0]).toBeUndefined();
    },
  );
});

// Plan step 5: checklist "just before the first typed word" → "first Typing word".
describe("the checklist names the Typing game's first word", () => {
  it('says "just before the first Typing word", not "first typed word"', () => {
    const checklist = read('../../docs/iphone-checklist.md');
    expect(checklist).not.toContain('just before the first typed word');
    expect(checklist).toContain('just before the first Typing word');
  });
});
