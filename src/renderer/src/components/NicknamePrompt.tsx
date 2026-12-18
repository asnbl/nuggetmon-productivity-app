import { useId } from 'react'
import { MAX_NICKNAME_LENGTH } from '@shared/util'
import { cx, speciesName } from '../lib/game'
import type { NicknameDraft } from '../lib/useNickname'
import styles from './NicknamePrompt.module.css'

/**
 * "Give Kirby a nickname?" right after a catch, the way the old handheld games ask. Optional:
 * there's no Skip, because closing the reveal keeps the species name (or saves what was typed).
 * Keys typed here stay here, so Space and Enter never reach the capsule machine or the reveal's
 * buttons.
 */
export function NicknamePrompt({ nickname }: { nickname: NicknameDraft }): React.JSX.Element {
  const { mon, draft, setDraft, saved, busy, save } = nickname
  const inputId = useId()
  const species = speciesName(mon.speciesId)

  if (saved !== null) {
    return (
      <p className={styles.saved} role="status" data-testid="nickname-saved">
        Say hi to <strong>{saved}</strong>!
      </p>
    )
  }

  return (
    <form
      className={styles.prompt}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      data-testid="nickname-prompt"
    >
      <label htmlFor={inputId} className={styles.label}>
        Give {species} a nickname?
      </label>
      <div className={styles.row}>
        <input
          id={inputId}
          className={cx('input', styles.input)}
          value={draft}
          maxLength={MAX_NICKNAME_LENGTH}
          placeholder={species}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Escape clears a half-typed name first; on an empty box it closes the reveal.
            if (e.key === 'Escape' && draft) {
              e.stopPropagation()
              setDraft('')
            }
          }}
          data-testid="nickname-input"
        />
        <button className="btn btn-small" type="submit" disabled={busy || !draft.trim()}>
          Save
        </button>
      </div>
    </form>
  )
}
