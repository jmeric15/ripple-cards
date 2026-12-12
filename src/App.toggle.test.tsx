import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { App, stepProgress } from './App';

const html = renderToString(<App />);

describe('showcase screen toggle', () => {
  // A tab role promises arrow-key navigation and a tab panel; a pill toggle is two pressed/unpressed buttons.
  it('uses pressed toggle buttons, not an incomplete tab pattern', () => {
    expect(html).not.toContain('role="tab');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
  });

  it('shows the secondary and ghost button kinds inside the screen, not only in the toggle', () => {
    const screen = html.slice(html.indexOf('screen-enter'));
    expect(screen).toContain('btn--secondary');
    expect(screen).toContain('btn--ghost');
  });
});

describe('stepProgress', () => {
  // Counting 0.2 steps in floats left 5.55e-17 after five presses down from 1: "0%" but not empty.
  it('reaches exactly 0 after five steps down from full, and stays there', () => {
    let steps = 5;
    for (let i = 0; i < 6; i++) steps = stepProgress(steps, -1);
    expect(steps).toBe(0);
  });

  it('stops at full', () => {
    expect(stepProgress(5, 1)).toBe(5);
    expect(stepProgress(4, 1)).toBe(5);
  });
});
