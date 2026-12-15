import { useEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import { Eye, Pencil, Search, X } from 'lucide-react'
import type { Note, Vault } from '../lib/parse'
import { escapeHtml, relTime } from '../lib/format'
import { setField } from '../lib/ops'

// Raw HTML inside notes is shown as text, never executed.
marked.use({ gfm: true, renderer: { html: ({ text }) => escapeHtml(text) } })

// modal=false: no click-catching backdrop, so the galaxy beside the panel stays usable.
function SlideOver({ onClose, children, width = 'w-[560px]', modal = true, hidden = false }: { onClose: () => void; children: React.ReactNode; width?: string; modal?: boolean; hidden?: boolean }) {
  return (
    <div className={`fixed inset-0 z-40 ${modal && !hidden ? '' : 'pointer-events-none'}`} onMouseDown={modal && !hidden ? onClose : undefined}>
      <div
        className={`glass anim-slide absolute top-3 right-3 bottom-3 ${width} max-w-[calc(100vw-24px)] rounded-2xl flex flex-col overflow-hidden transition-[translate,opacity] duration-300 ease-out ${hidden ? 'translate-x-[110%] opacity-0' : 'pointer-events-auto'}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}

export function PagesPanel({ vault, group, hidden, onOpen, onClose }: { vault: Vault; group?: string; hidden?: boolean; onOpen: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const pool = group ? vault.notes.filter((n) => n.group === group) : vault.notes
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return pool
      .filter((n) => !s || n.title.toLowerCase().includes(s) || n.id.toLowerCase().includes(s) || n.tags.some((t) => t.toLowerCase().includes(s)))
      .sort((a, b) => b.mtime - a.mtime)
  }, [pool, q])
  return (
    <SlideOver onClose={onClose} width="w-[440px]" modal={!group} hidden={hidden}>
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <div>
          <div className="text-[16px] font-semibold">{group ?? 'Pages'}</div>
          <div className="text-[12px] text-mute">{list.length} of {pool.length}{group ? ' in this group' : ''}</div>
        </div>
        <button onClick={onClose} className="pill w-8 h-8 grid place-items-center" aria-label="Close"><X size={14} /></button>
      </div>
      <div className="px-5 pb-3">
        <label className="flex items-center gap-2 rounded-full bg-white/5 border border-white/10 px-3.5 py-2">
          <Search size={14} className="text-mute" />
          <input autoFocus={!group} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter pages, paths, tags…" className="bg-transparent outline-none text-[13px] flex-1 placeholder:text-mute" />
        </label>
      </div>
      <ul className="flex-1 overflow-y-auto px-2 pb-3">
        {list.map((n) => (
          <li key={n.id}>
            <button onClick={() => onOpen(n.id)} className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/5 flex gap-3 items-baseline">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] truncate">{n.kind === 'idea' && <span className="text-violet-300">✦ </span>}{n.title}</div>
                <div className="text-[11px] text-mute truncate font-mono">{n.id}</div>
              </div>
              <span className="text-[11px] text-mute shrink-0">{relTime(n.mtime)}</span>
            </button>
          </li>
        ))}
      </ul>
    </SlideOver>
  )
}

interface EditorProps {
  note: Note
  vault: Vault
  onSave: (id: string, content: string) => Promise<void>
  onOpen: (id: string) => void
  onRename: (title: string) => void
  onMove: (group: string) => void
  onUpdate: (fn: (content: string) => string) => void
  onNewIdea: () => void
  onClose: () => void
}

export function Editor({ note, vault, onSave, onOpen, onRename, onMove, onUpdate, onNewIdea, onClose }: EditorProps) {
  const [text, setText] = useState(note.content)
  const [mode, setMode] = useState<'preview' | 'edit'>(note.content.trim() ? 'preview' : 'edit')
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const dirty = text !== note.content
  const [title, setTitle] = useState(note.title)
  // Property changes go into the unsaved text while editing, straight to disk otherwise.
  const update = (fn: (c: string) => string) => (dirty ? setText(fn(text)) : onUpdate(fn))
  const ideas = vault.notes.filter((n) => n.parent === note.id)
  const parentNote = note.parent ? vault.byId.get(note.parent) : undefined
  const commitTitle = () => {
    if (title.trim() && title.trim() !== note.title) onRename(title)
    else setTitle(note.title)
  }
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => { setText(note.content) }, [note.id, note.content])

  const save = async () => {
    setSaving('saving')
    try {
      await onSave(note.id, text)
      setSaving('saved')
    } catch {
      setSaving('error')
    }
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirty) save() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const html = useMemo(() => {
    const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    const withLinks = body.replace(/\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_, target: string, alias?: string) => {
      const t = target.trim().toLowerCase()
      const hit = vault.notes.find((n) => n.id.replace(/\.md$/i, '').toLowerCase() === t || n.id.split('/').pop()!.replace(/\.md$/i, '').toLowerCase() === t.split('/').pop())
      return hit ? `[${alias || target}](#note:${encodeURIComponent(hit.id)})` : `*${alias || target}*`
    })
    return marked.parse(withLinks) as string
  }, [text, vault])

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const href = a.getAttribute('href') ?? ''
    if (href.startsWith('#note:')) onOpen(decodeURIComponent(href.slice(6)))
    else if (/^https?:/.test(href)) window.open(href, '_blank')
  }

  const close = () => {
    if (dirty && !confirm('Discard unsaved changes?')) return
    onClose()
  }

  return (
    <SlideOver onClose={close} width="w-[640px]">
      <div className="flex items-start gap-3 px-6 pt-5 pb-4 border-b border-white/10">
        <div className="min-w-0 flex-1">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setTitle(note.title); e.currentTarget.blur() } }}
            disabled={dirty}
            title={dirty ? 'Save your changes first' : 'Click to rename'}
            aria-label="Title"
            className="w-full bg-transparent outline-none text-[17px] font-semibold rounded-md -mx-1.5 px-1.5 py-0.5 hover:bg-white/5 focus:bg-white/5 disabled:hover:bg-transparent"
          />
          <div className="text-[11.5px] text-mute font-mono truncate mt-0.5">{note.id}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={() => setMode(mode === 'edit' ? 'preview' : 'edit')} className="pill h-8 px-3 text-[12px] flex items-center gap-1.5">
            {mode === 'edit' ? <><Eye size={13} /> Preview</> : <><Pencil size={13} /> Edit</>}
          </button>
          <button
            onClick={save}
            disabled={!dirty || saving === 'saving'}
            className="h-8 px-3.5 rounded-full text-[12px] font-medium bg-violet text-white disabled:bg-white/5 disabled:text-mute transition-colors"
          >
            {saving === 'saving' ? 'Saving…' : dirty ? 'Save' : saving === 'saved' ? 'Saved' : 'Save'}
          </button>
          <button onClick={close} className="pill w-8 h-8 grid place-items-center" aria-label="Close"><X size={14} /></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-6 py-3 border-b border-white/10 text-[12px]">
        <KindToggle kind={note.kind} onChange={(k) => update((c) => setField(c, 'type', k))} />
        <label className="flex items-center gap-1.5 text-mute">
          Group
          <select
            value={note.group}
            disabled={dirty}
            title={dirty ? 'Save your changes first' : 'Move to another group'}
            onChange={(e) => onMove(e.target.value)}
            className="bg-white/5 border border-white/10 rounded-full px-2.5 py-1 text-ink outline-none"
          >
            {vault.groups.map((g) => <option key={g.name} value={g.name} className="bg-[#111]">{g.name}</option>)}
          </select>
        </label>
        {note.kind === 'idea' && (
          <NotePicker
            label="Belongs to"
            vault={vault}
            value={parentNote?.title ?? ''}
            exclude={note.id}
            onPick={(n) => update((c) => setField(c, 'parent', n ? `"[[${n.id.split('/').pop()!.replace(/\.md$/i, '')}]]"` : null))}
          />
        )}
        {note.kind === 'note' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {ideas.map((i) => (
              <button key={i.id} onClick={() => onOpen(i.id)} className="px-2.5 py-1 rounded-full bg-violet/15 text-violet-200 hover:bg-violet/25">✦ {i.title}</button>
            ))}
            <button onClick={onNewIdea} className="px-2.5 py-1 rounded-full border border-dashed border-white/15 text-mute hover:text-ink">+ Idea</button>
          </div>
        )}
      </div>
      {saving === 'error' && <div className="px-6 py-2 text-[12px] text-red-300 bg-red-500/10">Could not save. Your text is still here; try again.</div>}
      {mode === 'edit' ? (
        <textarea
          autoFocus
          value={text}
          onChange={(e) => { setText(e.target.value); setSaving('idle') }}
          spellCheck={false}
          className="flex-1 bg-transparent outline-none resize-none px-6 py-5 font-mono text-[13px] leading-relaxed text-ink/90"
        />
      ) : (
        <div ref={ref} onClick={onClick} className="prose-dark flex-1 overflow-y-auto px-6 py-5 text-[14px]" dangerouslySetInnerHTML={{ __html: html }} />
      )}
      <div className="px-6 py-3 border-t border-white/10 text-[11px] text-mute flex gap-4">
        <span>{note.links.length} outgoing</span>
        <span>{note.backlinks.length} backlinks</span>
        {note.tags.length > 0 && <span className="truncate">#{note.tags.slice(0, 5).join(' #')}</span>}
        <span className="ml-auto">edited {relTime(note.mtime)}</span>
      </div>
    </SlideOver>
  )
}

