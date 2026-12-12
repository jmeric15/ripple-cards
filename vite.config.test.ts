import { describe, expect, it } from 'vitest';
import config from './vite.config';

describe('vite config', () => {
  // request.md:60 "a GitHub Pages deploy workflow for the /ripple-cards/ subpath";
  // request.md:46 "GitHub Pages"; request.md:50 repo jmeric15/ripple-cards.
  it('builds for the /ripple-cards/ Pages subpath', () => {
    expect(config).toMatchObject({ base: '/ripple-cards/' });
  });
});
