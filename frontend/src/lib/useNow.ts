import { useCallback, useSyncExternalStore } from 'react';

/**
 * One clock shared by every timer in the app. All subscribers tick on the same `Date.now()`
 * snapshot, so independent displays (top-bar pill, document title, task/project rows) can never
 * drift apart.
 *
 * The value is always derived from the wall clock, never accumulated from ticks, so a throttled
 * or suspended background tab catches up the moment it becomes visible again instead of losing
 * the hidden seconds.
 */
const listeners = new Set<() => void>();
let interval: ReturnType<typeof setInterval> | null = null;
let current = Date.now();

function emit(): void {
  current = Date.now();
  for (const listener of listeners) listener();
}

/** Background timers are throttled; resync immediately when the tab comes back. */
function onVisibilityChange(): void {
  if (!document.hidden) emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    current = Date.now();
    interval = setInterval(emit, 1000);
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  // Hand the fresh timestamp to the new subscriber without waiting for the next tick.
  listener();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (interval !== null) clearInterval(interval);
      interval = null;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
}

const getSnapshot = () => current;
const getInactiveSnapshot = () => 0;

/** Re-renders every second while `active`; returns the shared current timestamp. */
export function useNow(active = true): number {
  const subscribeToClock = useCallback(
    (listener: () => void) => (active ? subscribe(listener) : () => {}),
    [active],
  );
  return useSyncExternalStore(subscribeToClock, active ? getSnapshot : getInactiveSnapshot, getSnapshot);
}