function KindToggle({ kind, onChange }: { kind: 'note' | 'idea'; onChange: (k: 'note' | 'idea') => void }) {
  return (
    <div className="flex rounded-full bg-white/5 border border-white/10 p-0.5" role="radiogroup" aria-label="Type">
      {(['note', 'idea'] as const).map((k) => (
        <button
          type="button"
          key={k}
          role="radio"
          aria-checked={kind === k}
          onClick={() => kind !== k && onChange(k)}
          className={`px-3 py-0.5 rounded-full transition-colors ${kind === k ? (k === 'idea' ? 'bg-violet text-white' : 'bg-white/15 text-ink') : 'text-mute hover:text-ink'}`}
        >
          {k === 'note' ? 'Note' : '✦ Idea'}
        </button>
      ))}
    </div>
  )
}

/** Type-to-search picker over all notes (ideas can't belong to other ideas). */
export function NotePicker({ label, vault, value, exclude, onPick }: { label: string; vault: Vault; value: string; exclude?: string; onPick: (n: Note | null) => void }) {
  const [q, setQ] = useState(value)
  const [open, setOpen] = useState(false)
  useEffect(() => setQ(value), [value])
  const hits = vault.notes
    .filter((n) => n.kind === 'note' && n.id !== exclude && n.title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 8)
  return (
    <label className="flex items-center gap-1.5 text-mute relative">
      {label}
      <input
        value={q}
        placeholder="— none —"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(value) }, 150)}
        onChange={(e) => setQ(e.target.value)}
        className="bg-white/5 border border-white/10 rounded-full px-2.5 py-1 text-ink outline-none w-44 placeholder:text-mute"
      />
      {open && (
        <ul className="glass absolute left-0 top-full mt-1 z-50 w-64 rounded-xl p-1 max-h-64 overflow-y-auto">
          {value && (
            <li><button type="button" onMouseDown={() => onPick(null)} className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-white/5 text-mute">— none —</button></li>
          )}
          {hits.map((n) => (
            <li key={n.id}>
              <button type="button" onMouseDown={() => onPick(n)} className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-white/5">
                <div className="text-ink truncate">{n.title}</div>
                <div className="text-[10.5px] text-mute truncate">{n.group}</div>
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-3 py-1.5 text-mute">No match</li>}
        </ul>
      )}
    </label>
  )
}

export interface NewNote {
  title: string
  kind: 'note' | 'idea'
  group?: string
  newGroup?: string
  parentId?: string
}

export function NewNoteDialog({ vault, initial, onCreate, onClose }: { vault: Vault; initial: Partial<NewNote>; onCreate: (n: NewNote) => void; onClose: () => void }) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'note' | 'idea'>(initial.kind ?? 'note')
  const [group, setGroup] = useState(initial.group ?? vault.groups[0]?.name ?? '')
  const [newGroup, setNewGroup] = useState('')
  const [parentId, setParentId] = useState<string | undefined>(initial.parentId)
  const parent = parentId ? vault.byId.get(parentId) : undefined
  const isNewGroup = group === '__new__'
  const valid = title.trim() && (parent || !isNewGroup || newGroup.trim())
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (valid) onCreate({ title: title.trim(), kind, group: isNewGroup ? undefined : group, newGroup: isNewGroup ? newGroup.trim() : undefined, parentId: kind === 'idea' ? parentId : undefined })
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const field = 'bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-[14px] outline-none focus:border-white/25 w-full'
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm anim-fade" onMouseDown={onClose}>
      <form onSubmit={submit} onMouseDown={(e) => e.stopPropagation()} className="glass rounded-2xl w-[440px] max-w-[calc(100vw-24px)] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-semibold">{kind === 'idea' ? 'New idea' : 'New note'}</h2>
          <KindToggle kind={kind} onChange={setKind} />
        </div>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === 'idea' ? 'What is the idea?' : 'Note title'} className={field} aria-label="Title" />
        {kind === 'idea' && (
          <div className="text-[12px]">
            <NotePicker label="Belongs to" vault={vault} value={parent?.title ?? ''} onPick={(n) => setParentId(n?.id)} />
            <div className="text-mute mt-1.5">{parent ? `Will orbit “${parent.title}” in ${parent.group}.` : 'Leave empty for a standalone idea.'}</div>
          </div>
        )}
        {!(kind === 'idea' && parent) && (
          <div className="space-y-2">
            <label className="block text-[12px] text-mute">Group</label>
            <select value={group} onChange={(e) => setGroup(e.target.value)} className={field + ' text-ink'}>
              {vault.groups.map((g) => <option key={g.name} value={g.name} className="bg-[#111]">{g.name} ({g.notes.length})</option>)}
              <option value="__new__" className="bg-[#111]">+ New group…</option>
            </select>
            {isNewGroup && <input autoFocus value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="New group name (creates a folder)" className={field} />}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="pill px-4 py-2 text-[13px]">Cancel</button>
          <button type="submit" disabled={!valid} className="px-4 py-2 rounded-full text-[13px] font-medium bg-violet text-white disabled:bg-white/5 disabled:text-mute">Create</button>
        </div>
      </form>
    </div>
  )
}
