import { ArrowLeft, Eye, EyeOff, Orbit, Plus, RotateCcw, Settings, Tag } from 'lucide-react'
import type { Note, Task, Vault } from '../lib/parse'
import { dueLabel, greeting, ymd } from '../lib/format'
import { useFps } from '../lib/fps'

interface Props {
  vault: Vault
  user: string
  changedSince: { added: number; edited: number }
  focus: string | null
  showLabels: boolean
  showOrbits: boolean
  onBack: () => void
  onHome: () => void
  onPages: () => void
  onCreate: () => void
  onReset: () => void
  onToggleLabels: () => void
  onToggleOrbits: () => void
  onSettings: () => void
  onOpen: (id: string) => void
}

export function Hud(p: Props) {
  const fps = useFps()
  const { added, edited } = p.changedSince
  const status =
    added + edited === 0
      ? 'No new pages or edits since you were last here.'
      : [added && `${added} new page${added > 1 ? 's' : ''}`, edited && `${edited} edit${edited > 1 ? 's' : ''}`].filter(Boolean).join(' and ') +
        ' since you were last here.'
  const today = ymd(new Date())
  const upcoming = p.vault.tasks.filter((t) => !t.done && t.date >= today).slice(0, 5)

  return (
    <>
      {/* Top-left */}
      <div className="absolute top-6 left-7 max-w-[320px] pointer-events-none select-none">
        {p.focus ? (
          <button onClick={p.onBack} className="pill pointer-events-auto flex items-center gap-2 px-3.5 py-1.5 text-sm mb-5 anim-fade">
            <ArrowLeft size={14} /> {p.focus}
          </button>
        ) : null}
        <h1 className="text-[22px] font-semibold tracking-tight">Second Brain</h1>
        <div className="text-[12px] text-mute mt-0.5 tabular-nums">
          {p.vault.notes.filter((n) => n.kind === 'note').length} notes · {p.vault.notes.filter((n) => n.kind === 'idea').length} ideas · {fps} fps
        </div>
        <div className="mt-6 text-[15px]">{greeting()}, {p.user}.</div>
        <div className="text-[12.5px] text-mute mt-1 leading-relaxed">{status}</div>
        {upcoming.length > 0 && (
          <div className="mt-6">
            <div className="text-[10.5px] tracking-[0.14em] text-mute font-medium mb-2.5">COMING UP</div>
            <ul className="space-y-2 pointer-events-auto">
              {upcoming.map((t, i) => (
                <TaskRow key={i} task={t} note={p.vault.byId.get(t.noteId)} onOpen={p.onOpen} />
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Top-center / top-right */}
      <button onClick={p.onHome} className="pill absolute top-6 left-1/2 -translate-x-1/2 px-4 py-1.5 text-[13px]">Home</button>
      <button onClick={p.onPages} className="pill absolute top-6 right-7 px-4 py-1.5 text-[13px]">Pages</button>

      {/* Bottom control bar */}
      <div className="glass absolute bottom-7 left-1/2 -translate-x-1/2 rounded-full flex items-center gap-1 px-2 py-1.5">
        <IconBtn label="New note or idea" onClick={p.onCreate}><Plus size={17} /></IconBtn>
        <IconBtn label="Reset view" onClick={p.onReset}><RotateCcw size={15} /></IconBtn>
        <span className="w-px h-4 bg-white/10 mx-1" />
        <IconBtn label={p.showLabels ? 'Hide labels' : 'Show labels'} onClick={p.onToggleLabels} active={p.showLabels}>
          {p.showLabels ? <Tag size={15} /> : <EyeOff size={15} />}
        </IconBtn>
        <IconBtn label={p.showOrbits ? 'Hide orbits' : 'Show orbits'} onClick={p.onToggleOrbits} active={p.showOrbits}>
          {p.showOrbits ? <Orbit size={15} /> : <Eye size={15} />}
        </IconBtn>
        <span className="w-px h-4 bg-white/10 mx-1" />
        <IconBtn label="Settings" onClick={p.onSettings}><Settings size={15} /></IconBtn>
      </div>
    </>
  )
}

function TaskRow({ task, note, onOpen }: { task: Task; note?: Note; onOpen: (id: string) => void }) {
  return (
    <li>
      <button onClick={() => onOpen(task.noteId)} className="text-left w-full group flex gap-3 items-baseline">
        <span className="text-[11px] text-amber/90 w-16 shrink-0 tabular-nums">{dueLabel(task.date)}</span>
        <span className="text-[12.5px] text-ink/90 group-hover:text-white truncate" title={note?.title}>{task.text}</span>
      </button>
    </li>
  )
}

function IconBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`w-9 h-9 grid place-items-center rounded-full transition-colors hover:bg-white/10 ${active === false ? 'text-mute' : 'text-ink'}`}
    >
      {children}
    </button>
  )
}

export function Tooltip({ note, x, y }: { note: Note; x: number; y: number }) {
  const left = Math.min(x + 18, window.innerWidth - 340)
  const top = Math.min(y + 18, window.innerHeight - 120)
  return (
    <div className="glass fixed z-30 rounded-xl px-4 py-3 w-[320px] pointer-events-none anim-fade" style={{ left, top }}>
      <div className="text-[13.5px] font-medium text-ink truncate">{note.title}</div>
      {note.summary && <div className="text-[12px] text-ink/70 mt-1 line-clamp-2">{note.summary}</div>}
      <div className="text-[11px] text-mute mt-2 truncate font-mono">{note.id}</div>
      <div className="text-[11px] text-mute mt-1">
        {note.kind === 'idea' ? '✦ Idea · ' : ''}{note.group} · {note.links.length} out · {note.backlinks.length} back
      </div>
    </div>
  )
}
