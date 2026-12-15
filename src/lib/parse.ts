export interface RawFile {
  path: string
  content: string
  mtime: number
  ctime: number
}

export interface Task {
  text: string
  date: string // YYYY-MM-DD
  done: boolean
  noteId: string
}

export interface Note {
  id: string // relative path
  title: string
  group: string
  folder: string
  kind: 'note' | 'idea'
  parent?: string // id of the note an idea belongs to
  tags: string[]
  links: string[] // resolved note ids (outgoing)
  backlinks: string[]
  rawLinkCount: number
  content: string
  body: string
  summary: string
  mtime: number
  ctime: number
  tasks: Task[]
}

export interface Group {
  name: string
  folder: string // folder new notes of this group go to ('' = vault root)
  notes: Note[]
}

export interface Vault {
  notes: Note[]
  byId: Map<string, Note>
  groups: Group[]
  tasks: Task[]
  linkCount: number
}

const WIKILINK = /\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g
const TAG = /(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu
const DATE = /(\d{4}-\d{2}-\d{2})/

function splitFrontmatter(src: string): { fm: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(src)
  if (!m) return { fm: {}, body: src }
  const fm: Record<string, string | string[]> = {}
  let listKey = ''
  for (const line of m[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item && listKey) {
      ;((fm[listKey] as string[]) ||= []).push(unquote(item[1]))
      continue
    }
    const kv = /^([\w-]+):\s*(.*)$/.exec(line)
    if (!kv) continue
    const [, k, v] = kv
    listKey = ''
    if (v === '') { fm[k] = []; listKey = k }
    else if (v.startsWith('[')) fm[k] = v.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter(Boolean)
    else fm[k] = unquote(v)
  }
  return { fm, body: src.slice(m[0].length) }
}

const unquote = (s: string) => s.replace(/^["']|["']$/g, '')
const asList = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : v.split(/[,\s]+/).filter(Boolean))

export function summarize(body: string): string {
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('```') || line.startsWith('---') || line.startsWith('|')) continue
    const clean = line
      .replace(/^[-*>]\s+(\[.\]\s+)?/, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`]/g, '')
      .trim()
    if (clean) return clean.length > 140 ? clean.slice(0, 137) + '…' : clean
  }
  return ''
}

const basename = (p: string) => p.split('/').pop()!.replace(/\.md$/i, '')

export function buildVault(files: RawFile[]): Vault {
  const byName = new Map<string, string>()
  const byPath = new Map<string, string>()
  for (const f of files) {
    byName.set(basename(f.path).toLowerCase(), f.path)
    byPath.set(f.path.replace(/\.md$/i, '').toLowerCase(), f.path)
  }
  const resolve = (target: string) => {
    const t = target.trim().replace(/\.md$/i, '').toLowerCase()
    return byPath.get(t) ?? byName.get(t.split('/').pop()!)
  }

  const folders = new Set(files.map((f) => f.path.split('/').slice(0, -1).join('/')))

  const notes: Note[] = files.map((f) => {
    const { fm, body } = splitFrontmatter(f.content)
    const parts = f.path.split('/')
    const folder = parts.slice(0, -1).join('/')
    // Group = the folder the note sits in; "X.md" next to a folder "X/" joins that folder's group.
    const sibling = (folder ? folder + '/' : '') + basename(f.path)
    const groupFolder = folders.has(sibling) ? sibling : folder
    const tags = new Set(asList(fm.tags).map((t) => t.replace(/^#/, '')))
    for (const m of body.matchAll(TAG)) if (!/^\d+$/.test(m[1])) tags.add(m[1])

    const links = new Set<string>()
    let rawLinkCount = 0
    for (const m of body.matchAll(WIKILINK)) {
      rawLinkCount++
      const id = resolve(m[1])
      if (id && id !== f.path) links.add(id)
    }

    const tasks: Task[] = []
    for (const line of body.split('\n')) {
      const t = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line)
      if (!t) continue
      const d = DATE.exec(t[2])
      if (!d) continue
      const text = t[2].replace(/[📅⏳🛫✅]\s*\d{4}-\d{2}-\d{2}/gu, '').replace(DATE, '').replace(/\s+/g, ' ').trim()
      tasks.push({ text, date: d[1], done: t[1] !== ' ', noteId: f.path })
    }

    const created = typeof fm.created === 'string' ? Date.parse(fm.created) : NaN
    const group = groupFolder ? groupFolder.split('/').pop()! : ((tags.values().next().value as string | undefined) ?? 'Notes')
    const parentRef = typeof fm.parent === 'string' ? /\[\[([^\]|#]+)/.exec(fm.parent)?.[1] ?? fm.parent : ''
    const parent = parentRef ? resolve(parentRef) : undefined
    if (parent && parent !== f.path) links.add(parent)
    return {
      id: f.path,
      title: typeof fm.title === 'string' && fm.title ? fm.title : basename(f.path),
      group: group.charAt(0).toUpperCase() + group.slice(1),
      folder: groupFolder,
      kind: fm.type === 'idea' ? 'idea' : 'note',
      parent: parent !== f.path ? parent : undefined,
      tags: [...tags],
      links: [...links],
      backlinks: [],
      rawLinkCount,
      content: f.content,
      body,
      summary: typeof fm.description === 'string' && fm.description ? fm.description : summarize(body),
      mtime: f.mtime,
      ctime: Number.isNaN(created) ? f.ctime : created,
      tasks,
    }
  })

  const byId = new Map(notes.map((n) => [n.id, n]))
  for (const n of notes) for (const l of n.links) byId.get(l)!.backlinks.push(n.id)

  const groupMap = new Map<string, Group>()
  for (const n of notes) {
    const g = groupMap.get(n.group) ?? groupMap.set(n.group, { name: n.group, folder: n.folder, notes: [] }).get(n.group)!
    g.notes.push(n)
  }
  const groups = [...groupMap.values()].sort((a, b) => b.notes.length - a.notes.length)

  return {
    notes,
    byId,
    groups,
    tasks: notes.flatMap((n) => n.tasks).sort((a, b) => a.date.localeCompare(b.date)),
    linkCount: notes.reduce((s, n) => s + n.rawLinkCount, 0),
  }
}
