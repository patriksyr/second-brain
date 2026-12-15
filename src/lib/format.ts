const DAY = 86_400_000

export const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)

export function relTime(t: number, now = Date.now()) {
  const s = Math.round((now - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function dueLabel(date: string, now = Date.now()) {
  const d = Math.round((new Date(date + 'T00:00:00').getTime() - startOfDay(now)) / DAY)
  if (d === 0) return 'Today'
  if (d === 1) return 'Tomorrow'
  if (d < 0) return `${-d}d overdue`
  if (d < 7) return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short' })
  return new Date(date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function greeting(h = new Date().getHours()) {
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Local-time YYYY-MM-DD (toISOString would give the UTC date, wrong around midnight). */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
