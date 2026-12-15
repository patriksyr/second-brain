import assert from 'node:assert/strict'
import { addTask, cleanTitle, setField, newNoteContent, notePath, replaceLinks, retitle, toggleTask } from './ops.ts'
import { buildVault } from './parse.ts'

assert.equal(cleanTitle(' a/b: c? '), 'a b c')
assert.equal(notePath('work/Garden', 'Nápad: záhon'), 'work/Garden/Nápad záhon.md')
assert.equal(notePath('', 'X'), 'X.md')

// A created idea parses back as an idea attached to its parent.
const idea = newNoteContent('Záhon', 'idea', 'Zahrádka', '2026-12-14')
const v = buildVault([
  { path: 'V/Zahrádka.md', content: '# Zahrádka', mtime: 0, ctime: 0 },
  { path: 'V/Záhon.md', content: idea, mtime: 0, ctime: 0 },
])
assert.equal(v.byId.get('V/Záhon.md')!.kind, 'idea')
assert.equal(v.byId.get('V/Záhon.md')!.parent, 'V/Zahrádka.md')
assert.equal(v.byId.get('V/Záhon.md')!.title, 'Záhon')

assert.equal(
  replaceLinks('a [[Old]] b [[old|x]] c [[F/Old#h]] d [[Older]] e parent: "[[Old]]"', 'Old', 'New'),
  'a [[New]] b [[New|x]] c [[F/New#h]] d [[Older]] e parent: "[[New]]"',
)
assert.equal(retitle('---\ntitle: Old\n---\n# Old\ntext Old', 'Old', 'New'), '---\ntitle: New\n---\n# New\ntext Old')

const t1 = addTask('# N\n\ntext\n', 'Schůzka', '2026-12-20')
assert.equal(t1, '# N\n\ntext\n\n## Termíny\n- [ ] Schůzka 📅 2026-12-20\n')
const t2 = addTask(t1 + '\n## Jiné\nx\n', 'Druhá', '2026-12-21')
assert.equal(t2, '# N\n\ntext\n\n## Termíny\n- [ ] Schůzka 📅 2026-12-20\n- [ ] Druhá 📅 2026-12-21\n\n## Jiné\nx\n')
assert.equal(toggleTask(t1, 'Schůzka', '2026-12-20'), t1.replace('[ ]', '[x]'))
assert.equal(toggleTask(t1, 'Nic', '2026-12-20'), null)
assert.equal(setField('# A\n', 'type', 'idea'), '---\ntype: idea\n---\n# A\n')
assert.equal(setField('---\ntype: idea\nparent: "[[X]]"\n---\n# A', 'parent', '"[[Y]]"'), '---\ntype: idea\nparent: "[[Y]]"\n---\n# A')
assert.equal(setField('---\nparent: "[[X]]"\n---\n# A', 'parent', null), '# A')
console.log('ops.test: all assertions passed')
