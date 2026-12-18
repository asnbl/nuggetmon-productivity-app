import { describe, expect, it } from 'vitest'
import { countUpAt } from '../../src/renderer/src/lib/countUp'

describe('countUpAt', () => {
  it('starts at zero and lands exactly on the target', () => {
    expect(countUpAt(125, 0, 700)).toBe(0)
    expect(countUpAt(125, 700, 700)).toBe(125)
    expect(countUpAt(125, 5000, 700)).toBe(125)
  })

  it('only shows whole numbers that never go backwards or past the target', () => {
    let last = 0
    for (let ms = 0; ms <= 700; ms += 7) {
      const value = countUpAt(125, ms, 700)
      expect(Number.isInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(last)
      expect(value).toBeLessThanOrEqual(125)
      last = value
    }
  })

  it('eases out, so it is past halfway at the halfway mark', () => {
    expect(countUpAt(100, 350, 700)).toBeGreaterThan(50)
  })

  it('jumps straight to the target with no duration', () => {
    expect(countUpAt(40, 0, 0)).toBe(40)
  })
})
