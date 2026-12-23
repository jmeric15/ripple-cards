// The app's day runs from local midnight to local midnight (device clock and time zone), so a
// daylight-saving day is 23 or 25 hours long.

/** Throws a RangeError unless `now` is a finite epoch-ms time (NaN would hide a card for good). */
export function assertTime(now: number): void {
  if (!Number.isFinite(now)) throw new RangeError(`Expected a time in epoch ms, got ${now}`);
}

/** Epoch ms of the next local midnight after `now`. */
export function nextLocalMidnight(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

/** Epoch ms of the local midnight that starts `now`'s day (from calendar fields, not now − 24h). */
export function localDayStart(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** The local calendar day of `now`, as YYYY-MM-DD. */
export function localDayKey(now: number): string {
  const date = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Epoch ms of the local midnight that starts day `key` (YYYY-MM-DD), from calendar fields.
 * Throws a RangeError unless `key` names a real date. */
export function localKeyStart(key: string): number {
  const [y, m, d] = (/^(\d{4})-(\d{2})-(\d{2})$/.exec(key) ?? []).slice(1).map(Number);
  const start = y === undefined ? NaN : new Date(y, m - 1, d).getTime();
  if (Number.isNaN(start) || localDayKey(start) !== key) {
    throw new RangeError(`Expected a day key YYYY-MM-DD, got ${key}`);
  }
  return start;
}

/** The YYYY-MM-DD key `n` days after `key` (n < 0 goes back): calendar arithmetic on the key
 * alone, in UTC, so neither the time zone nor a DST change can shift it. */
export function addDays(key: string, n: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** The Monday of `key`'s week (weeks run Monday to Sunday), by key arithmetic. */
export function mondayOf(key: string): string {
  const sinceMonday = (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(key, -sinceMonday);
}

/** One day in ms, for 24-hour spans (calendar days go by key: daysBetween, addDays). */
export const DAY_MS = 86_400_000;

/** Whole calendar days from key `from` to key `to` (negative when `to` is earlier): both keys read
 * as UTC midnights, so a 23- or 25-hour DST day still counts as one. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** The day as Today's band shows it: "Tuesday 22 December". */
export const todayDate = (now: number): string =>
  new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
