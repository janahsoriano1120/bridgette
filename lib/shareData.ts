import { supabase } from './supabase'
import { docNumber, addedAt } from './docInfo'

// Real data behind the chat share pickers. Everything is read for the signed-in patient only.
export type ShareOpt = {
  id: string; title: string; sub: string
  date?: string; specialty?: string; source?: 'doctor' | 'self'; cat?: string
  summary?: string; docNo?: string; addedDate?: string; addedTime?: string; from?: string; hay?: string
}
export type Series = { unit: string; ref: string; vals: number[]; labels: string[] }
type Group = { title: string; hint: string; noun: string; single?: boolean; opts: ShareOpt[] }
export type LiveShare = {
  groups: Record<string, Group>
  series: Record<string, Series>
  labRaw: Record<string, { d: string; v: number }[]>
  suppRows: Record<string, any>
  recRows: Record<string, any>
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function monthOf(iso: string) {
  const m = Number((iso || '').slice(5, 7))
  return m >= 1 && m <= 12 ? MON[m - 1] : ''
}
function to12h(hhmm: string) {
  if (!hhmm) return ''
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10))
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}
function isoDaysAgo(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function fmtNice(iso: string) {
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

export async function loadShareData(pid: string): Promise<LiveShare> {
  const [labs, foods, supps, recs] = await Promise.all([
    supabase.from('lab_values').select('test_name, value, unit, reference_high, reference_low, record_date').eq('patient_id', pid).order('record_date', { ascending: true }),
    supabase.from('food_logs').select('log_date').eq('patient_id', pid).gte('log_date', isoDaysAgo(30)),
    supabase.from('supplements').select('*').eq('patient_id', pid).eq('active', true),
    supabase.from('medical_records').select('id, lab_facility, record_date, created_at, record_type, title, summary, details').eq('patient_id', pid).order('record_date', { ascending: false }),
  ])

  // Labs: one trend per test name
  const labRaw: Record<string, { d: string; v: number }[]> = {}
  const meta: Record<string, { unit: string; low: any; high: any }> = {}
  ;(labs.data || []).forEach((r: any) => {
    const name = String(r.test_name || '').trim()
    const v = Number(r.value)
    if (!name || isNaN(v)) return
    ;(labRaw[name] = labRaw[name] || []).push({ d: r.record_date || '', v })
    meta[name] = { unit: r.unit || '', low: r.reference_low, high: r.reference_high }
  })
  const series: Record<string, Series> = {}
  const trendOpts: ShareOpt[] = Object.keys(labRaw).sort().map((name) => {
    const pts = labRaw[name]
    const last6 = pts.slice(-6)
    const m = meta[name]
    const ref = m.low != null && m.high != null ? `${m.low} to ${m.high} ${m.unit}` : m.high != null ? `Under ${m.high} ${m.unit}` : m.low != null ? `Above ${m.low} ${m.unit}` : 'Not listed'
    series[name] = { unit: m.unit, ref: ref.trim(), vals: last6.map((p) => p.v), labels: last6.map((p) => monthOf(p.d)) }
    const latest = pts[pts.length - 1]
    return { id: name, title: name, sub: `${pts.length} result${pts.length > 1 ? 's' : ''}, latest ${latest.v}${m.unit ? ' ' + m.unit : ''}` }
  })

  // Food: how many meals fall in each range
  const days = (foods.data || []).map((r: any) => r.log_date as string)
  const count = (n: number) => days.filter((d) => d >= isoDaysAgo(n)).length
  const foodOpts: ShareOpt[] = [7, 14, 30].map((n) => ({ id: String(n), title: `Last ${n} days`, sub: count(n) ? `${count(n)} meal${count(n) > 1 ? 's' : ''} logged` : 'No meals logged' }))

  // Supplements and medications
  const suppRows: Record<string, any> = {}
  const suppOpts: ShareOpt[] = []
  const medOpts: ShareOpt[] = []
  ;(supps.data || []).forEach((r: any) => {
    suppRows[r.id] = r
    const bits = [r.dosage, r.reminder_time ? `at ${to12h(r.reminder_time)}` : ''].filter(Boolean).join(', ')
    const o: ShareOpt = { id: r.id, title: r.name, sub: bits || (r.reason || 'Active') }
    ;(r.kind === 'medication' ? medOpts : suppOpts).push(o)
  })

  // Records
  const recRows: Record<string, any> = {}
  const recOpts: ShareOpt[] = (recs.data || []).map((r: any) => {
    recRows[r.id] = r
    const doctor = !!r.details?.shared_by_doctor
    const at = addedAt(r)
    const cat = ['lab', 'prescription', 'imaging', 'consultation'].includes(r.record_type) ? r.record_type : 'other'
    const pretty = r.record_date ? fmtNice(r.record_date) : ''
    const from = doctor ? (r.details?.provider_name || r.lab_facility || 'Your doctor') : (r.lab_facility || 'You')
    return {
      id: r.id, title: r.title || r.lab_facility || 'Medical record',
      sub: `${doctor ? 'From' : 'Added by'} ${doctor ? from : 'you'}${pretty ? `, ${pretty}` : ''}`,
      date: r.record_date || '', specialty: '', source: doctor ? 'doctor' : 'self', cat,
      summary: r.summary || '', docNo: docNumber(r), addedDate: at.date, addedTime: at.time, from,
      hay: [r.title, from, r.lab_facility, cat, r.summary, r.record_date, pretty, docNumber(r), at.date, at.time, doctor ? 'added by doctor' : 'added by you self'].join(' ').toLowerCase(),
    } as ShareOpt
  })

  return {
    groups: {
      trends: { title: 'Select lab trends to share', hint: 'Only the trends you tick will be shared with', noun: 'trend', opts: trendOpts },
      food: { title: 'Select food logs to share', hint: 'Choose how far back to share with', noun: 'range', single: true, opts: foodOpts },
      supp: { title: 'Select supplements to share', hint: 'Only the supplements you tick will be shared with', noun: 'supplement', opts: suppOpts },
      meds: { title: 'Select medications to share', hint: 'Only the medications you tick will be shared with', noun: 'medication', opts: medOpts },
      records: { title: 'Select records to share', hint: 'Only the records you tick will be shared with', noun: 'record', opts: recOpts },
    },
    series, labRaw, suppRows, recRows,
  }
}

// The exact data the doctor receives, frozen at the moment of sending.
export async function buildItems(pid: string, share: LiveShare, pk: string, items: { id: string; title: string; sub: string }[]) {
  if (pk === 'trends') {
    return items.map((it) => ({ ...it, data: { unit: share.series[it.id]?.unit, ref: share.series[it.id]?.ref, points: (share.labRaw[it.id] || []).map((p) => ({ date: p.d, value: p.v })) } }))
  }
  if (pk === 'food') {
    const n = Number(items[0]?.id || 7)
    const { data } = await supabase.from('food_logs').select('log_date, meal_type, description, quality, is_fast_food').eq('patient_id', pid).gte('log_date', isoDaysAgo(n)).order('log_date', { ascending: true })
    return items.map((it) => ({ ...it, data: { days: n, meals: data || [] } }))
  }
  if (pk === 'supp' || pk === 'meds') {
    return items.map((it) => {
      const r = share.suppRows[it.id] || {}
      return { ...it, data: { name: r.name, dosage: r.dosage, time: r.reminder_time, frequency: r.frequency, days: r.days_of_week, meal: r.meal_relation, reason: r.reason, kind: r.kind } }
    })
  }
  return items.map((it) => {
    const r = share.recRows[it.id] || {}
    return { ...it, data: { title: r.title, facility: r.lab_facility, date: r.record_date, type: r.record_type, summary: r.summary, medications: r.details?.medications || [] } }
  })
}

export async function uploadChatFile(pid: string, providerId: string, uri: string, name: string, mime: string) {
  const safe = name.replace(/[^A-Za-z0-9._-]/g, '_')
  const path = `${pid}/chat/${providerId}/${Date.now()}_${safe}`
  const blob = await (await fetch(uri)).blob()
  const { error } = await supabase.storage.from('medical-records').upload(path, blob, { contentType: mime })
  if (error) throw new Error('Upload failed')
  return path
}

export async function signedUrl(path: string) {
  const { data } = await supabase.storage.from('medical-records').createSignedUrl(path, 3600)
  return data?.signedUrl || ''
}
