import { useSyncExternalStore } from 'react'

/** The player's sound settings: one volume for everything (0–100) and mute. */
export interface SoundSettings {
  volume: number
  muted: boolean
}

const DEFAULTS: SoundSettings = { volume: 60, muted: false }
const STORAGE_KEY = 'nuggetmon.sound'

/** The music sits under the effects: it's mastered loud and plays the whole time. */
const MUSIC_LEVEL = 0.5
/** The capsule sound starts with a beat of silence; skip it so it lands as the capsule opens. */
const OPEN_SOUND_START = 0.1

/**
 * How loud the music and the effects play. The volume follows a square law, which sounds
 * closer to even steps than a straight line does.
 */
export function soundGains({ volume, muted }: SoundSettings): { music: number; effects: number } {
  if (muted) return { music: 0, effects: 0 }
  const gain = (volume / 100) ** 2
  return { music: gain * MUSIC_LEVEL, effects: gain }
}

/** Reads saved settings, falling back to the defaults for anything missing or out of range. */
export function parseSoundSettings(raw: string | null): SoundSettings {
  try {
    const saved: unknown = raw === null ? null : JSON.parse(raw)
    if (typeof saved !== 'object' || saved === null) return DEFAULTS
    const { volume, muted } = saved as Partial<Record<keyof SoundSettings, unknown>>
    return {
      volume:
        typeof volume === 'number' && volume >= 0 && volume <= 100
          ? Math.round(volume)
          : DEFAULTS.volume,
      muted: typeof muted === 'boolean' ? muted : DEFAULTS.muted
    }
  } catch {
    return DEFAULTS
  }
}

// ---------- The live settings (a tiny store, kept in localStorage) ----------

let current: SoundSettings | null = null
const listeners = new Set<() => void>()

function settings(): SoundSettings {
  current ??= parseSoundSettings(localStorage.getItem(STORAGE_KEY))
  return current
}

export function setSound(change: Partial<SoundSettings>): void {
  current = { ...settings(), ...change }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  applyMusic()
  listeners.forEach((listener) => listener())
}

export function toggleMute(): void {
  setSound({ muted: !settings().muted })
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSound(): SoundSettings {
  return useSyncExternalStore(subscribe, settings)
}

// ---------- Playback ----------

let music: HTMLAudioElement | null = null
let openSound: HTMLAudioElement | null = null
let machineSound: HTMLAudioElement | null = null
let waitingForGesture = false

function applyMusic(): void {
  if (!music) return
  const gain = soundGains(settings()).music
  music.volume = gain
  if (gain === 0) {
    music.pause()
  } else if (music.paused) {
    music.play().catch(waitForGesture)
  }
}

/** Chromium can hold sound back until the first click or key press; start the music then. */
function waitForGesture(): void {
  if (waitingForGesture) return
  waitingForGesture = true
  const retry = (): void => {
    waitingForGesture = false
    window.removeEventListener('pointerdown', retry)
    window.removeEventListener('keydown', retry)
    applyMusic()
  }
  window.addEventListener('pointerdown', retry)
  window.addEventListener('keydown', retry)
}

/** Starts the background music on a loop, unless the player has muted it. */
export function startMusic(): () => void {
  music ??= Object.assign(new Audio('./audio/music.mp3'), { loop: true })
  applyMusic()
  return () => music?.pause()
}

export function playCapsuleOpen(): void {
  const gain = soundGains(settings()).effects
  if (gain === 0) return
  openSound ??= new Audio('./audio/capsule-open.mp3')
  openSound.volume = gain
  openSound.currentTime = OPEN_SOUND_START
  openSound.play().catch(() => {})
}

/** The machine whirring as a capsule comes out. */
export function playCapsuleMachine(): void {
  const gain = soundGains(settings()).effects
  if (gain === 0) return
  machineSound ??= new Audio('./audio/capsule-machine.mp3')
  machineSound.volume = gain
  machineSound.currentTime = 0
  machineSound.play().catch(() => {})
}

/** Cuts the machine off so it doesn't run over the capsule opening. */
export function stopCapsuleMachine(): void {
  machineSound?.pause()
}
