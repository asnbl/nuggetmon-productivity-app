import { useEffect, useId, useRef, useState } from 'react'
import {
  findMon,
  isAlive,
  levelProgress,
  monName,
  releaseBlocker,
  releaseValue
} from '@shared/mons'
import { RARITY_LABEL, ROSTER } from '@shared/roster'
import type { GameView, OwnedMon } from '@shared/types'
import { MAX_NICKNAME_LENGTH, formatDuration } from '@shared/util'
import { PARTNER_LOCKED, cx, epitaph, formatDay, rarityOf, speciesName } from '../lib/game'
import { act, showToast } from '../lib/toast'
import { Blocks } from './Blocks'
import { Coins } from './Coins'
import { HpBar } from './HpBar'
import { HeartIcon, PencilIcon, StarIcon } from './Icons'
import { LevelBadge } from './LevelBadge'
import { Modal } from './Modal'
import { MonPortrait } from './MonPortrait'
import styles from './MonDetails.module.css'

/** Blocks in the XP bar. Fixed, since XP per level grows; each block is a tenth of the way. */
const XP_BLOCKS = 10

/** "#007": the species' place in the Nuggetdex. */
function dexNumber(speciesId: string): string {
  return `#${String(ROSTER.findIndex((s) => s.id === speciesId) + 1).padStart(3, '0')}`
}

/**
 * Everything about one Nuggetmon, opened from the collection or the Memorial. The living can be
 * renamed, favourited, made partner or released here; the fallen are shown read-only.
 */
export function MonDetails({
  mon,
  view,
  onClose
}: {
  mon: OwnedMon
  view: GameView
  onClose: () => void
}): React.JSX.Element {
  // Read the latest copy from the view, so a rename or favourite shows up without reopening.
  const live = findMon(view, mon.uid) ?? mon
  const alive = isAlive(live)
  const name = monName(live)
  const rarity = rarityOf(live.speciesId)
  const species = speciesName(live.speciesId)
  const isPartner = live.uid === view.partnerUid

  return (
    <Modal
      label={`${name}, ${species}`}
      onClose={onClose}
      className={cx(styles.dialog, !alive && styles.fallen)}
      testId="mon-details"
      tone={alive ? undefined : 'solemn'}
    >
      <div className={styles.top}>
        <span className={styles.dexNumber}>{dexNumber(live.speciesId)}</span>
        <span className={cx('chip chip-rarity', `rarity-${rarity}`)}>{RARITY_LABEL[rarity]}</span>
        {isPartner && alive && (
          <span className={styles.partnerBadge}>
            <StarIcon />
            Partner
          </span>
        )}
      </div>

      <div className={styles.body}>
        <div className={styles.portraitCol}>
          <MonPortrait
            speciesId={live.speciesId}
            size={168}
            mood={alive ? (isPartner ? 'happy' : 'idle') : 'gone'}
          />
          {alive && <LevelMeter mon={live} />}
        </div>

        <div className={styles.info}>
          {/* The heart sits by the name rather than in the corner, where a close button would
              be, and comes after it for the keyboard. */}
          {alive ? (
            <div className={styles.nameRow}>
              <NameEditor mon={live} />
              <FavoriteToggle mon={live} />
            </div>
          ) : (
            <h2 className={styles.name}>{name}</h2>
          )}
          {live.nickname && <p className={styles.species}>{species}</p>}

          {alive ? (
            <HpBar name={name} hp={live.hp} maxHp={live.maxHp} size="md" />
          ) : (
            <p className={styles.epitaph} data-testid="details-epitaph">
              {epitaph(live)}
            </p>
          )}

          <dl className={styles.facts}>
            <dt>Caught</dt>
            <dd>
              <time dateTime={new Date(live.obtainedAt).toISOString()}>
                {formatDay(live.obtainedAt)}
              </time>
            </dd>
            {!alive && (
              <>
                <dt>Died</dt>
                <dd>
                  <time dateTime={new Date(live.diedAt ?? 0).toISOString()}>
                    {formatDay(live.diedAt ?? 0)}
                  </time>
                </dd>
                <dt>Level</dt>
                <dd>{live.level}</dd>
              </>
            )}
            <dt>Sessions completed</dt>
            <dd data-testid="details-sessions">{live.sessionsCompleted}</dd>
            <dt>Focus time together</dt>
            <dd>{formatDuration(live.focusSeconds)}</dd>
          </dl>
        </div>
      </div>

      {alive ? (
        <Actions mon={live} view={view} isPartner={isPartner} onClose={onClose} />
      ) : (
        <div className={styles.actions}>
          <p className={styles.restNote}>Resting in the Memorial.</p>
          <button className="btn" onClick={onClose} autoFocus data-testid="details-close">
            Close
          </button>
        </div>
      )}
    </Modal>
  )
}

/** Level and how far it is to the next, as pixel blocks. */
function LevelMeter({ mon }: { mon: OwnedMon }): React.JSX.Element {
  const progress = levelProgress(mon)
  const lit = progress.maxed ? XP_BLOCKS : Math.floor(progress.ratio * XP_BLOCKS)
  return (
    <div className={styles.level}>
      <div className={styles.levelRow}>
        <LevelBadge level={mon.level} size="lg" />
        <span className={styles.xpText} data-testid="details-xp">
          {progress.maxed ? 'Max level' : `${progress.xp}/${progress.needed} XP`}
        </span>
      </div>
      <div
        className={styles.xpTrack}
        role="meter"
        aria-label={`${monName(mon)}'s XP toward the next level`}
        aria-valuemin={0}
        aria-valuemax={progress.maxed ? 1 : progress.needed}
        aria-valuenow={progress.maxed ? 1 : progress.xp}
        aria-valuetext={progress.maxed ? 'Max level' : undefined}
      >
        <Blocks count={XP_BLOCKS} lit={lit} on={styles.xpOn} />
      </div>
    </div>
  )
}

