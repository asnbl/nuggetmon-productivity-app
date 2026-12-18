import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Header, type Page } from './components/Header'
import { ResultModal, type ResultDestination } from './components/ResultModal'
import { Toasts } from './components/Toasts'
import { startMusic } from './lib/sound'
import { useGameState } from './lib/useGameState'
import { CollectionPage, type CollectionTab } from './pages/CollectionPage'
import { FocusPage } from './pages/FocusPage'
import { GachaPage } from './pages/GachaPage'
import styles from './App.module.css'

export default function App(): React.JSX.Element {
  const view = useGameState()
  const [page, setPage] = useState<Page>('focus')
  const [collectionTab, setCollectionTab] = useState<CollectionTab>('team')
  // While a capsule comes out, the player watches (or skips) before going anywhere else.
  const [pulling, setPulling] = useState(false)

  useEffect(startMusic, [])

  /** Every page shares one scroller, so each page (and collection tab) starts back at the top
      rather than wherever the last one was left. Before paint, so the old offset never flashes. */
  const mainRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0
  }, [page, collectionTab])

  const openFromResult = (destination: ResultDestination): void => {
    if (destination === 'memorial') {
      setCollectionTab('memorial')
      setPage('collection')
    } else {
      setPage('gacha')
    }
  }

  if (!view) {
    return <div className={styles.loading}>Waking up your Nuggetmon…</div>
  }

  return (
    <div className={styles.app}>
      <Header page={page} onNavigate={setPage} view={view} locked={pulling} />
      <main ref={mainRef} className={`${styles.main} scroll`}>
        {page === 'focus' && <FocusPage view={view} />}
        {page === 'gacha' && <GachaPage view={view} onCutscene={setPulling} />}
        {page === 'collection' && (
          <CollectionPage view={view} tab={collectionTab} onTab={setCollectionTab} />
        )}
      </main>
      {view.lastResult && (
        <ResultModal result={view.lastResult} view={view} onOpen={openFromResult} />
      )}
      <Toasts />
    </div>
  )
}
