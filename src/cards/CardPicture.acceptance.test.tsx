import 'fake-indexeddb/auto';
import { IDBDatabase, IDBFactory, IDBObjectStore, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { loadPictureKeys, loadPictures } from './cardActions';
import { CardPicture, pictureAlt, pictureUrl } from './CardPicture';

// Acceptance, 18.4 plan v3 Step 1 (Picture pieces shared by the form and rounds); lands with Step 1.
// Sources, cited as:
// - request.md:18 "Pictures on cards: add, show and back up a picture per card"; request.md:62-64
//   approved the milestone plan; request.md:80-81 (Q6) "Pictures show": "with the meaning only".
// - milestone:N = .git/ripple-m17-20-plan.md line N: 250 "always JPEG"; 302 "Which words have a
//   picture: `getAllKeys('pictures')` (keys only, no bytes)"; 305 "A round loads only its own cards'
//   pictures, as object URLs"; 307-308 "Alt text "Picture for <meaning>". Rounded frame with a border
//   token" (the existing `.card-picture` frame, 18.3).
// - plan:Step 1 gives the names: CardPicture.tsx (pictureAlt, pictureUrl, CardPicture), cardActions
//   (loadPictures, loadPictureKeys).
// - gate1:N = request.md line N, "## Gate 1 (2026-12-26)": every Unsettled item took the plan's
//   behaviour; 106-107 "U9 loadPictures/loadPictureKeys never throw, empty on failure"; 108 "U12
//   pictureAlt('') "Picture" (existing)".
// The hook (useStoredPictures) runs only in effects, which render-to-string doesn't run: checks.md L2.
const { resolveObjectURL } = (await import('node:buffer' as string)) as {
  resolveObjectURL: (url: string) => Blob | undefined;
};
const bytes = (...values: number[]) => new Uint8Array(values).buffer;
const valuesOf = (buffer: ArrayBuffer | undefined) => (buffer ? [...new Uint8Array(buffer)] : []);
const PICTURE_URL = 'blob:http://localhost:5173/7d1e';

describe('pictureAlt (milestone:307-308 "Picture for <meaning>")', () => {
  it('names the meaning', () => {
    expect(pictureAlt('cat')).toBe('Picture for cat');
  });

  // gate1:108 U12: 18.3's rule, moved here unchanged.
  it('is "Picture" for a blank meaning', () => {
    expect(pictureAlt('')).toBe('Picture');
  });
});

describe('CardPicture (milestone:307-308)', () => {
  it('shows the picture in the rounded frame, named for the meaning', () => {
    const page = renderToString(<CardPicture url={PICTURE_URL} meaning="cat" />);
    const imgs = page.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toMatch(/\bclass="(?:[^"]*\s)?card-picture(?:\s[^"]*)?"/);
    expect(imgs[0]).toContain(`src="${PICTURE_URL}"`);
    expect(imgs[0]).toContain('alt="Picture for cat"');
  });

  // A word without a picture shows no empty frame.
  it('shows nothing without a picture', () => {
    expect(renderToString(<CardPicture url={undefined} meaning="cat" />)).toBe('');
  });
});

describe('pictureUrl (milestone:305 "as object URLs"; 250 "always JPEG")', () => {
  it('makes an object URL holding the picture as a JPEG', async () => {
    const url = pictureUrl(bytes(0xff, 0xd8, 0xff, 7));
    try {
      expect(url.startsWith('blob:')).toBe(true);
      const blob = resolveObjectURL(url);
      expect(blob?.type).toBe('image/jpeg');
      expect(valuesOf(await blob?.arrayBuffer())).toEqual([0xff, 0xd8, 0xff, 7]);
    } finally {
      URL.revokeObjectURL(url);
    }
  });
});

describe('reading stored pictures', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });
  const store = async (pictures: Record<string, ArrayBuffer>) => {
    const db = await getDb();
    for (const [cardKey, picture] of Object.entries(pictures)) {
      await db.put('pictures', { cardKey, bytes: picture });
    }
  };

  describe('loadPictures (milestone:305 "A round loads only its own cards\' pictures")', () => {
    it('gives the pictures of the keys asked for, skipping a key with none', async () => {
      await store({
        'front:кошка': bytes(1, 2, 3),
        'id:c2': bytes(4, 5),
        'front:дом': bytes(6), // another word's: not this round's
      });
      const loaded = await loadPictures(['front:кошка', 'id:c2', 'front:собака']);
      expect([...loaded.keys()].sort()).toEqual(['front:кошка', 'id:c2'].sort());
      expect(valuesOf(loaded.get('front:кошка'))).toEqual([1, 2, 3]);
      expect(valuesOf(loaded.get('id:c2'))).toEqual([4, 5]);
    });

    it('gives none for a round of no words', async () => {
      await store({ 'front:кошка': bytes(1) });
      expect((await loadPictures([])).size).toBe(0);
    });
  });

  describe('loadPictureKeys (milestone:302 "keys only, no bytes")', () => {
    it('lists the keys of the words that have a picture', async () => {
      await store({ 'front:кошка': bytes(1, 2, 3), 'id:c2': bytes(4, 5) });
      expect([...(await loadPictureKeys())].sort()).toEqual(['front:кошка', 'id:c2'].sort());
    });

    it('lists none when no word has a picture', async () => {
      expect((await loadPictureKeys()).size).toBe(0);
    });

    // 3,000 rows after an Anki import would load ~120 MB of bytes (milestone:299-301): keys only.
    it('reads no picture bytes', async () => {
      await store({ 'front:кошка': bytes(1, 2, 3) });
      const reads = ['get', 'getAll', 'openCursor'] as const;
      const spies = reads.map((name) => vi.spyOn(IDBObjectStore.prototype, name));
      await loadPictureKeys();
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });
  });

  // gate1:106-107 U9: a failed read shows no pictures, as loadPicture does, rather than rejecting.
  describe('a failed read (gate1:106-107 "never throw, empty on failure")', () => {
    const failReads = () =>
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
        throw new DOMException('gone', 'InvalidStateError');
      });

    it('loadPictures gives no pictures', async () => {
      await store({ 'front:кошка': bytes(1, 2, 3) });
      failReads();
      const loaded = await loadPictures(['front:кошка']);
      expect(loaded.size).toBe(0);
    });

    it('loadPictureKeys gives no keys', async () => {
      await store({ 'front:кошка': bytes(1, 2, 3) });
      failReads();
      const keys = await loadPictureKeys();
      expect(keys.size).toBe(0);
    });
  });
});
