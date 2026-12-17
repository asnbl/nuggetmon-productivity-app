import { useSyncExternalStore } from 'react'
import type { GameView } from '@shared/types'

/*
 * The main process owns all game state and pushes a fresh snapshot on every change.
 * This module keeps the latest one and lets components subscribe to it.
 */

let current: GameView | null = null
const listeners = new Set<() => void>()
let connected = false

function emit(view: GameView): void {
  current = view
  for (const listener of listeners) listener()
}

function connect(): void {
  if (connected) return
  connected = true
  window.nuggetmon.onState(emit)
  void window.nuggetmon.getState().then((view) => {
    // A pushed update may already have arrived; don't overwrite it with an older snapshot.
    if (!current) emit(view)
  })
}

function subscribe(listener: () => void): () => void {
  connect()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useGameState(): GameView | null {
  return useSyncExternalStore(subscribe, () => current)
}
