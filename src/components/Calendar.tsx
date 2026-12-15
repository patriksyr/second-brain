import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import type { Note, Task, Vault } from '../lib/parse'
import { dueLabel, ymd } from '../lib/format'
import { NotePicker } from './Panels'

interface Props {
  vault: Vault
  onOpen: (id: string) => void
  onAdd: (text: string, date: string, noteId: string | null) => void
  onToggle: (t: Task) => void
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const isCalendarFile = (id: string) => /(^|\/)Kalendář\.md$/i.test(id)

export function Calendar({ vault, onOpen, onAdd, onToggle }: Props) {
  const today = ymd(new Date())
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d })
  const [selected, setSelected] = useState(today)
  const [text, setText] = useState('')
  const [note, setNote] = useState<Note | null>(null)

  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>()
    for (const t of vault.tasks) (m.get(t.date) ?? m.set(t.date, []).get(t.date)!).push(t)
    return m
  }, [vault])

  // Monday-first grid covering the whole month.
  const cells = useMemo(() => {
    const first = new Date(month)
    const start = new Date(first)
    start.setDate(1 - ((first.getDay() + 6) % 7))
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d })
  }, [month])

  const upcoming = vault.tasks.filter((t) => !t.done && t.date >= today).slice(0, 8)
  const dayTasks = byDate.get(selected) ?? []
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1))
  const pick = (date: string) => {
    setSelected(date)
    const d = new Date(date + 'T00:00:00')
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  }
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    onAdd(text, selected, note?.id ?? null)
    setText('')
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
      <section className="glass rounded-2xl p-5 lg:col-span-2 grid grid-cols-1 xl:grid-cols-2 gap-6 min-w-0">
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13.5px] font-medium capitalize">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
            <div className="flex gap-1">
              <button onClick={() => shift(-1)} className="pill w-7 h-7 grid place-items-center" aria-label="Previous month"><ChevronLeft size={14} /></button>
              <button onClick={() => pick(today)} className="pill px-2.5 h-7 text-[11px]">Today</button>
              <button onClick={() => shift(1)} className="pill w-7 h-7 grid place-items-center" aria-label="Next month"><ChevronRight size={14} /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => <div key={w} className="text-[10.5px] text-mute pb-1">{w}</div>)}
            {cells.map((d) => {
              const key = ymd(d)
              const tasks = byDate.get(key) ?? []
              const inMonth = d.getMonth() === month.getMonth()
              const sel = key === selected
              return (
                <button
                  key={key}
                  onClick={() => setSelected(key)}
                  className={`h-9 rounded-lg text-[12px] tabular-nums flex flex-col items-center justify-center gap-0.5 transition-colors
                    ${sel ? 'bg-violet text-white' : key === today ? 'ring-1 ring-violet/70 text-ink' : inMonth ? 'text-ink hover:bg-white/5' : 'text-mute/50 hover:bg-white/5'}`}
                >
                  {d.getDate()}
                  <span className="flex gap-0.5 h-1">
                    {tasks.slice(0, 3).map((t, i) => (
                      <span key={i} className={`w-1 h-1 rounded-full ${sel ? 'bg-white' : t.done ? 'bg-white/30' : 'bg-amber'}`} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-col min-h-0 min-w-0">
          <h3 className="text-[13.5px] font-medium mb-3">
            {new Date(selected + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </h3>
          <ul className="space-y-1 flex-1 overflow-y-auto max-h-48">
            {dayTasks.map((t, i) => {
              const n = vault.byId.get(t.noteId)
              return (
                <li key={i} className="flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/5">
                  <input type="checkbox" checked={t.done} onChange={() => onToggle(t)} className="mt-0.5 accent-violet-500" aria-label={`Done: ${t.text}`} />
                  <div className="min-w-0 flex-1">
                    <div className={`text-[13px] ${t.done ? 'line-through text-mute' : ''}`}>{t.text}</div>
                    {n && !isCalendarFile(n.id) && (
                      <button onClick={() => onOpen(n.id)} className="text-[11px] text-violet-300 hover:underline truncate max-w-full">↳ {n.title}</button>
                    )}
                  </div>
                </li>
              )
            })}
            {!dayTasks.length && <li className="text-[12px] text-mute px-2">Nothing planned.</li>}
          </ul>
          <form onSubmit={add} className="mt-3 space-y-2 text-[12px]">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add event…" className="w-full bg-white/5 border border-white/10 rounded-full px-3.5 py-2 text-[13px] outline-none focus:border-white/25" />
            <div className="flex items-center gap-2 flex-wrap">
              <NotePicker label="Note" vault={vault} value={note?.title ?? ''} onPick={setNote} />
              <button type="submit" disabled={!text.trim()} className="ml-auto h-8 px-3 rounded-full bg-violet text-white disabled:bg-white/5 disabled:text-mute flex items-center gap-1"><Plus size={13} /> Add</button>
            </div>
          </form>
        </div>
      </section>

      <section className="glass rounded-2xl p-5">
        <h2 className="text-[10.5px] tracking-[0.14em] text-mute font-medium mb-4">COMING UP</h2>
        <ul className="space-y-1">
          {upcoming.map((t, i) => (
            <li key={i}>
              <button onClick={() => pick(t.date)} className="w-full text-left flex gap-3 items-baseline px-2 py-1.5 rounded-lg hover:bg-white/5">
                <span className="text-[11px] text-amber w-16 shrink-0 tabular-nums">{dueLabel(t.date)}</span>
                <span className="min-w-0">
                  <span className="text-[13px] block truncate">{t.text}</span>
                  {!isCalendarFile(t.noteId) && <span className="text-[11px] text-mute block truncate">{vault.byId.get(t.noteId)?.title}</span>}
                </span>
              </button>
            </li>
          ))}
          {!upcoming.length && <li className="text-[12px] text-mute px-2">Nothing coming up. Add an event in the calendar.</li>}
        </ul>
      </section>
    </div>
  )
}
