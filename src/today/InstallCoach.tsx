import { Icon } from '../design/Icon';

interface InstallCoachProps {
  /** Cards on this phone: the Home Screen app starts empty, so offer a backup to carry them over. */
  hasWords: boolean;
  onBackup: () => void;
  onNotNow: () => void;
}

/**
 * Today's Add to Home Screen card, for a browser tab on iPhone or iPad. One set of steps holds on
 * iOS 18 to 27 without reading the version.
 */
export function InstallCoach({ hasWords, onBackup, onNotNow }: InstallCoachProps) {
  return (
    <section class="card install-coach" aria-labelledby="install-coach-title">
      <h2 id="install-coach-title" class="install-coach__title">
        Add Ripple to your Home Screen
      </h2>
      <p>
        It opens full screen and works offline, and Safari's clean-up of sites you haven't visited
        lately doesn't touch it.
      </p>
      {hasWords && (
        <p>
          The Home Screen app starts empty: its storage is separate from this tab's. Save a backup
          here first, then in the Home Screen app go through or skip the welcome and tap Restore a
          backup.
        </p>
      )}
      <ol class="install-coach__steps">
        <li>
          Tap Share <Icon name="share" /> (on iOS 26 and later it may be under{' '}
          {/* VoiceOver would read the dots as "bullet bullet bullet"; iOS 27 names it Page Menu. */}
          <span aria-hidden="true">⋯</span>
          <span class="visually-hidden">More or Page Menu</span>).
        </li>
        <li>
          Tap Add to Home Screen (if it's not in the list, tap Edit Actions to add it). Keep Open as
          Web App on, if it's shown.
        </li>
        <li>Tap Add, then open Ripple from your Home Screen.</li>
      </ol>
      <p class="muted">Can't find Share or Add to Home Screen? Open this page in Safari.</p>
      {hasWords && (
        <button type="button" class="btn btn--block" onClick={onBackup}>
          <Icon name="floppy-disk" />
          Save a backup
        </button>
      )}
      <button type="button" class="btn btn--ghost btn--block" onClick={onNotNow}>
        Not now
      </button>
    </section>
  );
}
