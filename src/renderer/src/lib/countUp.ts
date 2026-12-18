/**
 * The number a count-up shows `elapsedMs` into a `durationMs` run from 0 to `target`. It eases
 * out, so the last few nuggets tick by slowly enough to read, and only ever shows whole
 * numbers: a payout never reads "+62.4".
 */
export function countUpAt(target: number, elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0 || elapsedMs >= durationMs) return target
  if (elapsedMs <= 0) return 0
  const t = elapsedMs / durationMs
  const eased = 1 - (1 - t) ** 3
  return Math.min(target, Math.round(target * eased))
}
