import { useEffect, useState } from 'preact/hooks';
import { loadPictures } from './cardActions';
import { PICTURE_TYPE } from './shrinkPicture';

/** The picture's alt text: what VoiceOver reads for it. */
export const pictureAlt = (meaning: string) =>
  meaning.trim() ? `Picture for ${meaning.trim()}` : 'Picture';

/** An object URL showing a stored picture's bytes; the caller revokes it. */
export const pictureUrl = (bytes: ArrayBuffer): string =>
  URL.createObjectURL(new Blob([bytes], { type: PICTURE_TYPE }));

/** A word's picture in its rounded frame, named for its meaning; nothing without one. */
export function CardPicture({ url, meaning }: { url: string | undefined; meaning: string }) {
  return url ? <img class="card-picture" src={url} alt={pictureAlt(meaning)} /> : null;
}

/** The form's preview: an object URL for `bytes`, revoked when they change or the form closes. */
export function usePictureUrl(bytes: ArrayBuffer | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) {
      setUrl(undefined);
      return;
    }
    const made = pictureUrl(bytes);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes]);
  return url;
}

const revokeAll = (urls: Record<string, string>) => {
  for (const url of Object.values(urls)) URL.revokeObjectURL(url);
};

/**
 * Object URLs for the pictures stored under `keys`, by key (a key with none is left out). Read
 * again when the keys change or `reloads` goes up; each map's URLs are revoked once the next one is
 * on screen, or when the caller closes, so no picture on screen ever points at a revoked URL.
 */
export function useStoredPictures(keys: readonly string[], reloads = 0): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  // One string, so a caller passing a fresh array with the same keys doesn't read again.
  const wanted = JSON.stringify(keys);
  useEffect(() => {
    let current = true;
    void loadPictures(JSON.parse(wanted) as string[]).then((found) => {
      // A newer read has started, or the caller has closed: make no URLs that nothing would revoke.
      if (!current) return;
      setUrls(Object.fromEntries([...found].map(([key, bytes]) => [key, pictureUrl(bytes)])));
    });
    return () => {
      current = false;
    };
  }, [wanted, reloads]);
  useEffect(() => () => revokeAll(urls), [urls]);
  return urls;
}
