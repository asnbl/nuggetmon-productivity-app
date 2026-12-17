import { useCallback, useSyncExternalStore } from 'react'

/** Tracks a CSS media query, re-rendering when it starts or stops matching. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query]
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** True while the window is too short for the roomy layout (e.g. at its minimum size). */
export function useShortWindow(): boolean {
  return useMediaQuery('(max-height: 760px)')
}

/** True at the very smallest window heights, e.g. a 1080p laptop at 150% scaling. */
export function useTinyWindow(): boolean {
  return useMediaQuery('(max-height: 640px)')
}

/** True when the OS asks for less motion, so timed animations can be cut short. */
export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}
