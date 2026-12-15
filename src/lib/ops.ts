// Pure text operations on note files. Kept free of imports so `npm test` can run them in Node.

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A title safe to use as a file name on every OS. */
export const cleanTitle = (t: string) => t.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim()

export const notePath = (folder: string, title: string) => `${folder ? folder + '/' : ''}${cleanTitle(title)}.md`

export function newNoteContent(title: string, kind: 'note' | 'idea', parentTitle: string | undefined, today: string) {
  const fm = [`type: ${kind}`, ...(parentTitle ? [`parent: "[[${parentTitle}]]"`] : []), `created: ${today}`]
  return `---\n${fm.join('\n')}\n---\n# ${cleanTitle(title)}\n\n`
}

/** Points every [[old]], [[old|alias]], [[old#heading]] (and frontmatter parent) at the new name. */
export function replaceLinks(content: string, oldName: string, newName: string) {
  return content.replace(new RegExp(`\\[\\[((?:[^\\]|#^]*/)?)${esc(oldName)}(?=[\\]|#^])`, 'gi'), `[[$1${newName}`)
}

/** Renames the "# Title" heading and a frontmatter title when they still match the old name. */
export function retitle(content: string, oldName: string, newName: string) {
  return content
    .replace(new RegExp(`^# ${esc(oldName)}\\s*$`, 'm'), `# ${newName}`)
    .replace(new RegExp(`^title:\\s*["']?${esc(oldName)}["']?\\s*$`, 'm'), `title: ${newName}`)
}

export const TASKS_HEADING = '## Termíny'

/** Adds "- [ ] text 📅 date" under the "## Termíny" heading, creating it at the end if needed. */
export function addTask(content: string, text: string, date: string) {
  const line = `- [ ] ${text.trim()} 📅 ${date}`
  const lines = content.replace(/\s+$/, '').split('\n')
  const h = lines.findIndex((l) => l.trim() === TASKS_HEADING)
  if (h < 0) return `${lines.join('\n')}\n\n${TASKS_HEADING}\n${line}\n`
  let end = h + 1
  while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end++
  while (end > h + 1 && !lines[end - 1].trim()) end--
  lines.splice(end, 0, line)
  return lines.join('\n') + '\n'
}

/** Ticks or unticks the first task line with this text and date. Returns null if it is not there. */
export function toggleTask(content: string, text: string, date: string) {
  const lines = content.split('\n')
  const i = lines.findIndex((l) => /^\s*[-*]\s+\[( |x|X)\]/.test(l) && l.includes(date) && l.replace(/\s+/g, ' ').includes(text))
  if (i < 0) return null
  lines[i] = lines[i].replace(/\[( |x|X)\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'))
  return lines.join('\n')
}

/** Sets (or with null removes) one frontmatter field, creating the frontmatter block if needed. */
export function setField(content: string, key: string, value: string | null) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content)
  const lines = m ? m[1].split(/\r?\n/).filter((l) => !new RegExp(`^${esc(key)}:`).test(l)) : []
  if (value != null) lines.push(`${key}: ${value}`)
  const body = m ? content.slice(m[0].length) : content
  return lines.length ? `---\n${lines.join('\n')}\n---\n${body}` : body
}
