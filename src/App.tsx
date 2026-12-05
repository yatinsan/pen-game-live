import { lazy, Suspense, useEffect } from 'react'
import { useArcade } from './arcade'
import { sfx } from './game/sound'
import { Launcher } from './ui/Launcher'

// Each game is a separate download, fetched the first time it's opened.
const PenFight = lazy(() => import('./PenFightApp'))
const RcSumo = lazy(() => import('./rc/RcSumoApp'))
const DeskDash = lazy(() => import('./dash/DashApp'))

function Loading() {
  return (
    <div className="overlay">
      <div className="card loading-card">
        <h2>Getting the desk ready…</h2>
      </div>
    </div>
  )
}

export default function App() {
  const game = useArcade((s) => s.game)

  // Every button in every game gets a little click.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest?.('button')
      if (b && !b.disabled) sfx.click()
    }
    window.addEventListener('click', onClick, true)
    return () => window.removeEventListener('click', onClick, true)
  }, [])

  return (
    <div className="app">
      <Suspense fallback={<Loading />}>
        {game === 'pen' && <PenFight />}
        {game === 'rc' && <RcSumo />}
        {game === 'dash' && <DeskDash />}
      </Suspense>
      {!game && <Launcher />}
    </div>
  )
}
