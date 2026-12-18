import { describe, expect, it } from 'vitest'
import {
  OVERLAY_HEIGHT,
  OVERLAY_WIDTH,
  overlayCorner
} from '../../src/main/windows/overlayPlacement'

const area = { x: 0, y: 0, width: 1920, height: 1032 }

describe('overlayCorner', () => {
  it('sits top right on Windows, clear of the notification banners', () => {
    expect(overlayCorner(area, 'win32')).toEqual({ x: 1920 - OVERLAY_WIDTH - 16, y: 16 })
  })

  it('sits bottom right elsewhere, clear of macOS banners at the top', () => {
    expect(overlayCorner(area, 'darwin')).toEqual({
      x: 1920 - OVERLAY_WIDTH - 16,
      y: 1032 - OVERLAY_HEIGHT - 16
    })
  })

  it('follows a second screen and a taskbar at the top', () => {
    const second = { x: 1920, y: 40, width: 1280, height: 984 }
    expect(overlayCorner(second, 'win32')).toEqual({ x: 1920 + 1280 - OVERLAY_WIDTH - 16, y: 56 })
  })
})
