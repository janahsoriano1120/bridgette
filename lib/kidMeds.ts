import { toISO, parseISO } from './kidsSchedule'

// Shared by the Kids page and the dashboard: which doses a child has today, and which are ticked off.
export type KidMed = { id: string; kid_id: string; name: string; kind: string; dosage: string | null; frequency: string | null; reason: string | null; active: boolean; remind_times?: string[] | null; created_at?: string }
export type KidLog = { id: string; kid_id: string; med_id: string | null; med_name: string; kind: string; taken_at: string; slot?: string | null; log_date?: string | null }
export type Slot = { key: string; label: string; time: string | null }

export const PER_DAY: Record<string, number> = { 'Once a day': 1, 'Twice a day': 2, '3 times a day': 3 }

export function to12(hhmm: string) {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10))
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}
export function hhmmNow(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// The doses to tick off in a day. A medicine with no frequency counts as once a day.
export function slotsFor(m: KidMed): Slot[] {
  if (m.frequency === 'As needed') return []
  const times = [...(m.remind_times || [])].sort()
  if (times.length) return times.map((t) => ({ key: t, label: to12(t), time: t }))
  const n = (m.frequency && PER_DAY[m.frequency]) || 1
  if (n === 1) return [{ key: 'd1', label: m.frequency === 'Weekly' ? 'Given this week' : 'Given today', time: null }]
  return Array.from({ length: n }, (_, i) => ({ key: `d${i + 1}`, label: `Dose ${i + 1}`, time: null }))
}

// Weekly medicines are scheduled on the weekday they were added. Everything else is daily.
export function scheduledToday(m: KidMed, now = new Date()) {
  if (m.frequency !== 'Weekly') return true
  const added = m.created_at ? new Date(m.created_at) : now
  return added.getDay() === now.getDay()
}

export function logDay(l: KidLog) { return l.log_date || toISO(new Date(l.taken_at)) }
export function takenKeys(logs: KidLog[], medId: string, today = toISO(new Date())) {
  return new Set(logs.filter((l) => l.med_id === medId && logDay(l) === today && l.slot).map((l) => l.slot as string))
}
export function dueSlots(m: KidMed, logs: KidLog[], now = new Date()): Slot[] {
  if (!m.active || !scheduledToday(m, now)) return []
  const taken = takenKeys(logs, m.id, toISO(now))
  const hm = hhmmNow(now)
  return slotsFor(m).filter((s) => !taken.has(s.key) && (!s.time || s.time <= hm))
}
