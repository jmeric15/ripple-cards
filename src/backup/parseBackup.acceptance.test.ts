import { describe, expect, it } from 'vitest';
import fixture from './fixtures/v1-backup.json';
import { parseBackup } from './format';

// Acceptance, plan.md Step 2: "Backup checkDay: `typing` is undefined or a text list". The message
// names the bad path, as for every other day field.
const edited = (path: (string | number)[], value: unknown) => {
  const backup = structuredClone(fixture) as unknown as Record<string | number, unknown>;
  let at = backup;
  for (const key of path.slice(0, -1)) at = at[key] as typeof backup;
  at[path[path.length - 1]] = value;
  return backup;
};

describe('parseBackup day typing', () => {
  // plan.md:25–26 "undefined or a text list": a list of keys and an empty list both parse to
  // themselves; the committed fixture (no typing) still parses
  it.each([
    ['a list of keys', ['front:hola']],
    ['an empty list', []],
    ['no typing', undefined],
  ])('parses a day with %s', (_, typing) => {
    const backup = edited(['days', 0, 'typing'], typing);
    expect(parseBackup(JSON.stringify(backup))).toEqual({
      ok: true,
      backup: JSON.parse(JSON.stringify(backup)),
    });
  });

  // plan.md:25–26 anything else is refused, naming days[0].typing
  it.each([
    ['text', 'front:hola'],
    ['a list with a number', ['front:hola', 1]],
    ['null', null],
    ['an object', { 'front:hola': true }],
  ])('refuses typing as %s', (_, typing) => {
    const text = JSON.stringify(edited(['days', 0, 'typing'], typing));
    expect(parseBackup(text)).toEqual({
      ok: false,
      message: expect.stringMatching(/^days\[0\]\.typing/),
    });
  });
});
