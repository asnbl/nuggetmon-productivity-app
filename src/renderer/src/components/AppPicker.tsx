import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import type { AllowedApp, AppCandidate } from '@shared/types'
import { parseKeywords, plural } from '@shared/util'
import { artPastel, cx } from '../lib/game'
import { act, showToast } from '../lib/toast'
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
  /** Which row's title filter is open for editing. */
  const [editing, setEditing] = useState<string | null>(null)
  const rowId = useId()

  // Optimistic edits: show the change immediately, until the main process confirms it.
  const [pending, setPending] = useState<AllowedApp[] | null>(null)
  const allowlist = pending && fingerprint(pending) !== fingerprint(saved) ? pending : saved

  // Ticked apps lead the list, but only as of the last scan: re-sorting on every tick would
  // move rows out from under the cursor.
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set(saved.map((a) => a.key)))
  const latest = useRef(allowlist)
  useEffect(() => {
    latest.current = allowlist
  })
  const load = useCallback((list: AppCandidate[]) => {
    setPinned(new Set(latest.current.map((a) => a.key)))
    setCandidates(list)
  }, [])

  // Scan open windows once when the picker appears.
  useEffect(() => {
    let cancelled = false
    void window.nuggetmon.listApps().then((list) => {
      if (!cancelled) load(list)
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      const list = await window.nuggetmon.listApps()
      load(list)
      showToast(`Found ${plural(list.filter((a) => a.running).length, 'open app')}`)
    } finally {
      setRefreshing(false)
    }
  }, [load])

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
  const scanned: AppCandidate[] =
    candidates ??
    allowlist.map((a) => ({
      key: a.key,
      name: a.name,
      path: a.path,
      titles: [],
      icon: null,
      running: false
    }))
  // A stable sort keeps the scan's own order (running first, then A–Z) within each group.
  const rows = [...scanned].sort((a, b) => Number(pinned.has(b.key)) - Number(pinned.has(a.key)))

  return (
    <div className={styles.picker}>
      <div className={styles.toolbar}>
        <span className="muted small">
          {selected.size === 0 ? 'None ticked yet' : `${selected.size} ticked`}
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
        {rows.length === 0 && (
          <li className={styles.empty}>
            {loading
              ? 'Looking for open apps…'
              : 'No open apps. Open the one you work in, then Refresh.'}
          </li>
        )}
        {rows.map((app, i) => {
          const allowed = selected.get(app.key)
          const open = allowed && editing === app.key
          const subId = `${rowId}-${i}`
          return (
            <li key={app.key} className={cx(styles.row, allowed && styles.selected)}>
              <div className={styles.line}>
                <label className={styles.main} data-testid="app-option">
                  {/* Named by the app alone; its window title is the description, so the
                      list reads "Chrome" rather than "C, Chrome, Inbox (3) – Gmail". */}
                  <input
                    type="checkbox"
                    checked={!!allowed}
                    onChange={() => toggle(app)}
                    aria-describedby={subId}
                  />
                  <AppIcon app={app} />
                  <span className={styles.text}>
                    <span className={styles.name}>{app.name}</span>
                    <span className={styles.sub} id={subId} aria-hidden="true">
                      {app.running ? (app.titles[0] ?? '') : 'Not running'}
                    </span>
                  </span>
                </label>
                {/* The title filter only matters for a few apps (browsers, mostly), so it
                    stays a small link until it's wanted. */}
                {allowed && !open && (
                  <button
                    className={cx('btn btn-quiet btn-small', styles.filterLink)}
                    onClick={() => setEditing(app.key)}
                    title={
                      allowed.keywords.length > 0
                        ? `Only counts when the title contains: ${allowed.keywords.join(', ')}`
                        : undefined
                    }
                  >
                    {allowed.keywords.length > 0 ? (
                      <span className={styles.filterSummary}>
                        Only: {allowed.keywords.join(', ')}
                      </span>
                    ) : (
                      <>
                        <span aria-hidden="true">+</span> Title filter
                      </>
                    )}
                    <span className="sr-only"> for {app.name}</span>
                  </button>
                )}
              </div>
              {open && (
                <KeywordField
                  appName={app.name}
                  value={allowed.keywords}
                  onCommit={(words) => setKeywords(app.key, words)}
                  onDone={() => setEditing(null)}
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
      aria-hidden="true"
    >
      {app.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Optional per-app filter, e.g. only count Chrome when the tab title contains "docs". */
function KeywordField({
  appName,
  value,
  onCommit,
  onDone
}: {
  appName: string
  value: string[]
  onCommit: (keywords: string[]) => void
  onDone: () => void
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
    onDone()
  }

  return (
    <input
      className={cx('input', styles.keywords)}
      placeholder="Title contains, e.g. docs, jira"
      aria-label={`Title keywords for ${appName}`}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      autoFocus
    />
  )
}
