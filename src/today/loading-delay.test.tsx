import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { LOADING_DELAY_MS, TodayView } from './TodayScreen';

// Sources: plan.md Step 2 lines 19-20 and 23 ("Loading…" only after LOADING_DELAY_MS; the
// paragraph keeps role="status"; test: no state → role=status present, no text; constant > 0)
// and request.md line 99. The exact delay (plan says 500) is Unsettled, so only > 0 is pinned.
describe('LOADING_DELAY_MS (plan Step 2)', () => {
  it('is exported as a positive, finite number', () => {
    expect(typeof LOADING_DELAY_MS).toBe('number');
    expect(Number.isFinite(LOADING_DELAY_MS)).toBe(true);
    expect(LOADING_DELAY_MS).toBeGreaterThan(0);
  });
});

describe('TodayView first render with no state (plan Step 2)', () => {
  it('renders role="status" with no text', () => {
    const page = renderToString(
      <TodayView
        state={undefined}
        onStart={() => {}}
        onImport={() => {}}
        onStats={() => {}}
        backupDue={false}
        onBackup={() => {}}
        onSettings={() => {}}
        onRetry={() => {}}
      />,
    );
    expect(page).toMatch(/<p\b[^>]*role="status"[^>]*>\s*<\/p>/);
    expect(page.replace(/<[^>]*>/g, '').trim()).toBe('Today');
  });
});
