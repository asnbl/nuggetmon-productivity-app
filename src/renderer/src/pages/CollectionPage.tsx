import { useId, useState, type CSSProperties } from 'react'
import { RARITY_LABEL, RARITY_ORDER, ROSTER } from '@shared/roster'
import type { GameView, OwnedMon } from '@shared/types'
import { MAX_NICKNAME_LENGTH, formatDuration } from '@shared/util'
import { CapsuleArt } from '../components/CapsuleArt'
import { HpBar } from '../components/HpBar'
import { MonPortrait } from '../components/MonPortrait'
import { cx, monName, rarityOf, speciesName } from '../lib/game'
import { act } from '../lib/toast'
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
  const living = view.mons.filter((m) => m.diedAt === null)
  const fallen = view.mons.filter((m) => m.diedAt !== null)
  const { stats } = view

  return (
    <div className={styles.page}>
      <section className={styles.stats}>
        <Stat label="Total focus" value={formatDuration(stats.totalFocusSeconds)} />
        <Stat label="Sessions completed" value={stats.sessionsCompleted} />
        <Stat label="Failed / given up" value={stats.sessionsFailed + stats.sessionsAbandoned} />
        <Stat label="Capsules pulled" value={stats.pulls} />
        <Stat label="Nuggets earned" value={stats.nuggetsEarned} />
      </section>

      <div className={styles.tabs} {...tabs.listProps} aria-label="Collection">
        <button {...tabs.tabProps('team')} className={tabClass(tab === 'team')}>
          My Nuggetmon <span className={styles.count}>{living.length}</span>
        </button>
        <button {...tabs.tabProps('dex')} className={tabClass(tab === 'dex')} data-testid="dex-tab">
          Nuggetdex{' '}
          <span className={styles.count} data-testid="dex-count">
            {view.discovered.length}/{ROSTER.length}
          </span>
        </button>
        <button {...tabs.tabProps('memorial')} className={tabClass(tab === 'memorial')}>
          Memorial <span className={styles.count}>{fallen.length}</span>
        </button>
      </div>

      <div {...tabs.panelProps(tab)}>
        {tab === 'team' && <Team view={view} living={living} />}
        {tab === 'dex' && <Dex view={view} />}
        {tab === 'memorial' && <Memorial fallen={fallen} />}
      </div>
    </div>
  )
}

const tabClass = (active: boolean): string => cx(styles.tab, active && styles.tabActive)

function Stat({ label, value }: { label: string; value: string | number }): React.JSX.Element {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>{value}</span>
      <span className="muted small">{label}</span>
    </div>
  )
}

const rarityRank = (mon: OwnedMon): number => RARITY_ORDER.indexOf(rarityOf(mon.speciesId))

function Team({ view, living }: { view: GameView; living: OwnedMon[] }): React.JSX.Element {
  const sorted = [...living].sort(
    (a, b) =>
      Number(b.uid === view.partnerUid) - Number(a.uid === view.partnerUid) ||
      rarityRank(b) - rarityRank(a) ||
      b.obtainedAt - a.obtainedAt
  )
  return (
    <div className={styles.grid}>
      {sorted.map((mon) => (
        <MonCard
          key={mon.uid}
          mon={mon}
          isPartner={mon.uid === view.partnerUid}
          locked={!!view.session}
        />
      ))}
    </div>
  )
}

