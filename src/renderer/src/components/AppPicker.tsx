import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import type { AllowedApp, AppCandidate } from '@shared/types'
import { parseKeywords } from '@shared/util'
import { artPastel, cx } from '../lib/game'
import { act } from '../lib/toast'
import { PixelSprite } from './PixelSprite'
import styles from './AppPicker.module.css'

/**
 * Two arrows chasing each other round, 8×8 pixels. It looks the same turned half way, so the
 * quarter-turn spin flips it between two poses.
 */
const REFRESH = [
  '..####.#',
  '.#....##',
  '#....###',
  '#.......',
  '.......#',
  '###....#',
  '##....#.',
  '#.####..'
] as const

const REFRESH_CLASSES = { '#': styles.refreshInk }

const fingerprint = (list: AllowedApp[]): string =>
  JSON.stringify(list.map((a) => [a.key, a.keywords]))

/** Lets the player tick which apps count as "working". Saved immediately. */
export function AppPicker({ allowlist: saved }: { allowlist: AllowedApp[] }): React.JSX.Element {
  const [candidates, setCandidates] = useState<AppCandidate[] | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const loading = refreshing || candidates === null

  // Optimistic edits: show the change immediately, until the main process confirms it.
  const [pending, setPending] = useState<AllowedApp[] | null>(null)
  const allowlist = pending && fingerprint(pending) !== fingerprint(saved) ? pending : saved

  // Scan open windows once when the picker appears.
  useEffect(() => {
    let cancelled = false
    void window.nuggetmon.listApps().then((list) => {
      if (!cancelled) setCandidates(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      setCandidates(await window.nuggetmon.listApps())
    } finally {
      setRefreshing(false)
    }
  }, [])

  const selected = new Map(allowlist.map((a) => [a.key, a]))

  const save = async (next: AllowedApp[]): Promise<void> => {
    setPending(next)
    const result = await act(window.nuggetmon.setAllowlist(next))
    if (!result.ok) setPending(null)
  }

  const toggle = (app: AppCandidate): void => {
    if (selected.has(app.key)) {
      void save(allowlist.filter((a) => a.key !== app.key))
    } else {
      void save([...allowlist, { key: app.key, name: app.name, path: app.path, keywords: [] }])
    }
  }

  const setKeywords = (key: string, keywords: string[]): void => {
    void save(allowlist.map((a) => (a.key === key ? { ...a, keywords } : a)))
  }

  // Show remembered apps immediately, even before the first window scan finishes.
  const rows: AppCandidate[] =
    candidates ??
    allowlist.map((a) => ({
      key: a.key,
      name: a.name,
      path: a.path,
      titles: [],
      icon: null,
      running: false
    }))

  return (
    <div className={styles.picker}>
      <div className={styles.toolbar}>
        <span className="muted small">
          {selected.size === 0
            ? 'Tick the apps you will work in.'
            : `${selected.size} productive app${selected.size === 1 ? '' : 's'}`}
        </span>
        <button
          className="btn btn-small"
          onClick={() => void refresh()}
          disabled={loading}
          title="Rescan open windows"
          data-testid="refresh-apps"
        >
          <PixelSprite
            rows={REFRESH}
            classes={REFRESH_CLASSES}
            className={cx(styles.refreshIcon, loading && styles.spinning)}
          />
          Refresh
        </button>
      </div>

      <ul className={cx(styles.list, 'scroll')}>
        {rows.length === 0 && !loading && (
          <li className={styles.empty}>
            No open apps found. Open the app you want to work in, then hit Refresh.
          </li>
        )}
        {rows.map((app) => {
          const allowed = selected.get(app.key)
          return (
            <li key={app.key} className={cx(styles.row, allowed && styles.selected)}>
              <label className={styles.main} data-testid="app-option">
                <input type="checkbox" checked={!!allowed} onChange={() => toggle(app)} />
                <AppIcon app={app} />
                <span className={styles.text}>
                  <span className={styles.name}>{app.name}</span>
                  <span className={styles.sub}>
                    {app.running ? (app.titles[0] ?? '') : 'Not running right now'}
                  </span>
                </span>
              </label>
              {allowed && (
                <KeywordField
                  appName={app.name}
                  value={allowed.keywords}
                  onCommit={(words) => setKeywords(app.key, words)}
                />
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AppIcon({ app }: { app: AppCandidate }): React.JSX.Element {
  if (app.icon) return <img className={styles.icon} src={app.icon} alt="" draggable={false} />
  // No icon from the OS: a letter tile, coloured per app so a list of them isn't a purple wall.
  return (
    <span
      className={styles.iconFallback}
      style={{ '--px-fill': artPastel(app.key) } as CSSProperties}
    >
      {app.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Optional per-app filter, e.g. only count Chrome when the tab title contains "docs". */
function KeywordField({
  appName,
  value,
  onCommit
}: {
  appName: string
  value: string[]
  onCommit: (keywords: string[]) => void
}): React.JSX.Element {
  const joined = value.join(', ')
  const [text, setText] = useState(joined)
  const [lastJoined, setLastJoined] = useState(joined)
  if (joined !== lastJoined) {
    // Saved value changed elsewhere: resync the field.
    setLastJoined(joined)
    setText(joined)
  }

  const commit = (): void => {
    const words = parseKeywords(text)
    if (words.join(', ') !== joined) onCommit(words)
    else setText(joined)
  }

  return (
    <input
      className={cx('input', styles.keywords)}
      placeholder="Only when the title contains… (optional, comma-separated)"
      aria-label={`Title keywords for ${appName}`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
  )
}
