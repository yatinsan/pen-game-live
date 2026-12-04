import { GameSounds } from './game/GameSounds'
import { GameScene } from './scene/GameScene'
import { Home } from './ui/Home'
import { Hud } from './ui/Hud'
import { LocalSetup } from './ui/LocalSetup'
import { MyPen } from './ui/MyPen'
import { PenSelect, WaitingRoom } from './ui/PenSelect'

/** Pen Fight: loaded only when it's picked in the launcher. */
export default function PenFightApp() {
  return (
    <>
      <GameScene />
      <Hud />
      <Home />
      <PenSelect />
      <WaitingRoom />
      <LocalSetup />
      <MyPen />
      <GameSounds />
    </>
  )
}
