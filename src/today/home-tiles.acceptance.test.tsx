import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import { stylesheets } from './fixtures';

// Acceptance, plan.md Step 2 (M6 tiles). M7 T1.3 made the tiles neutral and moved Words, Add and
// Stats under Start: the tile sets, styles and docs now live in more-tiles.acceptance,
// shortcuts.acceptance and shortcuts-docs.acceptance. The grid's layout is unchanged.
describe('tile grid CSS (plan.md Step 2)', () => {
  const rules = parse(stylesheets());
  const of = (selector: string) => new Map(decls(rules, (s) => s === selector));

  it('.today-nav wraps three per row and centres a short last row', () => {
    const d = of('.today-nav'); // plan.md:34-36
    expect(d.get('display')).toBe('flex');
    expect(d.get('flex-wrap')).toBe('wrap');
    expect(d.get('justify-content')).toBe('center');
    const child = decls(rules, (s) => s.startsWith('.today-nav >'));
    expect(child.some(([p, v]) => /^flex(-basis)?$/.test(p) && /\/\s*3\)/.test(v))).toBe(true);
    expect(
      rules.some((r) => r.selectors.some((s) => s.includes(':last-child:nth-child(odd)'))),
    ).toBe(false);
  });
});