/** A heart, not a star: the star already means "partner". */
function FavoriteToggle({ mon }: { mon: OwnedMon }): React.JSX.Element {
  const name = monName(mon)
  return (
    <button
      className={cx(styles.favorite, mon.favorite && styles.favoriteOn)}
      aria-pressed={mon.favorite}
      aria-label={`Favourite ${name}`}
      title={mon.favorite ? 'Favourite: safe from release' : 'Mark as favourite'}
      onClick={() => void act(window.nuggetmon.setFavorite(mon.uid, !mon.favorite))}
      data-testid="details-favorite"
    >
      <HeartIcon filled={mon.favorite} className={styles.heart} />
    </button>
  )
}

/** The name as a heading that turns into a field, with the same limits as everywhere else. */
function NameEditor({ mon }: { mon: OwnedMon }): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const counterId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const name = monName(mon)

  // Hand focus back to the name once the field closes, so it isn't lost to the page.
  useEffect(() => {
    if (wasEditing.current && !editing) buttonRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const save = (): void => {
    setEditing(false)
    if (draft.trim() !== (mon.nickname ?? '')) void act(window.nuggetmon.rename(mon.uid, draft))
  }

  if (editing) {
    return (
      <span className={styles.nameEdit}>
        <input
          className={cx('input', styles.nameInput)}
          value={draft}
          maxLength={MAX_NICKNAME_LENGTH}
          placeholder={speciesName(mon.speciesId)}
          aria-label={`Nickname for ${name}`}
          aria-describedby={counterId}
          autoFocus
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // Otherwise the same key press clicks the name button that takes focus next.
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (e.key === 'Escape') {
              // Cancels the edit only; the card stays open.
              e.stopPropagation()
              setEditing(false)
            }
          }}
          data-testid="details-name-input"
        />
        <span
          id={counterId}
          className={cx(styles.nameCount, draft.length >= MAX_NICKNAME_LENGTH && styles.full)}
          data-testid="nickname-count"
        >
          {draft.length}/{MAX_NICKNAME_LENGTH}
        </span>
      </span>
    )
  }

  return (
    <h2 className={styles.name}>
      <button
        ref={buttonRef}
        className={styles.nameButton}
        onClick={() => {
          setDraft(mon.nickname ?? '')
          setEditing(true)
        }}
        title="Rename"
        aria-label={`Rename ${name}`}
        data-testid="details-name"
      >
        {name}
        <PencilIcon className={styles.pencil} />
      </button>
    </h2>
  )
}

function Actions({
  mon,
  view,
  isPartner,
  onClose
}: {
  mon: OwnedMon
  view: GameView
  isPartner: boolean
  onClose: () => void
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = monName(mon)
  const value = releaseValue(mon.speciesId)
  const blocker = releaseBlocker(view, mon)
  const blockerId = useId()
  const lockedId = useId()
  const locked = !!view.session && !isPartner
  const lastOne = !view.mons.some(
    (m) => m.uid !== mon.uid && m.speciesId === mon.speciesId && isAlive(m)
  )

  const release = async (): Promise<void> => {
    setBusy(true)
    const r = await act(window.nuggetmon.release([mon.uid]))
    setBusy(false)
    if (!r.ok) {
      setConfirming(false)
      return
    }
    onClose()
    showToast(`${name} was released. +${r.value} nuggets`)
  }

  if (confirming) {
    return (
      <div className={cx(styles.actions, styles.confirm)} role="group" aria-label="Release">
        <p className={styles.confirmText} data-testid="release-confirm">
          Release {name} for {value} nuggets?
          {lastOne && ` No ${speciesName(mon.speciesId)} will be left on your team.`} This
          can&apos;t be undone.
        </p>
        <div className={styles.buttons}>
          <button className="btn" onClick={() => setConfirming(false)} autoFocus disabled={busy}>
            Keep
          </button>
          <button
            className="btn btn-danger"
            onClick={() => void release()}
            disabled={busy}
            data-testid="release-confirm-button"
          >
            Release
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.actions}>
      <div className={styles.buttons}>
        {!isPartner && (
          <button
            className="btn"
            onClick={() => void act(window.nuggetmon.setPartner(mon.uid))}
            disabled={locked}
            aria-describedby={locked ? lockedId : undefined}
            data-testid="details-make-partner"
          >
            Make partner
          </button>
        )}
        <button
          className={cx('btn', styles.release)}
          onClick={() => setConfirming(true)}
          disabled={!!blocker}
          title={blocker ?? undefined}
          aria-describedby={blocker ? blockerId : undefined}
          data-testid="details-release"
        >
          Release <Coins amount={`+${value}`} size="sm" />
        </button>
        <button className="btn btn-quiet" onClick={onClose} data-testid="details-close">
          Close
        </button>
      </div>
      {/* Written out, not a tooltip: a disabled button can't be focused, so keyboard users
          would never learn why it is greyed out. */}
      {locked && (
        <p id={lockedId} className={styles.blocker} data-testid="partner-locked">
          {PARTNER_LOCKED}
        </p>
      )}
      {blocker && (
        <p id={blockerId} className={styles.blocker}>
          {blocker}
        </p>
      )}
    </div>
  )
}
