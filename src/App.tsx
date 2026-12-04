import { GameScene } from './scene/GameScene'
import { Home } from './ui/Home'
import { Hud } from './ui/Hud'
import { PenSelect } from './ui/PenSelect'

export default function App() {
  return (
    <div className="app">
      <GameScene />
      <Hud />
      <Home />
      <PenSelect />
    </div>
  )
}
