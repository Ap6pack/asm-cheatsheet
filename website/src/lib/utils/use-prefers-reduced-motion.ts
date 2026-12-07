import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getSnapshot() {
  return window.matchMedia(QUERY).matches;
}

// The server can't know the user's preference; assume motion is allowed,
// matching what the server rendered. React swaps in the real value after
// hydration without a mismatch.
function getServerSnapshot() {
  return false;
}

/**
 * Whether the user has asked the OS to minimise motion. Tracks changes live.
 *
 * Reads the media query as an external store rather than mirroring it into
 * state from an effect, so there's no extra render pass on mount.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
