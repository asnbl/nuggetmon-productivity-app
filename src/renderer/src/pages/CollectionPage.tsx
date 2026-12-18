import { useEffect, useId, useState, type CSSProperties } from 'react'
import { findMon, isAlive, monName, releaseBlocker, releaseValue } from '@shared/mons'
import { RARITY_LABEL, RARITY_ORDER, ROSTER } from '@shared/roster'
import type { GameView, OwnedMon, Stats as LifetimeStats } from '@shared/types'
import { formatCount, formatDuration, plural } from '@shared/util'
import { CapsuleArt } from '../components/CapsuleArt'
import { Coins } from '../components/Coins'
import { DexDetails } from '../components/DexDetails'
import { HpBar } from '../components/HpBar'
import { HeartIcon, StarIcon } from '../components/Icons'
import { LevelBadge } from '../components/LevelBadge'
import { Modal } from '../components/Modal'
import { MonDetails } from '../components/MonDetails'
import { MonPortrait } from '../components/MonPortrait'
import { BonusStatus } from '../components/PartnerBonus'
import { artPastel, cx, epitaph, formatDay, levelLabel, rarityOf, speciesName } from '../lib/game'
import { act, showToast } from '../lib/toast'
import { useTabs } from '../lib/useTabs'
import styles from './CollectionPage.module.css'

export type CollectionTab = 'team' | 'dex' | 'memorial'
const TABS: readonly CollectionTab[] = ['team', 'dex', 'memorial']

export function CollectionPage({
  view,
  tab,
  onTab
}: {
  view: GameView
  /** Owned by App so other screens (a session result) can open a specific tab. */
  tab: CollectionTab
  onTab: (tab: CollectionTab) => void
}): React.JSX.Element {
  const tabs = useTabs(TABS, tab, onTab)
  // By uid, so the card follows the live save (a rename, a release) while it's open.
  const [openUid, setOpenUid] = useState<string | null>(null)
  const openMon = findMon(view, openUid)
  const [openSpecies, setOpenSpecies] = useState<string | null>(null)
  const living = view.mons.filter(isAlive)
  const fallen = view.mons.filter((m) => !isAlive(m))
  const team = useTeamControls(view, living, tab)

  return (
    <div className={styles.page}>
      <h2 className="sr-only" tabIndex={-1} data-catch-focus>
        Collection
      </h2>
      {tab === 'team' && <StatsRow stats={view.stats} />}

      {/* Tabs and the team's tools share one bar that stays put on long lists. */}
      <div className={styles.bar}>
        <div className={styles.tabs} {...tabs.listProps} aria-label="Collection">
          <button {...tabs.tabProps('team')} className={tabClass(tab === 'team')}>
            My Nuggetmon <span className={styles.count}>{living.length}</span>
          </button>
          <button
            {...tabs.tabProps('dex')}
            className={tabClass(tab === 'dex')}
            data-testid="dex-tab"
          >
            Nuggetdex{' '}
            <span className={styles.count} data-testid="dex-count">
              {view.discovered.length}/{ROSTER.length}
            </span>
          </button>
          <button {...tabs.tabProps('memorial')} className={tabClass(tab === 'memorial')}>
            Memorial <span className={styles.count}>{fallen.length}</span>
          </button>
        </div>
        {tab === 'team' && <TeamToolbar team={team} />}
      </div>

      <div {...tabs.panelProps(tab)}>
        {tab === 'team' && <Team view={view} team={team} onOpen={setOpenUid} />}
        {tab === 'dex' && <Dex view={view} onOpen={setOpenSpecies} />}
        {tab === 'memorial' && <Memorial fallen={fallen} onOpen={setOpenUid} />}
      </div>

      {openMon && <MonDetails mon={openMon} view={view} onClose={() => setOpenUid(null)} />}
      {openSpecies && (
        <DexDetails speciesId={openSpecies} view={view} onClose={() => setOpenSpecies(null)} />
      )}
    </div>
  )
}

