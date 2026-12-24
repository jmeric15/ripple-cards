import { describe, expect, it } from 'vitest';
import { deck, props, ready } from './fixtures';
import { buttons, text } from './testVnodes';
import { TodayView } from './TodayScreen';

// Acceptance, M14 14.1 plan step 1: "I have 5 minutes" is gone from Today and from the docs.
// request.md:30-31 the user deleted the "I have 5 minutes" button from the Today mock-up by hand;
// request.md:42-44 plan gate Q1 "drop all three from Today and delete the 5-minute code", picked.
const LABEL = 'I have 5 minutes';
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
/** The sentences of a doc that mention the button, so a failure shows them, not the whole doc. */
const mentions = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/\s+/g, ' ')
    .split('. ')
    .filter((sentence) => sentence.includes(LABEL));

describe('Today without "I have 5 minutes" (plan step 1)', () => {
  // 40 multiple-choice reviews are guessed at more than 5 minutes; before 14.1 the button showed
  // from 38 (git show c8c19ec:src/today/quick-today.test.tsx).
  it('has no "I have 5 minutes" button with more than 5 minutes of cards left', () => {
    const labels = buttons(TodayView(props(ready(deck(40))))).map(text);
    expect(labels).not.toContainEqual(expect.stringContaining(LABEL));
  });

  // request.md:42 "delete the 5-minute code": the docs that describe it go with it.
  it('README and the iPhone checklist no longer mention "I have 5 minutes"', () => {
    const docs = {
      readme: mentions('../../README.md'),
      checklist: mentions('../../docs/iphone-checklist.md'),
    };
    expect(docs).toEqual({ readme: [], checklist: [] });
  });
});
