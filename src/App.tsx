import { CpuPlayer } from './game/CpuPlayer'
import { GameScene } from './scene/GameScene'
import { Hud, Menu } from './ui/Hud'
import { OnlineLobby, useInviteLink } from './ui/OnlineLobby'

export default function App() {
  useInviteLink()
  return (
    <div className="app">
      <GameScene />
      <CpuPlayer />
      <Hud />
      <Menu />
      <OnlineLobby />
    </div>
  )
}
