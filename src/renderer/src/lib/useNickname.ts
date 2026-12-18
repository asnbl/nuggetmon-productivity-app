import { useState } from 'react'
import type { OwnedMon } from '@shared/types'
import { act } from './toast'

export interface NicknameDraft {
  mon: OwnedMon
  draft: string
  setDraft: (draft: string) => void
  /** The name once it's been saved. */
  saved: string | null
  busy: boolean
  save: () => Promise<boolean>
  /**
   * Saves a name that was typed but not saved yet, for the reveal's other ways out (Close,
   * Pull again, Make partner), so a typed name is never silently thrown away. Resolves to
   * false only if saving failed, in which case the reveal stays open to fix it.
   */
  flush: () => Promise<boolean>
}

/** The nickname being typed for a fresh catch. Lives in the reveal, which owns the ways out. */
export function useNickname(mon: OwnedMon): NicknameDraft {
  const [draft, setDraft] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async (): Promise<boolean> => {
    const nickname = draft.trim()
    if (!nickname) return true
    setBusy(true)
    const r = await act(window.nuggetmon.rename(mon.uid, nickname))
    setBusy(false)
    if (r.ok) setSaved(nickname)
    return r.ok
  }

  const flush = (): Promise<boolean> =>
    saved === null && draft.trim() ? save() : Promise.resolve(true)

  return { mon, draft, setDraft, saved, busy, save, flush }
}
