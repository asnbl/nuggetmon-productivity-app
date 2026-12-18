export const OVERLAY_WIDTH = 360
export const OVERLAY_HEIGHT = 250
const MARGIN = 16

interface Area {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Where the popup goes on a screen's work area: always the right-hand edge, at the top on
 * Windows (whose notification banners stack at the bottom right) and at the bottom elsewhere
 * (macOS banners come in at the top right).
 */
export function overlayCorner(workArea: Area, platform: NodeJS.Platform): { x: number; y: number } {
  const x = workArea.x + workArea.width - OVERLAY_WIDTH - MARGIN
  const y =
    platform === 'win32'
      ? workArea.y + MARGIN
      : workArea.y + workArea.height - OVERLAY_HEIGHT - MARGIN
  return { x, y }
}
