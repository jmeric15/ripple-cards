import { describe, expect, it, vi } from 'vitest';
import { readPicture } from './cardActions';
import { fitWithin } from './shrinkPicture';

// Acceptance, 18.3 plan v2 Step 1 (shrinkPicture, its seam, readPicture); lands with Step 1.
// Sources, cited as:
// - request.md:79 "Picture size": **512 px**; request.md:62-64 approved the milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 229-230 "Pictures are made small on the phone
//   before they are stored"; 286 "longest side 512 px"; 287-288 "A file that can't be read as an
//   image says so, naming it"; 288-289 "`shrinkPicture` is the browser seam tests fake".
// - plan:N = plan.md (v2) line N: 57-60 fitWithin, 67-69 readPicture (names and signatures only).
// shrinkPicture's own body needs a canvas (none in Node): local check L1 in checks.md.
type Shrink = (file: File) => Promise<ArrayBuffer>;

describe('fitWithin: the longest side becomes 512 px (request.md:79, milestone:286)', () => {
  // By hand: 4,000 / 512 = 7.8125, 3,000 / 7.8125 = 384; 1,920 / 3.75 = 512, 1,080 / 3.75 = 288
  it.each([
    ['a landscape photo', 4000, 3000, 512, 384],
    ['a portrait iPhone photo', 3024, 4032, 384, 512],
    ['a square', 1000, 1000, 512, 512],
    ['a 16:9 frame', 1920, 1080, 512, 288],
    ['a picture already 512 on its longest side', 512, 300, 512, 300],
  ])('%s, %i × %i, becomes %i × %i', (_, width, height, w, h) => {
    expect(fitWithin(width, height)).toEqual({ width: w, height: h });
  });

  // milestone:229-230 pictures are "made small": a small one isn't made bigger
  it.each([
    [300, 200],
    [1, 1],
  ])('never scales up: %i × %i stays as it is', (width, height) => {
    expect(fitWithin(width, height)).toEqual({ width, height });
  });

  // A canvas has whole pixels; 333 × 512 / 1,000 = 170.496, so 170 or 171 (round or floor) fits
  it('keeps the shape in whole pixels', () => {
    const { width, height } = fitWithin(1000, 333);
    expect(width).toBe(512);
    expect(Number.isInteger(height)).toBe(true);
    expect(Math.abs(height - 170.496)).toBeLessThan(1);
  });

  // milestone:286 longest side 512; 10,000 → 512 makes the thin side 0.0512 px, and a picture with
  // a side of 0 px would hold nothing, so it keeps 1
  it('keeps a very thin picture at least 1 px wide', () => {
    expect(fitWithin(1, 10_000)).toEqual({ width: 1, height: 512 });
  });

  // milestone:287-288 a file that can't be read as an image says so: a decoded image with no usable
  // size is one; plan:59-60 names the RangeError
  it.each([
    [0, 300],
    [300, 0],
    [Number.NaN, 300],
    [300, Number.POSITIVE_INFINITY],
    [-4000, 3000],
  ])('refuses a size of %d × %d', (width, height) => {
    expect(() => fitWithin(width, height)).toThrow(RangeError);
  });
});

describe('readPicture, with the browser seam faked (milestone:288-289)', () => {
  const photo = new File([new Uint8Array([1, 2, 3])], 'holiday.heic', { type: 'image/heic' });

  // milestone:286 "`shrinkPicture(file)` makes the stored copy": the copy, not the file, comes back
  it('hands back the made-small copy of the chosen file', async () => {
    const small = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]).buffer;
    const shrink = vi.fn<Shrink>().mockResolvedValue(small);
    const result = await readPicture(photo, shrink);
    expect(result).toEqual({ ok: true, bytes: small });
    expect(shrink).toHaveBeenCalledWith(photo);
  });

  // milestone:287-288 "A file that can't be read as an image says so, naming it": however the
  // browser fails (decode, canvas, encoder), the form gets a message, never a throw
  it.each<[string, Shrink]>([
    [
      'a decode error',
      () =>
        Promise.reject(new DOMException('The source image cannot be decoded.', 'EncodingError')),
    ],
    ['an encoder failure', () => Promise.reject(new Error('toBlob gave no blob'))],
    [
      'a seam that throws at once',
      () => {
        throw new TypeError('no 2d context');
      },
    ],
  ])('%s says the file named can’t be opened as a picture', async (_, shrink) => {
    const notAPicture = new File(['shopping list'], 'list.txt.jpg', { type: 'image/jpeg' });
    const result = await readPicture(notAPicture, shrink);
    expect(result.ok).toBe(false);
    const message = result.ok ? '' : result.message;
    expect(message).toContain('list.txt.jpg');
    expect(message).toMatch(/can['’]t|cannot|couldn['’]t/i);
    expect(message).toMatch(/picture/i);
  });
});
