import { useSyncExternalStore } from 'react'
import type { CommandResult } from '@shared/types'

/** Errors interrupt a screen reader; everything else waits its turn. */
export type ToastKind = 'info' | 'error'

export interface Toast {
  id: number
  message: string
  kind: ToastKind
  /** Fading out: kept on screen a moment longer so it doesn't just blink away. */
  leaving: boolean
}

const SHOWN_MS = 4000
/** Matches the fade in Toasts.module.css. */
const FADE_MS = 240

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function showToast(message: string, kind: ToastKind = 'info'): void {
  const toast: Toast = { id: nextId++, message, kind, leaving: false }
  toasts = [...toasts.slice(-2), toast]
  emit()
  setTimeout(() => {
    toasts = toasts.map((t) => (t.id === toast.id ? { ...t, leaving: true } : t))
    emit()
  }, SHOWN_MS)
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== toast.id)
    emit()
  }, SHOWN_MS + FADE_MS)
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => toasts
  )
}

/** Awaits a command and shows its error (if any) as a toast. */
export async function act<T>(command: Promise<CommandResult<T>>): Promise<CommandResult<T>> {
  try {
    const result = await command
    if (!result.ok) showToast(result.error, 'error')
    return result
  } catch (error) {
    console.error(error)
    showToast('Something went wrong. Please try again.', 'error')
    return { ok: false, error: String(error) }
  }
}
