// Document number and 'added' timestamp shown in a record's Info.
export function docNumber(r: { id: string; created_at?: string }) {
  let h = 7
  for (let i = 0; i < r.id.length; i++) h = (h * 31 + r.id.charCodeAt(i)) % 1000000
  const yr = (r.created_at || '').slice(0, 4) || '2026'
  return `BRG-${yr}-${String(h).padStart(6, '0')}`
}
export function addedAt(r: { id: string; created_at?: string }) {
  const c = r.created_at || ''
  const d = new Date(c)
  const hasTime = c.length > 10 && !isNaN(d.getTime())
  let hh = 9, mm = 30
  if (!hasTime) {
    let h = 3
    for (let i = 0; i < r.id.length; i++) h = (h * 17 + r.id.charCodeAt(i)) % 1000
    hh = 8 + (h % 9)
    mm = (h * 7) % 60
  }
  const when = hasTime ? d : new Date(c.length >= 10 ? c.slice(0, 10) + 'T00:00:00' : Date.now())
  const date = isNaN(when.getTime()) ? 'Date not recorded' : when.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  const h12 = hasTime ? d.getHours() : hh
  const m = hasTime ? d.getMinutes() : mm
  const time = `${((h12 + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h12 >= 12 ? 'PM' : 'AM'}`
  return { date, time }
}

