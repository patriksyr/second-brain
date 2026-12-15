import type { RawFile } from './parse'

// Deterministic pseudo-random so the demo galaxy looks the same every launch.
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
}

const GROUPS: [string, number, string[]][] = [
  ['Projects', 120, ['Launch', 'Redesign', 'Migration', 'Prototype', 'Roadmap', 'Sprint', 'Pilot', 'Integration']],
  ['Plans', 70, ['Quarterly plan', 'Weekly plan', 'Travel plan', 'Budget', 'Goals', 'Habit tracker']],
  ['Reference notes', 160, ['Paper', 'Concept', 'Book note', 'Article', 'Glossary', 'Pattern', 'Recipe', 'Talk']],
  ['Decisions', 45, ['ADR', 'Decision', 'Tradeoff', 'Choice', 'Review']],
  ['Journal', 90, ['Daily', 'Reflection', 'Retro', 'Morning page']],
  ['People', 40, ['Meeting with', '1:1', 'Contact']],
]
const WORDS = 'orbit signal entropy lattice vector harmony gravity signal nebula quantum cascade drift ember vertex prism tide aurora pulse'.split(' ')

export function demoFiles(): RawFile[] {
  const r = rng(42)
  const day = 86_400_000
  const now = Date.now()
  const files: RawFile[] = []
  for (const [group, count, kinds] of GROUPS)
    for (let i = 0; i < count; i++) {
      const kind = kinds[Math.floor(r() * kinds.length)]
      const word = WORDS[Math.floor(r() * WORDS.length)]
      files.push({ path: `${group}/${kind} ${word} ${i + 1}.md`, content: '', mtime: 0, ctime: 0 })
    }
  for (const f of files) {
    const links = Array.from({ length: Math.floor(r() * 4) }, () => {
      // Mostly link within the same folder, sometimes across.
      const sameGroup = r() < 0.9
      const pool = sameGroup ? files.filter((x) => x.path.split('/')[0] === f.path.split('/')[0]) : files
      return pool[Math.floor(r() * pool.length)].path.split('/').pop()!.replace('.md', '')
    })
    const age = Math.pow(r(), 2.2) * 120 * day
    f.ctime = now - age - r() * 30 * day
    f.mtime = now - age
    const due = new Date(now + (Math.floor(r() * 20) + 1) * day).toISOString().slice(0, 10)
    const task = r() < 0.04 ? `\n- [ ] Follow up on ${f.path.split('/').pop()!.replace('.md', '')} 📅 ${due}\n` : ''
    const sibling = files.find((x) => x !== f && x.path.split('/')[0] === f.path.split('/')[0] && !x.content.startsWith('---'))
    const fm = r() < 0.15 && sibling ? `---\ntype: idea\nparent: "[[${sibling.path.split('/').pop()!.replace('.md', '')}]]"\n---\n` : ''
    f.content = fm + `# ${f.path.split('/').pop()!.replace('.md', '')}\n\nA note about ${WORDS[Math.floor(r() * WORDS.length)]} and how it connects to ${links.map((l) => `[[${l}]]`).join(', ') || 'nothing yet'}.\n\n## Details\n\nSome thoughts on #${WORDS[Math.floor(r() * WORDS.length)]}.\n${task}`
  }
  return files
}
