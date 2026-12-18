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
 * Where the loud clunk of the capsule dropping into the tray starts in capsule-machine.mp3, in
 * seconds. Before it: a coin, the whir and the crank. After it: the capsule settling.
 */
export const MACHINE_CLUNK_AT = 4.244
/** Long enough not to pop, short enough that the reveal still cuts the machine off. */
const MACHINE_FADE_OUT = 0.08
/** Starting partway into the file can land mid-rattle; a few ms of fade-in keeps that clean. */
const MACHINE_FADE_IN = 0.015

/**
 * How loud the music and the effects play. The volume follows a square law, which sounds
 * closer to even steps than a straight line does.
 */
export function soundGains({ volume, muted }: SoundSettings): { music: number; effects: number } {
  if (muted) return { music: 0, effects: 0 }
  const gain = (volume / 100) ** 2
  return { music: gain * MUSIC_LEVEL, effects: gain }
}

/**
 * Lines the machine sound up so its clunk plays `landsInMs` from now, as the capsule hits the
 * tray. In seconds: how long to wait, then how far into the file to start. Null once it's too
 * late to catch the clunk.
 */
export function machineCue(landsInMs: number): { delay: number; offset: number } | null {
  if (landsInMs < 0) return null
  const lead = landsInMs / 1000 - MACHINE_CLUNK_AT
  return lead >= 0 ? { delay: lead, offset: 0 } : { delay: 0, offset: -lead }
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
  applyEffects()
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

// ---------- The capsule machine ----------
// Web Audio rather than an <audio> element: it can start a sound at an exact moment and from an
// exact point in the file, which is what puts the clunk on the frame the capsule lands.

let effects: { ctx: AudioContext; bus: GainNode } | null = null
let machineBuffer: Promise<AudioBuffer | null> | null = null
let machineVoice: { source: AudioBufferSourceNode; envelope: GainNode } | null = null
/** Bumped by every play and stop, so a play still waiting on the file knows it was called off. */
let machineCueId = 0

/** One context for the effects, through a bus that follows the volume and mute. */
function effectsOut(): { ctx: AudioContext; bus: GainNode } {
  if (!effects) {
    const ctx = new AudioContext()
    const bus = new GainNode(ctx, { gain: soundGains(settings()).effects })
    bus.connect(ctx.destination)
    effects = { ctx, bus }
  }
  return effects
}

/** Volume changes and Ctrl+M reach effects that are already playing, not just the next one. */
function applyEffects(): void {
  const gain = soundGains(settings()).effects
  if (openSound) openSound.volume = gain
  effects?.bus.gain.setTargetAtTime(gain, effects.ctx.currentTime, 0.015)
}

/** Fetches and decodes the machine sound ahead of the first pull, so it can start on cue. */
export function preloadCapsuleSounds(): void {
  machineBuffer ??= fetch('./audio/capsule-machine.mp3')
    .then((response) => response.arrayBuffer())
    .then((bytes) => effectsOut().ctx.decodeAudioData(bytes))
    .catch(() => {
      // Let the next pull try again rather than staying silent for good.
      machineBuffer = null
      return null
    })
}

/**
 * The machine whirring, cranking and dropping the capsule, starting now. It's lined up so the
 * clunk plays `landsInMs` from now, the moment the capsule hits the tray.
 */
export function playCapsuleMachine(landsInMs: number): void {
  stopCapsuleMachine()
  // Scheduled even while muted: the bus follows mute, so unmuting mid-pull brings it in.
  const id = machineCueId
  const askedAt = performance.now()
  preloadCapsuleSounds()
  const { ctx, bus } = effectsOut()
  // Pulls always follow a click or key press, so the context is allowed to wake up here.
  Promise.all([machineBuffer, ctx.resume()]).then(
    ([buffer]) => {
      if (!buffer || id !== machineCueId) return
      // Decoding the file the first time, or waking the context, can take a moment: make it up.
      const cue = machineCue(landsInMs - (performance.now() - askedAt))
      if (!cue) return
      const at = ctx.currentTime + cue.delay
      const envelope = new GainNode(ctx, { gain: 0 })
      envelope.gain.setValueAtTime(0, at)
      envelope.gain.linearRampToValueAtTime(1, at + MACHINE_FADE_IN)
      const source = new AudioBufferSourceNode(ctx, { buffer })
      source.connect(envelope).connect(bus)
      source.onended = () => {
        if (machineVoice?.source === source) machineVoice = null
      }
      source.start(at, cue.offset)
      machineVoice = { source, envelope }
    },
    () => {}
  )
}

/** Fades the machine out fast so it doesn't run over the capsule opening. */
export function stopCapsuleMachine(): void {
  machineCueId++
  const voice = machineVoice
  machineVoice = null
  if (!voice || !effects) return
  const now = effects.ctx.currentTime
  voice.envelope.gain.cancelAndHoldAtTime(now)
  voice.envelope.gain.linearRampToValueAtTime(0, now + MACHINE_FADE_OUT)
  voice.source.stop(now + MACHINE_FADE_OUT)
}
