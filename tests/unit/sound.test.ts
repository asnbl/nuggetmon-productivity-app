import { describe, expect, it } from 'vitest'
import { CAPSULE_FALL_MS, stageTimes } from '../../src/renderer/src/lib/capsuleStaging'
import {
  MACHINE_CLUNK_AT,
  machineCue,
  parseSoundSettings,
  soundGains
} from '../../src/renderer/src/lib/sound'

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

describe('stageTimes', () => {
  it('lands the capsule as its fall ends, after the shake', () => {
    expect(stageTimes('common', false)).toEqual({
      shakeMs: 900,
      landMs: 900 + CAPSULE_FALL_MS,
      openMs: 450
    })
    expect(stageTimes('legendary', false).landMs).toBe(2700 + CAPSULE_FALL_MS)
  })

  it('keeps every beat short with reduced motion, and the capsule lands without falling', () => {
    expect(stageTimes('legendary', true)).toEqual({ shakeMs: 250, landMs: 250, openMs: 150 })
  })
})

describe('machineCue', () => {
  it('starts partway into the sound when the capsule lands sooner than the clunk', () => {
    const cue = machineCue(stageTimes('legendary', false).landMs)
    expect(cue?.delay).toBe(0)
    expect(cue?.offset).toBeCloseTo(MACHINE_CLUNK_AT - 3.135)
  })

  it('waits before starting when the capsule lands later than the clunk', () => {
    const cue = machineCue(6000)
    expect(cue?.offset).toBe(0)
    expect(cue?.delay).toBeCloseTo(6 - MACHINE_CLUNK_AT)
  })

  it('puts the clunk on the landing either way', () => {
    for (const landMs of [0, 250, 1335, 3135, MACHINE_CLUNK_AT * 1000, 6000]) {
      const cue = machineCue(landMs)
      expect(cue).not.toBeNull()
      expect(cue!.delay + MACHINE_CLUNK_AT - cue!.offset).toBeCloseTo(landMs / 1000)
    }
  })

  it('gives up once the landing has been and gone', () => {
    expect(machineCue(-1)).toBeNull()
  })
})
