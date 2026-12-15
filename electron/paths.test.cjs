const assert = require('node:assert/strict')
const { inVault } = require('./paths.cjs')

assert.equal(inVault('/vault', 'a/b.md'), '/vault/a/b.md')
for (const bad of ['../x.md', '/etc/x.md', 'a/../../x.md', 'a//b.md', 'a/b.txt', 42])
  assert.throws(() => inVault('/vault', bad), String(bad))
console.log('paths.test: all assertions passed')
