import { useSyncExternalStore } from 'react'

/** Below this height the main window can't fit full-size portraits and timers. */
const SHORT_WINDOW = '(max-height: 760px)'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(SHORT_WINDOW)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** True while the window is too short for the roomy layout (e.g. at its minimum size). */
export function useShortWindow(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(SHORT_WINDOW).matches)
}
