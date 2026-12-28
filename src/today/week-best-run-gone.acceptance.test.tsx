import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deck, elements, keys, props, ready, shown, stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT1 plan.md step 3. request.md (prompt) "Remove from Today: … This week, the
// Tomorrow card and the "Best run so far" line"; WhatGoes board "Best run so far | The line under
// the rows | Goes", "This week | Stats keeps Your week and the heatmap | Goes"; prompt "Remove the
// code, CSS …  that only the removed sections use". Each state showed the section at base.
const render = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
// Two right answers in a row today (a run of 2), the day in progress; and every card answered.
const inProgress = ready(deck(4), keys(2));
const done = ready(deck(4), keys(4));

describe('This week and Best run so far leave Today (LT1 step 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 2, 10, 12));
  });
  afterEach(() => vi.useRealTimers());

  it.each([
    ['in progress', inProgress],
    ['Day complete', done],
  ])('no This week card (%s)', (_, state) => {
    const markup = render(state);
    expect(elements(markup, 'week')).toEqual([]);
    expect(markup).not.toMatch(/<h2\b[^>]*>\s*This week\s*<\/h2>/);
    expect(shown(markup)).not.toMatch(/in the last 7 days|since Monday/);
  });

  it.each([
    ['in progress', inProgress],
    ['Day complete', done],
  ])('no "Best run so far" line (%s)', (_, state) => {
    expect(shown(render(state))).not.toMatch(/best run/i);
  });

  it('no stylesheet rule styles This week or the Best run line', () => {
    expect(stylesheets()).not.toMatch(/\.week\b|\.week__|\.today-job__run\b/);
  });
});
