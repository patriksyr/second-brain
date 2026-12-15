import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, isDesktop } from './lib/api'
import { buildVault, type Task, type Vault } from './lib/parse'
import { ymd } from './lib/format'
import { addTask, cleanTitle, newNoteContent, notePath, replaceLinks, retitle, toggleTask } from './lib/ops'
import { layoutVault } from './lib/layout'
import { Galaxy } from './components/Galaxy'
import { Hud, Tooltip } from './components/Hud'
import { Editor, NewNoteDialog, PagesPanel, type NewNote } from './components/Panels'
import { Settings, useSettings } from './components/Settings'
import { Home } from './components/Home'

const LAST_VISIT = 'second-brain:last-visit'

export default function App() {
  const [vault, setVault] = useState<Vault | null>(null)
  const [user, setUser] = useState('')
  const [vaultPath, setVaultPath] = useState<string | null>(null)
  const [lastVisit] = useState(() => Number(localStorage.getItem(LAST_VISIT)) || Date.now())
  const [focus, setFocus] = useState<string | null>(null)
  const [groupPanelHidden, setGroupPanelHidden] = useState(false)
  useEffect(() => setGroupPanelHidden(false), [focus])
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [panel, setPanel] = useState<'home' | 'pages' | 'settings' | null>(null)
  const [showLabels, setShowLabels] = useState(true)
  const [showOrbits, setShowOrbits] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [flashes, setFlashes] = useState<Record<string, number>>({})
  const [toast, setToast] = useState<string | null>(null)
  const [creating, setCreating] = useState<Partial<NewNote> | null>(null)
  const [settings, setSettings] = useSettings()
  const pending = useRef<{ paths: Set<string>; timer?: number }>({ paths: new Set() })

  const load = useCallback(async () => {
    try {
      setVault(buildVault(await api.read()))
      setError(null)
    } catch (e) {
      setError(`Could not read the vault: ${(e as Error).message}`)
    }
  }, [])

  useEffect(() => {
    api.info().then(({ vault, user }) => {
      setVaultPath(vault)
      setUser(user.charAt(0).toUpperCase() + user.slice(1))
    })
    load()
    // Live reload: files written by Claude, Obsidian or anything else light up in the galaxy.
    const offChange = api.onChange((paths) => {
      const p = pending.current
      paths.forEach((x) => p.paths.add(x))
      clearTimeout(p.timer)
      p.timer = window.setTimeout(async () => {
        const changed = [...p.paths]
        p.paths.clear()
        await load()
        const now = performance.now() / 1000
        setFlashes((f) => ({ ...f, ...Object.fromEntries(changed.map((id) => [id, now])) }))
        const names = changed.map((id) => id.split('/').pop()!.replace(/\.md$/i, ''))
        setToast(names.length === 1 ? `${names[0]} updated` : `${names.length} notes updated`)
      }, 300)
    })
    const save = () => localStorage.setItem(LAST_VISIT, String(Date.now()))
    window.addEventListener('beforeunload', save)
    return () => { window.removeEventListener('beforeunload', save); offChange() }
  }, [load])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const layout = useMemo(() => (vault ? layoutVault(vault) : null), [vault])

  const changedSince = useMemo(() => {
    if (!vault) return { added: 0, edited: 0 }
    const added = vault.notes.filter((n) => n.ctime > lastVisit).length
    return { added, edited: vault.notes.filter((n) => n.mtime > lastVisit && n.ctime <= lastVisit).length }
  }, [vault, lastVisit])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (openId) return // the editor guards unsaved changes itself
      if (panel) setPanel(null)
      else if (focus) setFocus(null)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [openId, panel, focus])

  const onHover = useCallback((i: number | null, x: number, y: number) => setHover(i == null ? null : { i, x, y }), [])
  const onOpen = useCallback((id: string) => { setHover(null); setOpenId(id) }, [])
  const onFocus = useCallback((c: string) => setFocus(c), [])
  const onHome = useCallback(() => setPanel('home'), [])

  const onSave = async (id: string, content: string) => {
    await api.write(id, content)
    await load()
  }

  const dirOf = (id: string) => id.split('/').slice(0, -1).join('/')
  const nameOf = (id: string) => id.split('/').pop()!.replace(/\.md$/i, '')
  // Where new groups and the calendar file go: next to the biggest existing group folder (e.g. "claude/").
  const baseFolder = useMemo(() => {
    const g = vault?.groups.find((x) => x.folder)
    return g ? dirOf(g.folder) : ''
  }, [vault])

  const run = async (what: string, fn: () => Promise<void>) => {
    try {
      await fn()
      await load()
    } catch (e) {
      setError(`${what}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const createNote = (n: NewNote) =>
    run('Could not create note', async () => {
      const parent = n.parentId ? vault!.byId.get(n.parentId) : undefined
      const folder = parent ? dirOf(parent.id)
        : n.newGroup ? (baseFolder ? baseFolder + '/' : '') + cleanTitle(n.newGroup)
        : vault!.groups.find((g) => g.name === n.group)?.folder ?? ''
      const path = notePath(folder, n.title)
      if (vault!.byId.has(path)) throw new Error(`“${n.title}” already exists there`)
      await api.create(path, newNoteContent(n.title, n.kind, parent && nameOf(parent.id), ymd(new Date())))
      setCreating(null)
      setOpenId(path)
    })

  const renameNote = (id: string, title: string) =>
    run('Could not rename', async () => {
      const to = notePath(dirOf(id), title)
      const note = vault!.byId.get(id)!
      if (to === id || !cleanTitle(title)) return
      const [oldName, newName] = [nameOf(id), cleanTitle(title)]
      await api.rename(id, to)
      await api.write(to, retitle(note.content, oldName, newName))
      // Keep every [[link]] to this note working.
      for (const n of vault!.notes) if (n.id !== id && n.links.includes(id)) await api.write(n.id, replaceLinks(n.content, oldName, newName))
      setOpenId(to)
    })

  const moveNote = useCallback((id: string, group: string) =>
    run('Could not move', async () => {
      const g = vault!.groups.find((x) => x.name === group)
      if (!g) return
      const to = (g.folder ? g.folder + '/' : '') + id.split('/').pop()
      if (to === id) return
      await api.rename(id, to)
      setOpenId((o) => (o === id ? to : o))
      setToast(`${nameOf(id)} → ${group}`)
    }), [vault]) // eslint-disable-line react-hooks/exhaustive-deps

  const updateNote = (id: string, fn: (content: string) => string) =>
    run('Could not save', async () => api.write(id, fn(vault!.byId.get(id)!.content)))

  const addEvent = (text: string, date: string, noteId: string | null) =>
    run('Could not add event', async () => {
      if (noteId) return api.write(noteId, addTask(vault!.byId.get(noteId)!.content, text, date))
      const cal = (baseFolder ? baseFolder + '/' : '') + 'Kalendář.md'
      const existing = vault!.byId.get(cal)
      if (existing) return api.write(cal, addTask(existing.content, text, date))
      await api.create(cal, addTask('# Kalendář\n', text, date))
    })

  const toggleEvent = (t: Task) =>
    run('Could not update event', async () => {
      const next = toggleTask(vault!.byId.get(t.noteId)!.content, t.text, t.date)
      if (next != null) await api.write(t.noteId, next)
    })

  const onPickVault = async () => {
    const v = await api.pick()
    if (v && v !== vaultPath) {
      setVaultPath(v)
      setFocus(null)
      await load()
    }
  }

  const openNote = openId ? vault?.byId.get(openId) : undefined

  return (
    <div className="space fixed inset-0">
      {vault && layout && vault.notes.length > 0 && (
        <Galaxy
          vault={vault}
          layout={layout}
          focus={focus}
          hovered={hover?.i ?? null}
          showLabels={showLabels}
          showOrbits={showOrbits}
          resetKey={resetKey}
          flashes={flashes}
          fpsLimit={settings.fps}
          covered={panel === 'home' || !!creating}
          speed={settings.speed}
          sidePanel={!!focus && !panel && !groupPanelHidden}
          onMove={moveNote}
          onFocus={onFocus}
          onHover={onHover}
          onOpen={onOpen}
          onHome={onHome}
        />
      )}

      {vault && vault.notes.length === 0 && (
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[15px]">No Markdown files found{vaultPath ? ` in ${vaultPath}` : ''}.</div>
            {isDesktop && <button onClick={onPickVault} className="pill px-4 py-2 mt-4 text-[13px]">Choose a vault folder</button>}
          </div>
        </div>
      )}

      {vault && (
        <Hud
          vault={vault}
          user={user || 'there'}
          changedSince={changedSince}
          focus={focus}
          showLabels={showLabels}
          showOrbits={showOrbits}
          onBack={() => setFocus(null)}
          onHome={onHome}
          onPages={() => setPanel('pages')}
          onCreate={() => setCreating({ group: focus ?? undefined })}
          onSettings={() => setPanel('settings')}
          onReset={() => { setFocus(null); setResetKey((k) => k + 1) }}
          onToggleLabels={() => setShowLabels((s) => !s)}
          onToggleOrbits={() => setShowOrbits((s) => !s)}
          onOpen={onOpen}
        />
      )}

      {hover && vault && !openId && !panel && <Tooltip note={vault.notes[hover.i]} x={hover.x} y={hover.y} />}
      {panel === 'pages' && vault && <PagesPanel vault={vault} hidden={!!openNote} onOpen={onOpen} onClose={() => setPanel(null)} />}
      {/* Focusing a cluster opens its pages beside the galaxy; the back pill (unfocus) closes it. */}
      {focus && !panel && !groupPanelHidden && vault && (
        <PagesPanel key={focus} vault={vault} group={focus} hidden={!!openNote} onOpen={onOpen} onClose={() => setGroupPanelHidden(true)} />
      )}
      {panel === 'home' && vault && <Home vault={vault} onOpen={onOpen} onClose={() => setPanel(null)} onAddEvent={addEvent} onToggleEvent={toggleEvent} />}
      {panel === 'settings' && (
        <Settings value={settings} onChange={setSettings} vaultPath={vaultPath} onPickVault={isDesktop ? onPickVault : undefined} onClose={() => setPanel(null)} />
      )}
      {openNote && vault && (
        <Editor
          key={openNote.id}
          note={openNote}
          vault={vault}
          onSave={onSave}
          onOpen={onOpen}
          onRename={(t) => renameNote(openNote.id, t)}
          onMove={(g) => moveNote(openNote.id, g)}
          onUpdate={(fn) => updateNote(openNote.id, fn)}
          onNewIdea={() => setCreating({ kind: 'idea', parentId: openNote.id })}
          onClose={() => setOpenId(null)}
        />
      )}
      {creating && vault && <NewNoteDialog vault={vault} initial={creating} onCreate={createNote} onClose={() => setCreating(null)} />}

      {!isDesktop && (
        <div className="absolute bottom-7 right-7 text-[11px] text-mute">Demo vault · run the desktop app to open your own folder</div>
      )}
      {toast && (
        <div key={toast} className="glass anim-fade absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-[12.5px] flex items-center gap-2 pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full bg-amber shadow-[0_0_8px_#f5b65b]" /> {toast}
        </div>
      )}
      {error && (
        <button onClick={() => setError(null)} className="glass absolute bottom-24 left-1/2 -translate-x-1/2 rounded-xl px-4 py-2.5 text-[12.5px] text-red-300">
          {error}
        </button>
      )}
    </div>
  )
}
