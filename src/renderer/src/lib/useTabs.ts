import { useId, useRef, type KeyboardEvent } from 'react'

/**
 * Accessible tabs: ids that tie each tab to its panel, a roving tabindex, and
 * arrow-key / Home / End navigation that selects as it moves.
 */
export function useTabs<T extends string>(
  ids: readonly T[],
  selected: T,
  onSelect: (id: T) => void
): {
  listProps: { role: 'tablist'; onKeyDown: (e: KeyboardEvent<HTMLElement>) => void }
  tabProps: (id: T) => {
    id: string
    role: 'tab'
    'aria-selected': boolean
    'aria-controls': string
    tabIndex: number
    ref: (el: HTMLButtonElement | null) => void
    onClick: () => void
  }
  panelProps: (id: T) => { id: string; role: 'tabpanel'; 'aria-labelledby': string }
} {
  const base = useId()
  const buttons = useRef(new Map<T, HTMLButtonElement>())
  const tabId = (id: T): string => `${base}tab-${id}`
  const panelId = (id: T): string => `${base}panel-${id}`

  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    const i = ids.indexOf(selected)
    const last = ids.length - 1
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? i === last
          ? 0
          : i + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? i === 0
            ? last
            : i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null
    if (next === null) return
    e.preventDefault()
    onSelect(ids[next])
    buttons.current.get(ids[next])?.focus()
  }

  return {
    listProps: { role: 'tablist', onKeyDown },
    tabProps: (id) => ({
      id: tabId(id),
      role: 'tab',
      'aria-selected': id === selected,
      'aria-controls': panelId(id),
      tabIndex: id === selected ? 0 : -1,
      ref: (el) => {
        if (el) buttons.current.set(id, el)
        else buttons.current.delete(id)
      },
      onClick: () => onSelect(id)
    }),
    panelProps: (id) => ({ id: panelId(id), role: 'tabpanel', 'aria-labelledby': tabId(id) })
  }
}
