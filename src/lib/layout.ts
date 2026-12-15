import type { Vault } from './parse'

export interface Cluster {
  name: string
  count: number
  center: [number, number, number]
  radius: number
}

export interface Layout {
  positions: Float32Array // xyz per note, same order as vault.notes
  index: Map<string, number>
  clusters: Cluster[]
  edges: Uint32Array // pairs of note indices
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

// Positions derive only from names, so a note stays put across reloads.
export function layoutVault(v: Vault): Layout {
  const index = new Map(v.notes.map((n, i) => [n.id, i]))
  const positions = new Float32Array(v.notes.length * 3)
  const clusters: Cluster[] = v.groups.map((g, gi) => {
    const r = hash(g.name)
    const angle = (gi / v.groups.length) * Math.PI * 2 + r() * 0.4
    const dist = 40 + gi * 5 + r() * 8
    const center: [number, number, number] = [Math.cos(angle) * dist, (r() - 0.5) * 22, Math.sin(angle) * dist]
    const radius = 4 + Math.cbrt(g.notes.length) * 2.2
    for (const n of g.notes) {
      const p = hash(n.id)
      // Random point in a sphere, biased toward the core for a star-cluster look.
      const u = p() * 2 - 1, t = p() * Math.PI * 2, s = Math.sqrt(1 - u * u)
      const d = radius * Math.pow(p(), 0.6)
      const i = index.get(n.id)! * 3
      positions[i] = center[0] + s * Math.cos(t) * d
      positions[i + 1] = center[1] + u * d * 0.8
      positions[i + 2] = center[2] + s * Math.sin(t) * d
    }
    return { name: g.name, count: g.notes.length, center, radius }
  })
  // Ideas attached to a note sit close to it, like moons.
  for (const n of v.notes) {
    if (n.kind !== 'idea' || !n.parent || v.byId.get(n.parent)?.group !== n.group) continue
    const p = hash(n.id + '#moon')
    const i = index.get(n.id)! * 3, j = index.get(n.parent)! * 3
    const t = p() * Math.PI * 2, u = p() * 2 - 1, d = 1.2 + p() * 1.2, s = Math.sqrt(1 - u * u)
    positions[i] = positions[j] + s * Math.cos(t) * d
    positions[i + 1] = positions[j + 1] + u * d
    positions[i + 2] = positions[j + 2] + s * Math.sin(t) * d
  }
  const edges: number[] = []
  for (const n of v.notes) for (const l of n.links) edges.push(index.get(n.id)!, index.get(l)!)
  return { positions, index, clusters, edges: new Uint32Array(edges) }
}
