import { useEffect, useState } from 'react'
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

  useEffect(startMusic, [])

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
      <Header page={page} onNavigate={setPage} view={view} />
      <main className={`${styles.main} scroll`}>
        {page === 'focus' && <FocusPage view={view} />}
        {page === 'gacha' && <GachaPage view={view} />}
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
