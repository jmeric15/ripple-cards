import { describe, expect, it } from 'vitest';

// Acceptance, 18.1 plan v4 Step 4 (Docs); lands with Step 4. Where the words go and what they say
// is plan.md (v4) lines 81-83 (cited plan:N): "a checklist item (Milestone 18, Install section):
// save a backup before your next Reload of any update (r2-4), then check that the Home Screen app
// opens with every word, today's progress and the streak", and plan:106-107 (the backup before the
// next Reload). request.md:42 "stored data fixed forward"; request.md plan gate → milestone plan
// 18.1 (lines 246-258), 246 "One-way: database 2 → 3". Loose on wording.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const installSection =
  readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8')
    .split(/^## /m)
    .find((s) => s.startsWith('Install, icon and launch\n')) ?? '';
const m18Items = installSection
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat)
  .filter((item) => /Milestone 18/.test(item));
/** The Milestone 18 Install items matching every pattern. */
const items = (...patterns: RegExp[]) =>
  m18Items.filter((item) => patterns.every((p) => p.test(item)));

describe('iPhone checklist, Install section: the Milestone 18 update item (plan Step 4)', () => {
  it.each<[string, RegExp[]]>([
    // plan:81-82, 106-107 "save a backup before your next Reload of any update"
    [
      'save a backup before the next Reload of an update',
      [/backup/i, /before/i, /Reload/, /update/i],
    ],
    // plan:82-83 "then check that the Home Screen app opens with every word"
    ['the Home Screen app then opens with every word', [/backup/i, /Home Screen/i, /\bwords?\b/i]],
    // plan:83 "today's progress and the streak"
    ["today's progress and the streak intact", [/backup/i, /progress/i, /streak/i]],
  ])('names %s', (_, patterns) => {
    expect(items(...patterns)).not.toHaveLength(0);
  });

  // plan:81-83: one item says all of it, so the backup and the checks after it read together
  it('says it in one item', () => {
    expect(
      items(/backup/i, /Reload/, /update/i, /Home Screen/i, /\bwords?\b/i, /progress/i, /streak/i),
    ).not.toHaveLength(0);
  });
});
