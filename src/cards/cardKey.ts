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
