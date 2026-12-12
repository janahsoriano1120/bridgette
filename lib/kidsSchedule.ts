// Reference schedule: Philippine National Immunization Schedule 2025 (PIDSP / DOH, with the Philippine Pediatric Society).
// This is a reference list so parents can see what is usually given and when. Doctors decide what each child needs.
export type Dose = { vaccine: string; dose: string; days: number; ageLabel: string }

const W = 7
export const SCHEDULE: Dose[] = [
  { vaccine: 'BCG', dose: 'Dose 1', days: 0, ageLabel: 'Birth' },
  { vaccine: 'Hepatitis B', dose: 'Birth dose', days: 0, ageLabel: 'Birth' },
  { vaccine: 'Pentavalent', dose: 'Dose 1', days: 6 * W, ageLabel: '6 weeks' },
  { vaccine: 'Polio (OPV)', dose: 'Dose 1', days: 6 * W, ageLabel: '6 weeks' },
  { vaccine: 'PCV', dose: 'Dose 1', days: 6 * W, ageLabel: '6 weeks' },
  { vaccine: 'Pentavalent', dose: 'Dose 2', days: 10 * W, ageLabel: '10 weeks' },
  { vaccine: 'Polio (OPV)', dose: 'Dose 2', days: 10 * W, ageLabel: '10 weeks' },
  { vaccine: 'PCV', dose: 'Dose 2', days: 10 * W, ageLabel: '10 weeks' },
  { vaccine: 'Pentavalent', dose: 'Dose 3', days: 14 * W, ageLabel: '14 weeks' },
  { vaccine: 'Polio (OPV)', dose: 'Dose 3', days: 14 * W, ageLabel: '14 weeks' },
  { vaccine: 'PCV', dose: 'Dose 3', days: 14 * W, ageLabel: '14 weeks' },
  { vaccine: 'Polio (IPV)', dose: 'Dose 1', days: 14 * W, ageLabel: '14 weeks' },
  { vaccine: 'MMR', dose: 'Dose 1', days: 274, ageLabel: '9 months' },
  { vaccine: 'Polio (IPV)', dose: 'Dose 2', days: 274, ageLabel: '9 months' },
  { vaccine: 'MMR', dose: 'Dose 2', days: 365, ageLabel: '12 months' },
]

export const OTHER_COMMON = ['Rotavirus', 'Influenza (flu)', 'Varicella', 'Hepatitis A', 'HPV', 'Typhoid', 'Hib', 'DTP booster', 'Tdap']

export function groups(): { label: string; days: number; doses: Dose[] }[] {
  const out: { label: string; days: number; doses: Dose[] }[] = []
  for (const d of SCHEDULE) {
    let g = out.find((x) => x.label === d.ageLabel)
    if (!g) { g = { label: d.ageLabel, days: d.days, doses: [] }; out.push(g) }
    g.doses.push(d)
  }
  return out
}

export function parseISO(s: string | null): Date | null {
  if (!s) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null
}
export function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function prettyDate(d: Date) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
export function daysOld(birth: Date, now = new Date()) {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((a - birth.getTime()) / 86400000)
}
export function ageText(days: number) {
  if (days < 0) return 'Not born yet'
  if (days < 14) return days === 1 ? '1 day old' : `${days} days old`
  if (days < 70) return `${Math.floor(days / 7)} weeks old`
  if (days < 730) return `${Math.floor(days / 30.4)} months old`
  return `${Math.floor(days / 365.25)} years old`
}
