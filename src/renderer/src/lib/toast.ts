import { useSyncExternalStore } from 'react'
import type { CommandResult } from '@shared/types'

export interface Toast {
  id: number
  message: string
}

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function showToast(message: string): void {
  const toast = { id: nextId++, message }
  toasts = [...toasts.slice(-2), toast]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== toast.id)
    emit()
  }, 4000)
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
    if (!result.ok) showToast(result.error)
    return result
  } catch (error) {
    console.error(error)
    showToast('Something went wrong. Please try again.')
    return { ok: false, error: String(error) }
  }
}
