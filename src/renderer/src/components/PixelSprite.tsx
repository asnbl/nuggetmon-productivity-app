import { useMemo } from 'react'

/**
 * Pixel art drawn from rows of characters, one per pixel ('.' is empty). Each character's colour
 * comes from a CSS class, so a sprite can be recoloured with custom properties or states. It
 * scales to any size; each colour is one path, so even a grid of sprites stays light.
 */
export function PixelSprite({
  rows,
  classes,
  className
}: {
  rows: readonly string[]
  classes: Readonly<Record<string, string>>
  className?: string
}): React.JSX.Element {
  const paths = useMemo(() => {
    const byChar = new Map<string, string>()
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length;) {
        const ch = row[x]
        let end = x + 1
        while (end < row.length && row[end] === ch) end++
        if (ch !== '.') byChar.set(ch, `${byChar.get(ch) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`)
        x = end
      }
    })
    return [...byChar]
  }, [rows])
  return (
    <svg
      className={className}
      viewBox={`0 0 ${rows[0]?.length ?? 0} ${rows.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map(([ch, d]) => (
        <path key={ch} d={d} className={classes[ch]} />
      ))}
    </svg>
  )
}
