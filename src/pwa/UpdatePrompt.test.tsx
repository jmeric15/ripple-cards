import { renderToString } from 'preact-render-to-string';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdatePrompt } from './UpdatePrompt';

// The service-worker seam (plan step 4): useRegisterSW is mocked, so no SW is registered.
const sw = vi.hoisted(() => ({ needRefresh: false, offlineReady: false }));

vi.mock('virtual:pwa-register/preact', () => ({
  useRegisterSW: () => ({
    needRefresh: [sw.needRefresh, vi.fn()],
    offlineReady: [sw.offlineReady, vi.fn()],
    updateServiceWorker: vi.fn(async () => undefined),
  }),
}));

const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ');

const buttonTexts = (html: string): string[] =>
  [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(([, inner]) => textOf(inner).trim());

describe('UpdatePrompt', () => {
  beforeEach(() => {
    sw.needRefresh = false;
    sw.offlineReady = false;
  });

  // request.md:67 the prompt appears "when a new version deploys", so not before one has.
  it('shows no update prompt when no new version is waiting', () => {
    expect(textOf(renderToString(<UpdatePrompt />))).not.toMatch(/update available/i);
  });

  // request.md:67 'an "Update available — reload" prompt when a new version deploys'.
  it('says "Update available" when a new version is waiting', () => {
    sw.needRefresh = true;
    expect(textOf(renderToString(<UpdatePrompt />))).toMatch(/update available/i);
  });

  // request.md:67 the prompt's action is "reload".
  it('offers a reload button when a new version is waiting', () => {
    sw.needRefresh = true;
    expect(buttonTexts(renderToString(<UpdatePrompt />))).toContainEqual(
      expect.stringMatching(/reload/i),
    );
  });
});

describe('UpdatePrompt offline-ready notice', () => {
  beforeEach(() => {
    sw.needRefresh = false;
    sw.offlineReady = false;
  });

  it('renders nothing when there is no update and the cache is not ready', () => {
    expect(renderToString(<UpdatePrompt />)).toBe('');
  });

  // README install step 3 and the iPhone check wait for this before going into airplane mode.
  it('says "Ready to work offline" once every file is cached', () => {
    sw.offlineReady = true;
    expect(textOf(renderToString(<UpdatePrompt />))).toMatch(/ready to work offline/i);
  });
});
