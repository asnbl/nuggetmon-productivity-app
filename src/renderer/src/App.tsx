import { useState } from 'react'
import { Header, type Page } from './components/Header'
import { ResultModal } from './components/ResultModal'
import { Toasts } from './components/Toasts'
import { useGameState } from './lib/useGameState'
import { CollectionPage } from './pages/CollectionPage'
import { FocusPage } from './pages/FocusPage'
import { GachaPage } from './pages/GachaPage'
import styles from './App.module.css'

export default function App(): React.JSX.Element {
  const view = useGameState()
  const [page, setPage] = useState<Page>('focus')

  if (!view) {
    return <div className={styles.loading}>Waking up your Nuggetmon…</div>
  }

  return (
    <div className={styles.app}>
      <Header page={page} onNavigate={setPage} view={view} />
      <main className={`${styles.main} scroll`}>
        {page === 'focus' && <FocusPage view={view} onNavigate={setPage} />}
        {page === 'gacha' && <GachaPage view={view} />}
        {page === 'collection' && <CollectionPage view={view} />}
      </main>
      {view.lastResult && <ResultModal result={view.lastResult} view={view} />}
      <Toasts />
    </div>
  )
}
