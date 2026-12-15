import { useMemo, useState } from 'react'
import { FileText, Link2, Search, Sparkles, X, CalendarClock } from 'lucide-react'
import type { Note, Task, Vault } from '../lib/parse'
import { Calendar } from './Calendar'
import { relTime, startOfDay } from '../lib/format'

const DAY = 86_400_000
const ACCENTS = ['#8B5CF6', '#10B981', '#22D3EE', '#F5B65B', '#F472B6', '#94A3B8']

interface Props {
  vault: Vault
  onOpen: (id: string) => void
  onClose: () => void
  onAddEvent: (text: string, date: string, noteId: string | null) => void
  onToggleEvent: (t: Task) => void
}

export function Home({ vault, onOpen, onClose, onAddEvent, onToggleEvent }: Props) {
  const [q, setQ] = useState('')
  const now = Date.now()
  const today = startOfDay(now)

  const stats = useMemo(() => {
    const createdToday = vault.notes.filter((n) => n.ctime >= today && n.kind === 'idea')
    const editedToday = vault.notes.filter((n) => n.mtime >= today)
    const days = Array.from({ length: 14 }, (_, i) => {
      const start = today - (13 - i) * DAY
      return { start, count: vault.notes.filter((n) => n.mtime >= start && n.mtime < start + DAY).length }
    })
    return {
      createdToday: createdToday.length,
      linksToday: editedToday.reduce((s, n) => s + n.rawLinkCount, 0),
      week: vault.notes.filter((n) => n.mtime >= now - 7 * DAY).length,
      days,
      connected: [...vault.notes].sort((a, b) => b.links.length + b.backlinks.length - (a.links.length + a.backlinks.length)).slice(0, 6),
      recent: [...vault.notes].sort((a, b) => b.mtime - a.mtime).slice(0, 7),
      newest: [...vault.notes].sort((a, b) => b.ctime - a.ctime).slice(0, 6),
    }
  }, [vault, today, now])

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s.length < 2) return null
    return vault.notes
      .map((n) => {
        const inTitle = n.title.toLowerCase().includes(s)
        const at = n.body.toLowerCase().indexOf(s)
        return inTitle || at >= 0 ? { n, at, score: (inTitle ? 2 : 0) + (at >= 0 ? 1 : 0) } : null
      })
      .filter((x): x is { n: Note; at: number; score: number } => !!x)
      .sort((a, b) => b.score - a.score || b.n.mtime - a.n.mtime)
      .slice(0, 30)
  }, [vault, q])

  return (
    <div className="fixed inset-0 z-40 bg-black/55 backdrop-blur-md anim-fade overflow-y-auto" onMouseDown={onClose}>
      <div className="max-w-[1180px] mx-auto px-8 py-10" onMouseDown={(e) => e.stopPropagation()}>
        <header className="flex items-end justify-between mb-6">
          <div>
            <h1 className="text-[30px] font-semibold tracking-tight">Home</h1>
            <div className="text-[13px] text-mute mt-0.5">{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
          </div>
          <button onClick={onClose} className="pill w-9 h-9 grid place-items-center" aria-label="Close"><X size={15} /></button>
        </header>

        <label className="glass flex items-center gap-3 rounded-full px-5 py-3.5 mb-8">
          <Search size={17} className="text-mute" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search every page and conversation..." className="bg-transparent outline-none flex-1 text-[15px] placeholder:text-mute" />
          {q && <button onClick={() => setQ('')} className="text-mute hover:text-ink" aria-label="Clear"><X size={15} /></button>}
        </label>

        {results ? (
          <SearchResults results={results} q={q.trim()} onOpen={onOpen} />
        ) : (
          <>
            <div className="grid grid-cols-4 gap-4 mb-4">
              <Kpi icon={<FileText size={15} />} label="Notes" value={vault.notes.filter((n) => n.kind === 'note').length} sub={`${vault.groups.length} groups`} />
              <Kpi icon={<Sparkles size={15} />} label="Ideas" value={vault.notes.filter((n) => n.kind === 'idea').length} badge={stats.createdToday} />
              <Kpi icon={<Link2 size={15} />} label="Links" value={vault.linkCount} badge={stats.linksToday} />
              <Kpi icon={<CalendarClock size={15} />} label="Updated this week" value={stats.week} sub="last 7 days" />
            </div>

            <Calendar vault={vault} onOpen={onOpen} onAdd={onAddEvent} onToggle={onToggleEvent} />

            <div className="grid grid-cols-3 gap-4 mb-4">
              <Card title="Pages updated" sub="last 14 days">
                <BarChart days={stats.days} />
              </Card>
              <Card title="Ideas by group">
                <GroupBars vault={vault} />
              </Card>
              <Card title="Most connected pages">
                <ol className="space-y-1">
                  {stats.connected.map((n, i) => (
                    <li key={n.id}>
                      <button onClick={() => onOpen(n.id)} className="w-full flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-white/5 text-left">
                        <span className="text-[11px] text-mute w-4 tabular-nums">{i + 1}</span>
                        <span className="text-[13px] truncate flex-1">{n.title}</span>
                        <span className="text-[12px] text-cyan tabular-nums">{n.links.length + n.backlinks.length}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </Card>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Card title="RECENT ACTIVITY" caps>
                <ul>
                  {stats.recent.map((n) => (
                    <FeedRow key={n.id} n={n} onOpen={onOpen} right={relTime(n.mtime)} line={n.id} />
                  ))}
                </ul>
              </Card>
              <Card title="NEWEST SUMMARIES" caps>
                <ul>
                  {stats.newest.map((n) => (
                    <FeedRow key={n.id} n={n} onOpen={onOpen} right={relTime(n.ctime)} line={n.summary || 'No summary yet.'} />
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Kpi({ icon, label, value, sub, badge }: { icon: React.ReactNode; label: string; value: number; sub?: string; badge?: number }) {
  return (
    <div className="glass rounded-2xl px-5 py-4">
      <div className="flex items-center gap-2 text-mute text-[12px]">{icon}{label}</div>
      <div className="flex items-baseline gap-2.5 mt-2">
        <span className="text-[30px] font-semibold tracking-tight tabular-nums">{value.toLocaleString()}</span>
        {badge != null && (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald/15 text-emerald tabular-nums">+{badge} today</span>
        )}
      </div>
      {sub && <div className="text-[12px] text-mute mt-0.5">{sub}</div>}
    </div>
  )
}

function Card({ title, sub, caps, children }: { title: string; sub?: string; caps?: boolean; children: React.ReactNode }) {
  return (
    <section className="glass rounded-2xl p-5">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className={caps ? 'text-[10.5px] tracking-[0.14em] text-mute font-medium' : 'text-[13.5px] font-medium'}>{title}</h2>
        {sub && <span className="text-[11px] text-mute">{sub}</span>}
      </div>
      {children}
    </section>
  )
}

function BarChart({ days }: { days: { start: number; count: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.count))
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? days.length - 1
  return (
    <div>
      <div className="text-[12px] text-mute mb-2 h-4">
        <span className="text-ink tabular-nums">{days[shown].count}</span> {days[shown].count === 1 ? 'page' : 'pages'} ·{' '}
        {new Date(days[shown].start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
      </div>
      <div className="flex items-end gap-[5px] h-[132px]" onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => {
          const active = i === shown
          return (
            <div key={d.start} className="flex-1 h-full flex items-end" onMouseEnter={() => setHover(i)}>
              <div
                className="w-full rounded-[3px] transition-all duration-200"
                style={{
                  height: `${Math.max(3, (d.count / max) * 100)}%`,
                  background: active ? '#8B5CF6' : 'rgba(139, 92, 246, 0.32)',
                  boxShadow: active ? '0 0 14px rgba(139, 92, 246, 0.55)' : 'none',
                }}
              />
            </div>
          )
        })}
      </div>
      <div className="flex justify-between text-[10.5px] text-mute mt-2">
        <span>{new Date(days[0].start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        <span>Today</span>
      </div>
    </div>
  )
}

function GroupBars({ vault }: { vault: Vault }) {
  const max = Math.max(1, ...vault.groups.map((g) => g.notes.length))
  return (
    <ul className="space-y-3">
      {vault.groups.slice(0, 6).map((g, i) => (
        <li key={g.name}>
          <div className="flex justify-between text-[12.5px] mb-1.5">
            <span className="truncate">{g.name}</span>
            <span className="text-mute tabular-nums">{g.notes.length}</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(g.notes.length / max) * 100}%`, background: ACCENTS[i % ACCENTS.length] }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function FeedRow({ n, line, right, onOpen }: { n: Note; line: string; right: string; onOpen: (id: string) => void }) {
  return (
    <li>
      <button onClick={() => onOpen(n.id)} className="w-full text-left flex gap-3 px-2 py-2 rounded-lg hover:bg-white/5">
        <span className="w-1.5 h-1.5 rounded-full bg-white/50 mt-2 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] truncate">{n.title}</div>
          <div className="text-[11.5px] text-mute truncate">{line}</div>
        </div>
        <span className="text-[11px] text-mute shrink-0 tabular-nums">{right}</span>
      </button>
    </li>
  )
}

function SearchResults({ results, q, onOpen }: { results: { n: Note; at: number }[]; q: string; onOpen: (id: string) => void }) {
  if (!results.length) return <div className="text-mute text-[14px] text-center py-16">No pages match “{q}”.</div>
  return (
    <div className="glass rounded-2xl p-2">
      <div className="text-[11px] text-mute px-3 pt-2 pb-1">{results.length} results</div>
      <ul>
        {results.map(({ n, at }) => {
          const text = at >= 0 ? n.body.slice(Math.max(0, at - 60), at + q.length + 90).replace(/\s+/g, ' ') : n.summary
          return (
            <li key={n.id}>
              <button onClick={() => onOpen(n.id)} className="w-full text-left px-3 py-3 rounded-xl hover:bg-white/5">
                <div className="flex items-baseline gap-3">
                  <span className="text-[14px] font-medium truncate flex-1"><Highlight text={n.title} q={q} /></span>
                  <span className="text-[11px] text-mute shrink-0">{relTime(n.mtime)}</span>
                </div>
                <div className="text-[12.5px] text-ink/70 mt-1 line-clamp-2">{at > 60 && '…'}<Highlight text={text} q={q} /></div>
                <div className="text-[11px] text-mute font-mono mt-1 truncate">{n.id}</div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Highlight({ text, q }: { text: string; q: string }) {
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
  return <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>
}
