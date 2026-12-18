import { describe, expect, it } from 'vitest'
import { formatCount, plural } from '@shared/util'

describe('plural', () => {
  it('keeps the singular for exactly one', () => {
    expect(plural(1, 'nugget')).toBe('1 nugget')
  })

  it('adds an s for zero and many', () => {
    expect(plural(0, 'nugget')).toBe('0 nuggets')
    expect(plural(12, 'app')).toBe('12 apps')
  })
})

describe('formatCount', () => {
  it('groups digits in full below 100,000', () => {
    expect(formatCount(0, 'en-US')).toBe('0')
    expect(formatCount(1234, 'en-US')).toBe('1,234')
    expect(formatCount(99_999, 'en-US')).toBe('99,999')
  })

  it('goes compact from 100,000', () => {
    expect(formatCount(100_000, 'en-US')).toBe('100K')
    expect(formatCount(120_400, 'en-US')).toBe('120K')
    expect(formatCount(1_250_000, 'en-US')).toBe('1.25M')
  })

  it('follows the given locale', () => {
    expect(formatCount(1234, 'de-DE')).toBe('1.234')
  })
})
