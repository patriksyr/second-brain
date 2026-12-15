const path = require('node:path')

/** Resolves a renderer-supplied relative path; it must stay inside the vault and be a .md file. */
function inVault(vault, rel) {
  if (typeof rel !== 'string' || path.isAbsolute(rel) || rel.split(/[\\/]/).some((p) => p === '..' || p === '')) throw new Error('Path outside vault')
  if (!rel.toLowerCase().endsWith('.md')) throw new Error('Only .md files can be written')
  return path.join(vault, rel)
}

module.exports = { inVault }
