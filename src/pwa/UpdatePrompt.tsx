import { useEffect } from 'preact/hooks';
import { useRegisterSW } from 'virtual:pwa-register/preact';

const OFFLINE_READY_MS = 4000;

// iOS can keep a Home Screen app suspended for days without a navigation, so the browser's own
// update check never runs; check whenever the app comes back to the foreground instead.
function checkForUpdatesOnResume(
  _swUrl: string,
  registration: ServiceWorkerRegistration | undefined,
) {
  if (!registration) return;
  document.addEventListener('visibilitychange', () => {
    // Offline, the check fails; that's expected, and the next foreground check retries.
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
}

/** Tells the user when the app can run offline, and offers a reload when a new version is ready. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({ onRegisteredSW: checkForUpdatesOnResume });

  useEffect(() => {
    if (!offlineReady) return;
    const timer = setTimeout(() => setOfflineReady(false), OFFLINE_READY_MS);
    return () => clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  if (needRefresh) {
    return (
      <div class="update-bar" role="alert">
        <span>Update available</span>
        <button type="button" onClick={() => void updateServiceWorker()}>
          Reload
        </button>
        <button type="button" aria-label="Dismiss" onClick={() => setNeedRefresh(false)}>
          ✕
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div class="update-bar" role="status">
        <span>Ready to work offline</span>
        <button type="button" aria-label="Dismiss" onClick={() => setOfflineReady(false)}>
          ✕
        </button>
      </div>
    );
  }
  return null;
}
