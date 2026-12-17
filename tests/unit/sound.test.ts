import { describe, expect, it } from 'vitest'
import { parseSoundSettings, soundGains } from '../../src/renderer/src/lib/sound'

describe('soundGains', () => {
  it('is silent when muted or at zero volume', () => {
    expect(soundGains({ volume: 80, muted: true })).toEqual({ music: 0, effects: 0 })
    expect(soundGains({ volume: 0, muted: false })).toEqual({ music: 0, effects: 0 })
  })

  it('follows a square law, with the music under the effects', () => {
    expect(soundGains({ volume: 100, muted: false })).toEqual({ music: 0.5, effects: 1 })
    const half = soundGains({ volume: 50, muted: false })
    expect(half.effects).toBeCloseTo(0.25)
    expect(half.music).toBeCloseTo(0.125)
  })
})

describe('parseSoundSettings', () => {
  it('starts at 60% with sound on', () => {
    expect(parseSoundSettings(null)).toEqual({ volume: 60, muted: false })
  })

  it('keeps valid settings, as whole percents', () => {
    expect(parseSoundSettings('{"volume":30,"muted":true}')).toEqual({ volume: 30, muted: true })
    expect(parseSoundSettings('{"volume":34.6,"muted":false}')).toEqual({
      volume: 35,
      muted: false
    })
  })

  it('falls back field by field on anything broken', () => {
    expect(parseSoundSettings('not json')).toEqual({ volume: 60, muted: false })
    expect(parseSoundSettings('[1,2]')).toEqual({ volume: 60, muted: false })
    expect(parseSoundSettings('{"volume":250,"muted":"yes"}')).toEqual({ volume: 60, muted: false })
    expect(parseSoundSettings('{"muted":true}')).toEqual({ volume: 60, muted: true })
  })
})