function MonCard({
  mon,
  isPartner,
  locked
}: {
  mon: OwnedMon
  isPartner: boolean
  locked: boolean
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const counterId = useId()
  const rarity = rarityOf(mon.speciesId)

  const startEditing = (): void => {
    setDraft(mon.nickname ?? '')
    setEditing(true)
  }

  const saveName = (): void => {
    setEditing(false)
    if (draft.trim() !== (mon.nickname ?? '')) void act(window.nuggetmon.rename(mon.uid, draft))
  }

  return (
    <article className={cx(styles.card, isPartner && styles.partnerCard)}>
      {isPartner && <span className={styles.partnerBadge}>★ Partner</span>}
      <MonPortrait speciesId={mon.speciesId} size={112} mood={isPartner ? 'happy' : 'idle'} />
      {editing ? (
        <span className={styles.nameEdit}>
          <input
            className={cx('input', styles.nameInput)}
            value={draft}
            maxLength={MAX_NICKNAME_LENGTH}
            placeholder={speciesName(mon.speciesId)}
            aria-label={`Nickname for ${monName(mon)}`}
            aria-describedby={counterId}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setEditing(false)
            }}
          />
          <span
            id={counterId}
            className={cx(
              styles.nameCount,
              draft.length >= MAX_NICKNAME_LENGTH && styles.nameCountFull
            )}
            data-testid="nickname-count"
          >
            {draft.length}/{MAX_NICKNAME_LENGTH}
          </span>
        </span>
      ) : (
        <button
          className={styles.name}
          onClick={startEditing}
          title="Rename"
          aria-label={`Rename ${monName(mon)}`}
        >
          {monName(mon)}{' '}
          <span className={styles.pencil} aria-hidden="true">
            ✎
          </span>
        </button>
      )}
      <span className="faint small">{mon.nickname ? speciesName(mon.speciesId) : ' '}</span>
      <span className={cx('chip', styles.rarity, `rarity-${rarity}`)}>{RARITY_LABEL[rarity]}</span>
      <HpBar hp={mon.hp} maxHp={mon.maxHp} size="sm" />
      {/* The join date tells duplicates of the same species apart. */}
      <span className="muted small">
        Joined {formatShortDay(mon.obtainedAt)} · {mon.sessionsCompleted} session
        {mon.sessionsCompleted === 1 ? '' : 's'}
      </span>
      {!isPartner && (
        <button
          className={cx('btn btn-quiet', styles.makePartner)}
          onClick={() => void act(window.nuggetmon.setPartner(mon.uid))}
          disabled={locked}
          title={locked ? "You can't switch partners during a session" : undefined}
        >
          Make partner
        </button>
      )}
    </article>
  )
}

function Dex({ view }: { view: GameView }): React.JSX.Element {
  const discovered = new Set(view.discovered)
  return (
    <div className={styles.dexGrid}>
      {ROSTER.map((species, i) => {
        const found = discovered.has(species.id)
        return (
          <div
            key={species.id}
            className={cx(styles.dexCell, found && styles.dexFound, `rarity-${species.rarity}`)}
          >
            <span className={styles.dexNumber}>#{String(i + 1).padStart(3, '0')}</span>
            {found ? (
              <MonPortrait speciesId={species.id} size={84} mood="idle" lazy />
            ) : (
              // Still in a capsule: no silhouette, so the art stays a surprise.
              <span
                className={styles.dexCapsule}
                style={{ '--capsule': capsuleColour(species.id) } as CSSProperties}
              >
                <CapsuleArt>
                  <span className={styles.dexQuestion} aria-hidden="true">
                    ?
                  </span>
                </CapsuleArt>
              </span>
            )}
            <span className={styles.dexName}>{found ? species.name : '???'}</span>
          </div>
        )
      })}
    </div>
  )
}

/** The capsule colours in the machine art, softened so found entries still stand out. */
const ART_CAPSULES = ['#9d9dc8', '#e9b3bc', '#98c4a9', '#a2cfcf', '#e9cf8f', '#e2b597']

/** Each unfound slot keeps the same capsule colour; it says nothing about what's inside. */
function capsuleColour(speciesId: string): string {
  let hash = 0
  for (const ch of speciesId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return ART_CAPSULES[hash % ART_CAPSULES.length]
}

function Memorial({ fallen }: { fallen: OwnedMon[] }): React.JSX.Element {
  if (fallen.length === 0) {
    return (
      <div className={cx('card', styles.empty)}>
        <h3>No one has fallen.</h3>
        <p className="muted">Keep it that way: stay on task and your Nuggetmon stay healthy.</p>
      </div>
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
            <strong className={styles.plaqueName}>{monName(mon)}</strong>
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

/** One line on how it died. Deaths saved before fates were recorded get a plain line. */
function epitaph(mon: OwnedMon): string {
  switch (mon.fate?.outcome) {
    case 'failed':
      return mon.fate.app ? `Lost to ${mon.fate.app}` : 'Lost while you were off task'
    case 'gave-up':
      return 'Lost when you gave up'
    case 'interrupted':
      return 'Lost when the app closed mid-session'
    default:
      return 'Ran out of HP'
  }
}

function formatShortDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function formatDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}
