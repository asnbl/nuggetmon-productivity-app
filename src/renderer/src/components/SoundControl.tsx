import { useEffect, useId } from 'react'
import { cx } from '../lib/game'
import { setSound, toggleMute, useSound } from '../lib/sound'
import { PixelSprite } from './PixelSprite'
import styles from './SoundControl.module.css'

/** A speaker, 12×9 pixels: with sound waves while there's sound, with a cross while there's none. */
const SPEAKER_ON = [
  '.....#......',
  '....##....#.',
  '######.#...#',
  '######..#..#',
  '######..#..#',
  '######..#..#',
  '######.#...#',
  '....##....#.',
  '.....#......'
] as const

const SPEAKER_OFF = [
  '.....#......',
  '....##......',
  '######.#...#',
  '######..#.#.',
  '######...#..',
  '######..#.#.',
  '######.#...#',
  '....##......',
  '.....#......'
] as const

const ICON_CLASSES = { '#': styles.iconInk }

/**
 * The header's sound button: opens a small panel with mute and the volume on one row. Ctrl+M
 * mutes from anywhere, text boxes included: a combo can't go off by accident the way a lone
 * letter can.
 */
export function SoundControl(): React.JSX.Element {
  const { volume, muted } = useSound()
  const panelId = useId()
  const silent = muted || volume === 0
  const speaker = (
    <PixelSprite
      rows={silent ? SPEAKER_OFF : SPEAKER_ON}
      classes={ICON_CLASSES}
      className={styles.icon}
    />
  )
  const muteLabel = muted ? 'Unmute' : 'Mute'

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'm' || !(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return
      e.preventDefault()
      toggleMute()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <button
        className={styles.button}
        popoverTarget={panelId}
        aria-label={silent ? 'Sound (off)' : 'Sound'}
        title="Sound: Ctrl+M mutes"
        aria-keyshortcuts="Control+M"
        data-testid="sound-button"
      >
        {speaker}
      </button>
      <div id={panelId} popover="auto" className={styles.panel} data-testid="sound-panel">
        <button
          className={cx(styles.mute, muted && styles.muteOn)}
          onClick={toggleMute}
          aria-label={muteLabel}
          title={`${muteLabel} (Ctrl+M)`}
          aria-keyshortcuts="Control+M"
          data-testid="mute"
        >
          {speaker}
        </button>
        <input
          type="range"
          className={cx(styles.slider, muted && styles.sliderMuted)}
          min={0}
          max={100}
          value={volume}
          onChange={(e) => setSound({ volume: Number(e.target.value), muted: false })}
          aria-label="Volume"
          aria-valuetext={`${volume}%`}
          data-testid="volume"
        />
        <span className={cx(styles.value, muted && styles.valueMuted)} aria-hidden="true">
          {muted ? 'Muted' : `${volume}%`}
        </span>
      </div>
    </>
  )
}