const tabClass = (active: boolean): string => cx(styles.tab, active && styles.tabActive)

/* ---------- Lifetime stats ---------- */

/** A new player gets one welcoming line instead of a strip of zeros. */
function StatsRow({ stats }: { stats: LifetimeStats }): React.JSX.Element {
  const cutShort = stats.sessionsFailed + stats.sessionsAbandoned
  const started = stats.sessionsCompleted + cutShort > 0 || stats.pulls > 0
  return (
    <section className={styles.stats} aria-label="Lifetime stats" data-testid="stats">
      {started ? (
        <dl className={styles.statList}>
          <Stat label="Total focus" value={formatDuration(stats.totalFocusSeconds)} />
          <Stat label="Sessions completed" count={stats.sessionsCompleted} />
          <Stat
            label="Sessions cut short"
            count={cutShort}
            title="Lost to distraction or given up"
          />
          <Stat label="Capsules pulled" count={stats.pulls} />
          <Stat label="Nuggets earned" count={stats.nuggetsEarned} />
        </dl>
      ) : (
        <p className={styles.statsEmpty}>Your totals show up here after your first session.</p>
      )}
    </section>
  )
}

function Stat({
  label,
  value,
  count,
  title
}: {
  label: string
  /** Already formatted, like a duration. */
  value?: string
  /** A plain number: grouped, or shortened once it gets big, with the exact one on hover. */
  count?: number
  title?: string
}): React.JSX.Element {
  const shown = value ?? formatCount(count ?? 0)
  const exact = count !== undefined && shown !== String(count) ? count.toLocaleString() : undefined
  return (
    // dt comes first so screen readers say the label before the number; CSS flips them.
    <div className={styles.stat} title={title}>
      <dt className="muted small">{label}</dt>
      <dd className={styles.statValue} title={exact}>
        {shown}
      </dd>
    </div>
  )
}

/* ---------- Sorting ---------- */

type SortKey = 'rarity' | 'level' | 'name' | 'newest' | 'oldest'

const SORTS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: 'rarity', label: 'Rarity' },
  { key: 'level', label: 'Level' },
  { key: 'name', label: 'Name' },
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' }
]

const SORT_STORAGE_KEY = 'nuggetmon.collectionSort'

/** The last sort picked, so the collection opens the way the player left it. */
function storedSort(): SortKey {
  try {
    const saved = localStorage.getItem(SORT_STORAGE_KEY)
    return SORTS.some((s) => s.key === saved) ? (saved as SortKey) : 'rarity'
  } catch {
    return 'rarity'
  }
}

const FAVORITES_ONLY_KEY = 'nuggetmon.collectionFavoritesOnly'

/** Whether the team was last left showing favourites only. */
function storedFavoritesOnly(): boolean {
  try {
    return localStorage.getItem(FAVORITES_ONLY_KEY) === 'true'
  } catch {
    return false
  }
}

const rarityRank = (mon: OwnedMon): number => RARITY_ORDER.indexOf(rarityOf(mon.speciesId))
const byName = (a: OwnedMon, b: OwnedMon): number =>
  monName(a).localeCompare(monName(b), undefined, { sensitivity: 'base' })
const byOldest = (a: OwnedMon, b: OwnedMon): number => a.obtainedAt - b.obtainedAt

/** Name, then join date, settles every tie so the grid never reshuffles between renders. */
const COMPARE: Record<SortKey, (a: OwnedMon, b: OwnedMon) => number> = {
  rarity: (a, b) => rarityRank(b) - rarityRank(a) || byName(a, b) || byOldest(a, b),
  level: (a, b) => b.level - a.level || b.xp - a.xp || byName(a, b) || byOldest(a, b),
  name: (a, b) => byName(a, b) || byOldest(a, b),
  newest: (a, b) => byOldest(b, a) || byName(a, b),
  oldest: (a, b) => byOldest(a, b) || byName(a, b)
}

