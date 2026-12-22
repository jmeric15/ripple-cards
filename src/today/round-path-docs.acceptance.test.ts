import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 2 (docs) and R1-8. request.md:34 "docs/iphone-checklist.md: new iPhone
// checks get added there"; request.md:40-42 the path's look and VoiceOver order.
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

describe('docs (6.7a Step 2: README Today, checklist path lines, R1-8)', () => {
  it('the README Today section describes the winding path of round nodes', () => {
    const readme = doc('../../README.md');
    const start = readme.indexOf('## Today');
    const today = readme.slice(start, readme.indexOf('\n## ', start + 1)).replace(/\s+/g, ' ');
    for (const re of [/winding path/i, /\bnodes?\b/i, /outlined/i]) expect(today).toMatch(re);
    expect(today).not.toMatch(/keep their own Start buttons/); // 6.6a's line: the node is the button
  });

  it('the iPhone checklist covers the path, taps, VoiceOver, extras, 320pt and large text', () => {
    // Each check with its wrapped continuation lines joined, so a wrapped item reads as one.
    const items = doc('../../docs/iphone-checklist.md')
      .split(/\n(?=\s*- \[ \]|\S)/)
      .filter((item) => /^\s*- \[ \]/.test(item))
      .map((item) => item.replace(/\s+/g, ' '));
    const has = (...res: RegExp[]) => items.filter((i) => res.every((re) => re.test(i)));
    const onPath = /\b(path|line|nodes?)\b/i;
    for (const re of [/\bdark\b/, /green/i, /dash/i, /Keep going|extra/i, /320/, /large text/i]) {
      expect(has(onPath, re), String(re)).not.toEqual([]);
    }
    expect(has(/\bnodes?\b/i, /\btap/i)).not.toEqual([]);
    expect(has(/VoiceOver/, /Start round N/)).not.toEqual([]);
  });
});
