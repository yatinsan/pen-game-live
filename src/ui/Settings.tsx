import { setSetting, useSettings } from '../game/settings'
import { sfx } from '../game/sound'
import { Modal } from './controls'

function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting">
      <span>
        {label}
        {hint && <small className="muted"> {hint}</small>}
      </span>
      <button type="button" className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
        {on ? 'ON' : 'OFF'}
      </button>
    </label>
  )
}

export const PEN_HOWTO = [
  'On your turn, press on your pen, drag back like a slingshot and let go.',
  'Grab near the end to spin it, near the middle to shoot it straight.',
  "Knock the other pens off the desk — but don't fall off yourself!",
  'Last pen on the desk wins the round. Win enough rounds to win the match.',
  'Heavy pens are hard to push; light pens fly far. Change pens between rounds.',
]

/** Sound, vibration, graphics and (inside a game) how to play it. */
export function SettingsDialog({ onClose, howTo }: { onClose: () => void; howTo?: string[] }) {
  const s = useSettings()
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="settings">
        <Toggle label="Sound effects" on={s.sound} onChange={(v) => setSetting('sound', v)} />
        <label className="setting">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.volume}
            disabled={!s.sound}
            onChange={(e) => setSetting('volume', Number(e.target.value))}
            onPointerUp={() => sfx.hit(0.8)}
          />
        </label>
        <Toggle label="Vibration" hint="(phones)" on={s.vibrate} onChange={(v) => setSetting('vibrate', v)} />
        <Toggle label="K.O. pop-ups" on={s.koPopups} onChange={(v) => setSetting('koPopups', v)} />
        <label className="setting">
          <span>
            Graphics <small className="muted">(low = faster)</small>
          </span>
          <span className="seg">
            {(['high', 'low'] as const).map((q) => (
              <button key={q} type="button" className={`small-btn ${s.quality === q ? '' : 'ghost'}`} onClick={() => setSetting('quality', q)}>
                {q}
              </button>
            ))}
          </span>
        </label>
        {howTo && (
          <details className="howto">
            <summary>How to play</summary>
            <ul>
              {howTo.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Modal>
  )
}