/** The partner always leads, then favourites, so the ones you care about never get buried. */
function sortTeam(mons: OwnedMon[], partnerUid: string | null, key: SortKey): OwnedMon[] {
  return [...mons].sort(
    (a, b) =>
      Number(b.uid === partnerUid) - Number(a.uid === partnerUid) ||
      Number(b.favorite) - Number(a.favorite) ||
      COMPARE[key](a, b)
  )
}

/* ---------- My Nuggetmon ---------- */

interface TeamControls {
  sort: SortKey
  changeSort: (key: SortKey) => void
  selecting: boolean
  startSelecting: () => void
  stopSelecting: () => void
  picked: ReadonlySet<string>
  setPicked: (picked: ReadonlySet<string>) => void
  toggle: (uid: string) => void
  /** The living team in display order, narrowed to favourites when the filter is on. */
  sorted: OwnedMon[]
  favoritesOnly: boolean
  toggleFavoritesOnly: () => void
  favoriteCount: number
  releasable: OwnedMon[]
  /** Ticked and still releasable. */
  selected: OwnedMon[]
  /** What releasing the selection pays. */
  nuggets: number
}

/**
 * Sort and selection state for the team. It lives above the tab panel because its toolbar
 * sits in the page's sticky bar, next to the tabs, rather than inside the team list.
 */
function useTeamControls(view: GameView, living: OwnedMon[], tab: CollectionTab): TeamControls {
  const [sort, setSort] = useState<SortKey>(storedSort)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [shownTab, setShownTab] = useState(tab)
  const [favoritesOnly, setFavoritesOnly] = useState(storedFavoritesOnly)

  // Leaving the tab ends select mode, as it did when the team list unmounted.
  if (tab !== shownTab) {
    setShownTab(tab)
    setSelecting(false)
    setPicked(new Set())
  }

  // The filter only narrows what is shown: selection and releasing still see the whole team.
  const everyone = sortTeam(living, view.partnerUid, sort)
  const shown = favoritesOnly ? everyone.filter((m) => m.favorite) : everyone
  const releasable = everyone.filter((m) => !releaseBlocker(view, m))
  // Only what is still releasable counts: a mon favourited or made partner since it was ticked
  // drops out instead of failing the whole release.
  const selected = releasable.filter((m) => picked.has(m.uid))
  const nuggets = selected.reduce((sum, m) => sum + releaseValue(m.speciesId), 0)

  // Forget ticks that stopped being releasable (made partner, favourited, gone), so a mon
  // unfavourited later doesn't quietly rejoin the selection. Settles in one extra render.
  if (picked.size !== selected.length) setPicked(new Set(selected.map((m) => m.uid)))

  const changeSort = (key: SortKey): void => {
    setSort(key)
    try {
      localStorage.setItem(SORT_STORAGE_KEY, key)
    } catch {
      // Storage can be unavailable; the choice still applies until the app closes.
    }
  }

  const toggleFavoritesOnly = (): void => {
    const next = !favoritesOnly
    setFavoritesOnly(next)
    try {
      localStorage.setItem(FAVORITES_ONLY_KEY, String(next))
    } catch {
      // Storage can be unavailable; the filter still applies until the app closes.
    }
  }

  const stopSelecting = (): void => {
    setSelecting(false)
    setPicked(new Set())
  }

  const toggle = (uid: string): void => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(uid)) next.add(uid)
      return next
    })
  }

  // Esc leaves select mode, unless a dialog is open and the key is closing that instead.
  useEffect(() => {
    if (!selecting) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]')) return
      setSelecting(false)
      setPicked(new Set())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting])

  return {
    sort,
    changeSort,
    selecting,
    startSelecting: () => setSelecting(true),
    stopSelecting,
    picked,
    setPicked,
    toggle,
    sorted: shown,
    favoritesOnly,
    toggleFavoritesOnly,
    favoriteCount: everyone.filter((m) => m.favorite).length,
    releasable,
    selected,
    nuggets
  }
}

