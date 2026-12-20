import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

/** An update downloaded this soon after the app opens is applied at once (it looks like the splash screen). */
const APPLY_NOW_WINDOW_MS = 15 * 1000;
/** A waiting update is applied when the app comes back after being away at least this long. */
const MIN_AWAY_MS = 2 * 60 * 1000;

/**
 * Over-the-air updates (EAS Update), installed automatically with no question
 * to answer. When the app opens or comes back to the foreground it looks for
 * a newer version of the app's code and downloads it:
 * - if the download finishes right after opening, the app restarts into it at once;
 * - otherwise it waits, and restarts into it the next time the app is opened, or
 *   brought back after a few minutes away, so it never restarts while someone is
 *   in the middle of something.
 * Does nothing in development builds.
 */
export function useOtaUpdates() {
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let busy = false;
    let pending = false;
    let activeSince = Date.now();

    function apply() {
      Updates.reloadAsync().catch(() => {});
    }

    async function check() {
      if (busy || pending) return;
      busy = true;
      try {
        const { isAvailable } = await Updates.checkForUpdateAsync();
        if (!isAvailable) return;
        const { isNew } = await Updates.fetchUpdateAsync();
        if (!isNew) return;
        if (AppState.currentState === 'active' && Date.now() - activeSince <= APPLY_NOW_WINDOW_MS) apply();
        else pending = true;
      } catch {
        // Offline or the update server is unreachable: try again next time.
      } finally {
        busy = false;
      }
    }

    let leftAt = 0;
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      if (s !== 'active') return;
      activeSince = Date.now();
      // Coming back from the camera, photo picker or a permission prompt also
      // counts as "active": only restart after a real break, so a half-written
      // post is never lost.
      const away = leftAt ? Date.now() - leftAt : 0;
      if (pending && away >= MIN_AWAY_MS) apply();
      else if (!pending) check();
    });
    return () => sub.remove();
  }, []);
}
