/**
 * The key that decides whether two rows (or a row and a stored card) are the same card: the `id`
 * when there is one, otherwise the front, normalised so spacing, case and accent encoding don't
 * matter. The prefixes keep an id from colliding with a front of the same text.
 */
export function cardKey({ id, front }: { id?: string; front: string }): string {
  const trimmedId = id?.trim();
  if (trimmedId) return `id:${trimmedId}`;
  return `front:${front.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/** The id prefix of a card made in the app (a paste, a starter deck, the card form). */
export const APP_ID_PREFIX = 'app-';

/** A new id for a card made in the app. */
export const newAppId = () => `${APP_ID_PREFIX}${crypto.randomUUID()}`;

/** Made in the app, so a file import never re-keys it or offers to archive it. */
export const isAppMade = (card: { id?: string }) => card.id?.startsWith(APP_ID_PREFIX) === true;