function TeamToolbar({ team }: { team: TeamControls }): React.JSX.Element {
  const sortId = useId()
  const { selecting, releasable, selected } = team
  return (
    <div className={styles.toolbar}>
      {selecting ? (
        <div className={styles.selectTools} role="group" aria-label="Selection">
          <button
            className="btn btn-small"
            onClick={() => team.setPicked(new Set(releasable.map((m) => m.uid)))}
            disabled={releasable.length === 0 || selected.length === releasable.length}
          >
            Select all releasable
          </button>
          <button
            className="btn btn-small btn-quiet"
            onClick={() => team.setPicked(new Set())}
            disabled={selected.length === 0}
          >
            Clear
          </button>
        </div>
      ) : (
        <>
          <button
            className={cx('btn btn-small', styles.favFilter)}
            aria-pressed={team.favoritesOnly}
            onClick={team.toggleFavoritesOnly}
            title={team.favoritesOnly ? 'Showing favourites only' : 'Show favourites only'}
            data-testid="favorites-filter"
          >
            <HeartIcon filled={team.favoritesOnly} />
            Favourites
          </button>
          <label className={styles.sort} htmlFor={sortId}>
            <span className="muted small">Sort by</span>
            <select
              id={sortId}
              className={cx('input', styles.select)}
              value={team.sort}
              onChange={(e) => team.changeSort(e.target.value as SortKey)}
              data-testid="sort"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {/* The one way in and out of select mode, besides Esc: "Select" turns into "Cancel". */}
      <button
        className="btn btn-small"
        onClick={() => (selecting ? team.stopSelecting() : team.startSelecting())}
        disabled={!selecting && releasable.length === 0}
        title={
          !selecting && releasable.length === 0
            ? "Your partner and favourites can't be released"
            : undefined
        }
        data-testid="select-mode"
      >
        {selecting ? 'Cancel' : 'Select'}
      </button>
    </div>
  )
}

function Team({
  view,
  team,
  onOpen
}: {
  view: GameView
  team: TeamControls
  onOpen: (uid: string) => void
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const { selecting, picked, selected, nuggets } = team

  // A selection emptied under the open dialog (its last pick became the partner, say) closes
  // it for good, rather than leaving it to pop back up at the next tick.
  if (confirming && selected.length === 0) setConfirming(false)

  return (
    <div className={styles.team}>
      <div className={styles.grid}>
        {team.sorted.map((mon) => (
          <MonCard
            key={mon.uid}
            mon={mon}
            isPartner={mon.uid === view.partnerUid}
            onOpen={() => onOpen(mon.uid)}
            select={
              selecting
                ? {
                    checked: picked.has(mon.uid),
                    blocker: releaseBlocker(view, mon),
                    onToggle: () => team.toggle(mon.uid)
                  }
                : null
            }
          />
        ))}
      </div>

      {team.favoritesOnly && team.sorted.length === 0 && (
        <p className="muted" data-testid="no-favorites">
          No favourites yet. Heart a Nuggetmon to keep it here.
        </p>
      )}

      {selecting && (
        <div className={styles.releaseBar} data-testid="release-bar">
          <span className={styles.releaseText}>
            <span className={styles.releaseCount} aria-live="polite">
              {selected.length === 0
                ? 'Pick the Nuggetmon to release'
                : `${selected.length} selected`}
            </span>
            <span className="muted small">
              Your partner and favourites stay. <kbd>Esc</kbd> to stop.
            </span>
          </span>
          <button
            className="btn btn-danger"
            onClick={() => setConfirming(true)}
            disabled={selected.length === 0}
            data-testid="release-selected"
          >
            Release {selected.length} ·{' '}
            <Coins amount={`+${nuggets}`} size="sm" className={styles.btnCoins} />
          </button>
        </div>
      )}

      {confirming && (
        <ConfirmRelease
          view={view}
          mons={selected}
          nuggets={nuggets}
          onCancel={() => setConfirming(false)}
          onReleased={() => {
            setConfirming(false)
            team.stopSelecting()
          }}
        />
      )}
    </div>
  )
}

function ConfirmRelease({
  view,
  mons,
  nuggets,
  onCancel,
  onReleased
}: {
  view: GameView
  mons: OwnedMon[]
  nuggets: number
  onCancel: () => void
  onReleased: () => void
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const who = mons.length === 1 ? monName(mons[0]) : `${mons.length} Nuggetmon`
  // Easy to sweep up with "Select all releasable", so they're called out rather than buried
  // in the list: the rarest kind, and any species that would leave the team entirely.
  const going = new Set(mons.map((m) => m.uid))
  const lastOf = new Set(
    mons
      .map((m) => m.speciesId)
      .filter((id) => !view.mons.some((m) => m.speciesId === id && isAlive(m) && !going.has(m.uid)))
  )
  const lastNames = [...lastOf].map(speciesName)

  const release = async (): Promise<void> => {
    setBusy(true)
    const result = await act(window.nuggetmon.release(mons.map((m) => m.uid)))
    setBusy(false)
    if (!result.ok) return onCancel()
    showToast(`Released ${who}. +${result.value} nuggets`)
    onReleased()
  }

  return (
    <Modal
      label={`Release ${who}?`}
      onClose={busy ? undefined : onCancel}
      className={styles.confirm}
      testId="release-confirm"
    >
      <h2>Release {who}?</h2>
      <ul className={styles.confirmList}>
        {mons.map((mon) => {
          const rarity = rarityOf(mon.speciesId)
          const species = speciesName(mon.speciesId)
          return (
            <li key={mon.uid} className={styles.confirmItem}>
              <MonPortrait speciesId={mon.speciesId} size={44} />
              <span className={styles.confirmName}>
                <strong>{monName(mon)}</strong>
                <span className="muted small">
                  {levelLabel(mon.level)}
                  {mon.nickname && ` · ${species}`}
                  {mon.sessionsCompleted > 0 &&
                    ` · ${plural(mon.sessionsCompleted, 'session')} together`}
                </span>
                {(rarity === 'legendary' || lastOf.has(mon.speciesId)) && (
                  <span className={styles.confirmFlags}>
                    {rarity === 'legendary' && (
                      <span className={cx('chip chip-rarity', `rarity-${rarity}`)}>
                        {RARITY_LABEL[rarity]}
                      </span>
                    )}
                    {lastOf.has(mon.speciesId) && (
                      <span className={styles.lastOne}>Your last {species}</span>
                    )}
                  </span>
                )}
              </span>
              <Coins amount={`+${releaseValue(mon.speciesId)}`} size="sm" />
            </li>
          )
        })}
      </ul>
      <p className="muted" data-testid="release-warning">
        {lastNames.length > 0 &&
          (lastNames.length <= 3
            ? `No ${joinOr(lastNames)} will be left on your team. `
            : `${lastNames.length} species will be gone from your team. `)}
        {mons.length === 1 ? 'They go' : 'They all go'} back to the wild for good. This can&apos;t
        be undone.
      </p>
      <div className={styles.confirmActions}>
        <button className="btn" onClick={onCancel} disabled={busy} autoFocus>
          Keep {mons.length === 1 ? 'them' : 'them all'}
        </button>
        <button
          className="btn btn-danger"
          onClick={() => void release()}
          disabled={busy}
          data-testid="confirm-release"
        >
          Release for <Coins amount={`+${nuggets}`} size="sm" className={styles.btnCoins} />
        </button>
      </div>
    </Modal>
  )
}

/** "Kirby", "Kirby or Teemo", "Kirby, Teemo or Goku". */
function joinOr(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`
}

interface SelectState {
  checked: boolean
  blocker: string | null
  onToggle: () => void
}

/**
 * Just enough to pick one out: the portrait, the name, the level and HP. Everything else
 * (renaming, the partner, the join date) is on the details card a click away, so each card is
 * one stop for the keyboard plus its heart.
 */
function MonCard({
  mon,
  isPartner,
  onOpen,
  select
}: {
  mon: OwnedMon
  isPartner: boolean
  onOpen: () => void
  /** Set in select mode: the card becomes one big checkbox. */
  select: SelectState | null
}): React.JSX.Element {
  const blockerId = useId()
  const name = monName(mon)
  const blocked = !!select?.blocker
  const rarity = rarityOf(mon.speciesId)

  return (
    <article
      className={cx(
        styles.card,
        isPartner && styles.partnerCard,
        select?.checked && styles.cardPicked,
        blocked && styles.cardBlocked
      )}
      data-testid="mon-card"
    >
      {isPartner && (
        <span className={styles.partnerBadge}>
          <StarIcon />
          Partner
        </span>
      )}

      {select ? (
        // Decoration only: the stretched button below is the real checkbox.
        <input
          type="checkbox"
          className={styles.corner}
          checked={select.checked}
          disabled={blocked}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
      ) : (
        <button
          className={cx(styles.corner, styles.fav)}
          aria-pressed={mon.favorite}
          aria-label={`Favourite ${name}`}
          title={mon.favorite ? 'Favourite (protected from release)' : 'Add to favourites'}
          onClick={() => void act(window.nuggetmon.setFavorite(mon.uid, !mon.favorite))}
          data-testid="favorite"
        >
          <HeartIcon filled={mon.favorite} className={styles.heart} />
        </button>
      )}

      {/* Covers the whole card (see .stretch) so a click anywhere opens it, or ticks it. */}
      {select ? (
        <button
          className={styles.stretch}
          role="checkbox"
          aria-checked={select.checked}
          aria-disabled={blocked || undefined}
          aria-label={`Select ${name}`}
          aria-describedby={blocked ? blockerId : undefined}
          title={select.blocker ?? undefined}
          onClick={() => !blocked && select.onToggle()}
        >
          <MonPortrait speciesId={mon.speciesId} size={112} mood="idle" />
        </button>
      ) : (
        <button
          className={styles.stretch}
          aria-haspopup="dialog"
          aria-label={`Details for ${name}`}
          onClick={onOpen}
        >
          <MonPortrait speciesId={mon.speciesId} size={112} mood={isPartner ? 'happy' : 'idle'} />
        </button>
      )}

      <span className={styles.name}>{name}</span>
      {/* Kept even when empty, so nicknamed and plain cards line up across a row. */}
      <span className={styles.species}>{mon.nickname && speciesName(mon.speciesId)}</span>
      <span
        className={cx('chip chip-rarity', styles.cardRarity, `rarity-${rarity}`)}
        data-testid="card-rarity"
      >
        {RARITY_LABEL[rarity]}
      </span>

      <span className={styles.cardFoot}>
        <LevelBadge level={mon.level} />
        {/* In select mode, what releasing it pays (or why it stays) takes the HP bar's place,
            so the cards keep their height. */}
        {select ? (
          <span id={blockerId} className={styles.cardNote}>
            {blocked ? (
              <>
                <span aria-hidden="true">{isPartner ? 'Partner' : 'Favourite'} · stays</span>
                <span className="sr-only">{select.blocker}</span>
              </>
            ) : (
              <Coins amount={`+${releaseValue(mon.speciesId)}`} size="sm" />
            )}
          </span>
        ) : (
          <HpBar name={name} hp={mon.hp} maxHp={mon.maxHp} size="sm" />
        )}
      </span>
      <BonusStatus mon={mon} />
    </article>
  )
}

/* ---------- Nuggetdex ---------- */

function Dex({
  view,
  onOpen
}: {
  view: GameView
  onOpen: (speciesId: string) => void
}): React.JSX.Element {
  const discovered = new Set(view.discovered)
  return (
    <div className={styles.dexGrid}>
      {ROSTER.map((species, i) => {
        const found = discovered.has(species.id)
        const content = (
          <>
            <span className={styles.dexHead}>
              <span className={styles.dexNumber}>#{String(i + 1).padStart(3, '0')}</span>
              {/* Rarity in words as well as the frame's tint, so it never rests on colour. */}
              {found && (
                <span className={styles.dexRarity} data-testid="dex-rarity">
                  {RARITY_LABEL[species.rarity]}
                </span>
              )}
            </span>
            {found ? (
              <span className={styles.dexArt}>
                <MonPortrait speciesId={species.id} size={84} mood="idle" lazy decorative />
              </span>
            ) : (
              // Still in a capsule: no silhouette, so the art stays a surprise.
              <span
                className={styles.dexCapsule}
                // Each unfound slot keeps its colour; it says nothing about what's inside.
                style={{ '--capsule': artPastel(species.id) } as CSSProperties}
              >
                <CapsuleArt>
                  <span className={styles.dexQuestion} aria-hidden="true">
                    ?
                  </span>
                </CapsuleArt>
              </span>
            )}
            <span className={styles.dexName}>
              {found ? (
                species.name
              ) : (
                <>
                  <span aria-hidden="true">???</span>
                  <span className="sr-only">Not found yet</span>
                </>
              )}
            </span>
          </>
        )
        const cellClass = cx(
          styles.dexCell,
          found ? styles.dexFound : styles.dexUnfound,
          `rarity-${species.rarity}`
        )
        // Found entries open up for a closer look; the rest stay a mystery, so not a button.
        return found ? (
          <button
            key={species.id}
            className={cellClass}
            aria-haspopup="dialog"
            onClick={() => onOpen(species.id)}
            data-testid="dex-cell"
          >
            {content}
          </button>
        ) : (
          <div key={species.id} className={cellClass} data-testid="dex-cell">
            {content}
          </div>
        )
      })}
    </div>
  )
}

/* ---------- Memorial ---------- */

function Memorial({
  fallen,
  onOpen
}: {
  fallen: OwnedMon[]
  onOpen: (uid: string) => void
}): React.JSX.Element {
  if (fallen.length === 0) {
    // One blank headstone in the Memorial's own stone, quieter than a card shouting "empty".
    return (
      <section className={cx(styles.memorial, styles.memorialEmpty)}>
        <div className={cx(styles.plaque, styles.plaqueEmpty)} data-testid="memorial-empty">
          <h3 className={styles.plaqueName}>No one has fallen.</h3>
          <p className={styles.epitaph}>Nuggetmon that run out of HP rest here for good.</p>
        </div>
      </section>
    )
  }
  const sorted = [...fallen].sort((a, b) => (b.diedAt ?? 0) - (a.diedAt ?? 0))
  return (
    <section className={styles.memorial}>
      <p className={styles.memorialIntro}>
        Every Nuggetmon that ran out of HP rests here. Death is permanent, so they stay.
      </p>
      <ol className={styles.plaques}>
        {sorted.map((mon) => (
          <li key={mon.uid} className={styles.plaque} data-testid="memorial-plaque">
            <MonPortrait speciesId={mon.speciesId} size={96} mood="gone" />
            {/* The name is the plaque's button, stretched over the whole stone. */}
            <button
              className={cx(styles.stretch, styles.plaqueName)}
              aria-haspopup="dialog"
              onClick={() => onOpen(mon.uid)}
            >
              {monName(mon)}
            </button>
            {mon.nickname && (
              <span className={styles.plaqueSpecies}>{speciesName(mon.speciesId)}</span>
            )}
            <p className={styles.epitaph} data-testid="epitaph">
              {epitaph(mon)}
            </p>
            <p className={styles.plaqueMeta}>
              <time dateTime={new Date(mon.diedAt ?? 0).toISOString()}>
                {formatDay(mon.diedAt ?? 0)}
              </time>
              <span>
                {mon.sessionsCompleted} session{mon.sessionsCompleted === 1 ? '' : 's'} together
              </span>
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
