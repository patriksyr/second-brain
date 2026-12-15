import type { RawFile } from './parse'
import { demoFiles } from './demo'

interface BrainApi {
  info(): Promise<{ vault: string | null; user: string }>
  read(): Promise<RawFile[]>
  pick(): Promise<string | null>
  write(rel: string, content: string): Promise<void>
  create(rel: string, content: string): Promise<void>
  rename(from: string, to: string): Promise<void>
  /** Calls back with the changed .md paths whenever the vault changes on disk. Returns an unsubscribe. */
  onChange(cb: (paths: string[]) => void): () => void
}

declare global {
  interface Window { brain?: BrainApi } // set by electron/preload.cjs
}

export const isDesktop = !!window.brain

// Outside the desktop app (plain browser), fall back to an in-memory demo vault.
let memory: RawFile[] | null = null
const demo: BrainApi = {
  info: async () => ({ vault: null, user: 'Explorer' }),
  read: async () => (memory ??= demoFiles()),
  pick: async () => null,
  write: async (rel, content) => {
    const f = memory!.find((x) => x.path === rel)
    if (f) Object.assign(f, { content, mtime: Date.now() })
  },
  create: async (rel, content) => {
    if (memory!.some((x) => x.path === rel)) throw new Error('exists')
    memory!.push({ path: rel, content, mtime: Date.now(), ctime: Date.now() })
  },
  rename: async (from, to) => {
    if (memory!.some((x) => x.path === to)) throw new Error(`${to} already exists`)
    memory!.find((x) => x.path === from)!.path = to
  },
  onChange: () => () => {},
}

export const api: BrainApi = window.brain ?? demo
