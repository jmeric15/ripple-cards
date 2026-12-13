import { openRippleDb, type RippleDb } from './db';

let shared: Promise<RippleDb> | undefined;

/**
 * The app's one database connection. iOS can close it while the app is suspended (the `close`
 * event), and an open can fail; either way the next call reopens. Callers await this for every
 * action and never keep the handle.
 */
export async function getDb(): Promise<RippleDb> {
  // `.catch` runs after the assignment, so a failure that happens at once still clears the cache.
  shared ??= openShared().catch((error: unknown) => {
    shared = undefined;
    throw error;
  });
  return shared;
}

async function openShared(): Promise<RippleDb> {
  const db = await openRippleDb();
  db.addEventListener('close', () => {
    shared = undefined;
  });
  // A newer version (another tab after an update) waits on this connection; a manual close fires
  // no `close` event, so the cache is dropped here too.
  db.addEventListener('versionchange', () => {
    db.close();
    shared = undefined;
  });
  return db;
}
