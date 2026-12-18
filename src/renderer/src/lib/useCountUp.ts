import { useEffect, useState } from 'react'
import { countUpAt } from './countUp'
import { useReducedMotion } from './useMediaQuery'

/**
 * Counts up to `target` over `durationMs` after `delayMs`, one animation frame at a time.
 * Under reduced motion it shows the final number straight away. Returns the number to show
 * and whether the count has finished.
 */
export function useCountUp(
  target: number,
  durationMs: number,
  delayMs = 0
): { value: number; done: boolean } {
  const reduced = useReducedMotion()
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (reduced) return
    let frame = 0
    let start: number | null = null
    const step = (time: number): void => {
      start ??= time
      const ms = time - start - delayMs
      setElapsed(Math.max(0, ms))
      if (ms < durationMs) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, durationMs, delayMs, reduced])

  if (reduced) return { value: target, done: true }
  return { value: countUpAt(target, elapsed, durationMs), done: elapsed >= durationMs }
}
