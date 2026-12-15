import { useState } from 'react'
import { FolderOpen, X } from 'lucide-react'

export interface SettingsValue {
  fps: number // frame-rate cap
  speed: number // galaxy motion multiplier: 0 = still, 1 = default
}

const KEY = 'second-brain:settings'
const DEFAULTS: SettingsValue = { fps: 60, speed: 1 }
export const FPS_OPTIONS = [30, 60, 120, 144, 165]

// Logarithmic slider: 0 = stopped, 50 = 1×, 100 = 100×; 1 ≈ 0.01× (barely moving).
const posToSpeed = (p: number) => (p <= 0 ? 0 : Math.pow(10, (p - 50) / 25))
const speedToPos = (s: number) => (s <= 0 ? 0 : Math.min(100, Math.max(1, Math.round(50 + 25 * Math.log10(s)))))

export function useSettings() {
  const [value, setValue] = useState<SettingsValue>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      const v = { ...DEFAULTS, ...saved }
      if (saved.speed == null && saved.spin === false) v.speed = 0 // older saves had an on/off switch
      return { fps: Math.min(v.fps, 165), speed: v.speed }
    } catch { return DEFAULTS }
  })
  const set = (v: SettingsValue) => {
    setValue(v)
    localStorage.setItem(KEY, JSON.stringify(v))
  }
  return [value, set] as const
}

interface Props {
  value: SettingsValue
  onChange: (v: SettingsValue) => void
  vaultPath: string | null
  onPickVault?: () => void
  onClose: () => void
}

export function Settings({ value, onChange, vaultPath, onPickVault, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-40" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="glass anim-fade absolute bottom-24 left-1/2 -translate-x-1/2 w-[380px] max-w-[calc(100vw-24px)] rounded-2xl p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Settings</h2>
          <button onClick={onClose} className="pill w-8 h-8 grid place-items-center" aria-label="Close"><X size={14} /></button>
        </div>

        <section>
          <div className="flex justify-between text-[13px] mb-2">
            <span>Frame rate limit</span>
            <span className="text-mute tabular-nums">{value.fps} fps</span>
          </div>
          <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Frame rate limit">
            {FPS_OPTIONS.map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={value.fps === f}
                onClick={() => onChange({ ...value, fps: f })}
                className={`py-1.5 rounded-lg text-[12px] tabular-nums transition-colors ${value.fps === f ? 'bg-violet text-white' : 'bg-white/5 text-mute hover:text-ink'}`}
              >
                {f}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-mute mt-2">Above your monitor's refresh rate does nothing. Lower saves GPU and battery; unfocused, the app drops to 30 fps.</p>
        </section>

        <section>
          <div className="flex justify-between text-[13px] mb-2">
            <label htmlFor="speed">Galaxy speed</label>
            <span className="text-mute tabular-nums">{value.speed === 0 ? 'Stopped' : `${value.speed < 1 ? value.speed.toFixed(2) : value.speed.toFixed(value.speed < 10 ? 1 : 0)}×`}</span>
          </div>
          <input
            id="speed"
            type="range"
            min={0}
            max={100}
            value={speedToPos(value.speed)}
            onChange={(e) => onChange({ ...value, speed: posToSpeed(Number(e.target.value)) })}
            className="w-full accent-violet-500"
          />
          <div className="flex justify-between text-[10.5px] text-mute mt-1">
            <span>Still</span>
            <button onClick={() => onChange({ ...value, speed: 1 })} className="hover:text-ink">Default</button>
            <span>Very fast</span>
          </div>
        </section>

        <section className="text-[13px]">
          <div className="mb-1.5">Vault folder</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate text-[11.5px] text-mute bg-white/5 rounded-lg px-2.5 py-1.5">{vaultPath ?? 'Demo vault'}</code>
            {onPickVault && (
              <button onClick={onPickVault} className="pill px-3 py-1.5 text-[12px] flex items-center gap-1.5"><FolderOpen size={13} /> Change</button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
