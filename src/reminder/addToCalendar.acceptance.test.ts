import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { addToCalendar, openCalendarFile } from './addToCalendar';

// Acceptance, 17.2 plan v3 Step 2 (src/reminder/addToCalendar.ts); lands with Step 2. request.md:15
// "a calendar reminder (.ics file)"; request.md:41 "offline and private, no servers": the file goes
// to Calendar by the share sheet, a download or a blob link, never to a server. Routes plan.md:40-53;
// Tests :123-125 and :126-128. Seams: the injected `nav` and `installed`; shareFile's download link
// seen through a stubbed document.createElement; the tab's navigation through a fake window's
// location.assign. Results are shareFile's (src/backup/shareFile.ts) plus { status: 'noShare' }
// (plan.md:44), the simplest reading of "'shared'" (index.md).
const FILE = new File(['BEGIN:VCALENDAR\r\n'], 'ripple-reminder.ics', { type: 'text/calendar' });
type Share = (data?: ShareData) => Promise<void>;
const fakeNav = (canShare: boolean | undefined, share = vi.fn<Share>(async () => {})) => ({
  share,
  ...(canShare !== undefined && { canShare: vi.fn(() => canShare) }),
});
const failing = (name: string) =>
  vi.fn<Share>(async () => Promise.reject(new DOMException('x', name)));
let link: { click: Mock; href?: string; download?: string };

beforeEach(() => {
  link = { click: vi.fn() };
  vi.stubGlobal('document', { createElement: vi.fn(() => link) });
  vi.useFakeTimers({ toFake: ['setTimeout'] }); // shareFile revokes its link 10 s later
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('addToCalendar (plan Step 2)', () => {
  // plan.md:42 "share sheet when nav.canShare({ files: [file] })", in the app or a tab; :41 "called
  // straight from the tap": share runs before anything is awaited
  it.each([true, false])(
    'installed %s, file sharing: the share sheet, inside the tap',
    async (installed) => {
      const nav = fakeNav(true);
      const result = addToCalendar(FILE, { installed, nav });
      expect(nav.share).toHaveBeenCalledWith(expect.objectContaining({ files: [FILE] }));
      expect(await result).toEqual({ status: 'saved', how: 'shared' });
      expect(link.click).not.toHaveBeenCalled();
    },
  );

  // plan.md:42 shareFile's route: closing the sheet is a cancel, not a download
  it('reports a closed share sheet as cancelled', async () => {
    const nav = fakeNav(true, failing('AbortError'));
    expect(await addToCalendar(FILE, { installed: true, nav })).toEqual({ status: 'cancelled' });
    expect(link.click).not.toHaveBeenCalled();
  });

  // plan.md:43 share words "Try Add to Calendar again."; :142 no download after a share error
  it('reports another share error with "Try Add to Calendar again.", without a download', async () => {
    const nav = fakeNav(true, failing('NotAllowedError'));
    expect(await addToCalendar(FILE, { installed: false, nav })).toEqual({
      status: 'error',
      message: expect.stringContaining('Try Add to Calendar again.'),
    });
    expect(link.click).not.toHaveBeenCalled();
  });

  // plan.md:44 "else in the installed app: no download (WebKit 290847); returns { status: 'noShare' }"
  it.each([
    ['missing', undefined],
    ['false', false],
  ])('in the Home Screen app, canShare %s: noShare, no share, no download', async (_, canShare) => {
    const nav = fakeNav(canShare);
    expect(await addToCalendar(FILE, { installed: true, nav })).toEqual({ status: 'noShare' });
    expect([nav.share.mock.calls, link.click.mock.calls]).toEqual([[], []]);
  });

  // plan.md:45 "else (a browser tab without file sharing, e.g. a desktop): shareFile's download"
  it.each([
    ['missing', undefined],
    ['false', false],
  ])('in a browser tab, canShare %s: downloads ripple-reminder.ics', async (_, canShare) => {
    const nav = fakeNav(canShare);
    expect(await addToCalendar(FILE, { installed: false, nav })).toEqual({
      status: 'saved',
      how: 'downloaded',
    });
    expect([link.click.mock.calls.length, link.download]).toEqual([1, 'ripple-reminder.ics']);
    expect(nav.share).not.toHaveBeenCalled();
  });
});

describe('openCalendarFile (plan Step 2)', () => {
  // plan.md:47-50 "makes a blob URL of the file … and navigates the tab to it (location.assign)";
  // decisions.md p1-3 "blob URL, no download attribute"
  it('navigates the tab to a blob URL holding the file, without a download', async () => {
    const assign = vi.fn<(url: string) => void>();
    openCalendarFile(FILE, { location: { assign } } as never);
    expect(assign).toHaveBeenCalledTimes(1);
    const url = assign.mock.calls[0]?.[0] ?? '';
    expect(url).toMatch(/^blob:/);
    const blob = await (await fetch(url)).blob();
    expect([blob.type, await blob.text()]).toEqual(['text/calendar', 'BEGIN:VCALENDAR\r\n']);
    expect(link.click).not.toHaveBeenCalled();
  });
});
