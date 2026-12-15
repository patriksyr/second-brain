// Run: npm test  (Node strips the types natively)
import assert from 'node:assert/strict'
import { buildVault } from './parse.ts'

const now = Date.now()
const v = buildVault([
  { path: 'Projects/Alpha.md', mtime: now, ctime: now, content: '---\ntags: [work, q4]\n---\n# Alpha\nShip it with [[Beta|the beta]] and [[Plans/Gamma#Goals]].\n- [ ] Demo 📅 2026-12-12\n- [x] Old 2026-01-01\n- [ ] no date #todo' },
  { path: 'Projects/Beta.md', mtime: now, ctime: now, content: 'Links back to [[alpha]] and [[Missing]].' },
  { path: 'Plans/Gamma.md', mtime: now, ctime: now, content: '---\ntitle: Gamma plan\ntags:\n  - plan\n---\nSee #idea' },
  { path: 'loose.md', mtime: now, ctime: now, content: 'Root note #inbox' },
])

const a = v.byId.get('Projects/Alpha.md')!
assert.deepEqual(a.links.sort(), ['Plans/Gamma.md', 'Projects/Beta.md'])
assert.deepEqual(a.tags.sort(), ['q4', 'todo', 'work'])
assert.equal(a.summary, 'Ship it with the beta and Plans/Gamma#Goals.')
assert.deepEqual(a.tasks.map((t) => [t.text, t.date, t.done]), [['Demo', '2026-12-12', false], ['Old', '2026-01-01', true]])
assert.deepEqual(v.byId.get('Projects/Beta.md')!.links, ['Projects/Alpha.md']) // case-insensitive, missing ignored
assert.deepEqual(a.backlinks, ['Projects/Beta.md'])
const g = v.byId.get('Plans/Gamma.md')!
assert.equal(g.title, 'Gamma plan')
assert.deepEqual(g.tags.sort(), ['idea', 'plan'])
assert.equal(v.byId.get('loose.md')!.group, 'Inbox') // root note grouped by first tag
assert.equal(v.linkCount, 4)
assert.deepEqual(v.groups.map((x) => x.name), ['Projects', 'Plans', 'Inbox'])
// A nested layout that once merged everything: groups come from each note's own folder.
const f = (path: string, content = '') => ({ path, content, mtime: 0, ctime: 0 })
const w = buildVault([
  f('work/Thesis.md'), f('work/Thesis/Stav.md'), f('work/Garden/Zahrádka.md'),
  f('work/reading list.md'), f('Untitled.md'),
  f('work/Garden/Záhon nápad.md', '---\ntype: idea\nparent: "[[Zahrádka]]"\n---\nvyšší záhon'),
])
assert.deepEqual(w.notes.map((n) => n.group), ['Thesis', 'Thesis', 'Garden', 'Work', 'Notes', 'Garden'])
assert.equal(w.groups.find((g) => g.name === 'Thesis')!.folder, 'work/Thesis')
const idea = w.byId.get('work/Garden/Záhon nápad.md')!
assert.equal(idea.kind, 'idea')
assert.equal(idea.parent, 'work/Garden/Zahrádka.md')
assert.ok(idea.links.includes('work/Garden/Zahrádka.md')) // drawn as a link to its parent
assert.equal(w.byId.get('work/Garden/Zahrádka.md')!.kind, 'note')
console.log('parse.test: all assertions passed')
