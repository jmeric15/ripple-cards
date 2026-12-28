import { describe, expect, it } from 'vitest';

// Acceptance, LT2a plan step 4 "Docs". request.md:20-21 Review ahead, Practise weak words and
// Words you mix up leave the app; :39-40 "Update README (Today, Keep going, …) and
// docs/iphone-checklist.md in the parts that change them; remove the items for removed sections."
// Each extra is matched by its tile name and its short name, case-insensitively.

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const DOCS = ['../../README.md', '../../docs/iphone-checklist.md'];
const EXTRAS: [string, RegExp][] = [
  ['Review ahead', /Review (N|\d+) cards? ahead|Review ahead/i],
  ['Practise weak words', /Practise (N |\d+ )?weak words?/i],
  ['Words you mix up', /Words you mix up/i],
];

describe('README and the iPhone checklist no longer describe the three practice extras', () => {
  it.each(DOCS.flatMap((doc) => EXTRAS.map(([name, re]) => [doc, name, re] as const)))(
    '%s: no %s',
    (doc, _name, re) => {
      expect(read(doc).match(re)?.[0]).toBeUndefined();
    },
  );
});
