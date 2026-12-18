import { cx } from '../lib/game'

/**
 * The face of a meter: one block per real unit (a hit of HP, a second, a species), so it never
 * shows part of one. Goes inside an element with the global `blocks` class. `on` colours the
 * lit blocks; `zone` adds a class to every block from an index on (up to `to`, if given), e.g.
 * past a warning line.
 */
export function Blocks({
  count,
  lit,
  on,
  zone
}: {
  count: number
  lit: number
  on: string
  zone?: { from: number; to?: number; className: string }
}): React.JSX.Element {
  const shown = Math.max(0, Math.min(count, lit))
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={
            cx(
              i < shown && on,
              zone && i >= zone.from && i < (zone.to ?? count) && zone.className
            ) || undefined
          }
        />
      ))}
    </>
  )
}
