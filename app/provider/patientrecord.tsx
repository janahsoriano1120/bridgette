import { useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, useWindowDimensions } from 'react-native'
import Svg, { Polyline, Circle, Rect } from 'react-native-svg'
import { supabase } from '../../lib/supabase'
import Icon from '../../components/Icon'

const T = '#C4611A'
const TD = '#9A4710'
const TT = '#FBEEE3'
const G = '#5C7340'
const GT = '#E9F0DE'
const INK = '#383A33'
const MU = '#7A7B74'
const BG = '#F4EFE6'
const LN = '#ECE6DA'

type Patient = { id: string; full_name: string; date_of_birth: string | null; city: string | null; flagged_count: number; last_record_date: string | null }
type Tab = 'story' | 'meds' | 'labs' | 'home' | 'notes' | 'visit' | 'consent'
type Lab = { id: string; test_name: string; value: number; unit: string | null; is_flagged: boolean; record_date: string; reference_low: number | null; reference_high: number | null }

const TABS: { key: Tab; label: string }[] = [
  { key: 'story', label: 'Health story' },
  { key: 'meds', label: 'Medications' },
  { key: 'labs', label: 'Lab results' },
  { key: 'home', label: 'Home readings' },
  { key: 'notes', label: "Doctors' notes" },
  { key: 'visit', label: 'Visit note' },
  { key: 'consent', label: 'Sharing and consent' },
]

function initialsOf(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'P'
}
function fmt(d?: string | null) {
  if (!d) return ''
  const x = new Date(d.length <= 10 ? d + 'T00:00:00' : d)
  return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
function age(dob: string | null) {
  if (!dob) return ''
  const b = new Date(dob + 'T00:00:00')
  const n = new Date()
  let a = n.getFullYear() - b.getFullYear()
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--
  return a > 0 ? String(a) : ''
}
function outOfRange(l: Lab) {
  if (l.is_flagged) return true
  if (l.reference_high != null && l.value > l.reference_high) return true
  if (l.reference_low != null && l.value < l.reference_low) return true
  return false
}
function rangeText(l: Lab) {
  if (l.reference_low != null && l.reference_high != null) return `Lab range ${l.reference_low} to ${l.reference_high}`
  if (l.reference_high != null) return `Lab range up to ${l.reference_high}`
  if (l.reference_low != null) return `Lab range from ${l.reference_low}`
  return 'No lab range on the report'
}

function Spark({ values, low, high, bad }: { values: number[]; low: number | null; high: number | null; bad: boolean }) {
  const W = 150, H = 40
  if (values.length < 2) return <View style={{ height: H }} />
  const all = [...values, ...(low != null ? [low] : []), ...(high != null ? [high] : [])]
  const min = Math.min(...all), max = Math.max(...all)
  const span = max - min || 1
  const y = (v: number) => H - 4 - ((v - min) / span) * (H - 8)
  const x = (i: number) => 4 + (i / (values.length - 1)) * (W - 8)
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  const col = bad ? T : G
  return (
    <Svg width={W} height={H}>
      {low != null && high != null && <Rect x={0} y={y(high)} width={W} height={Math.max(2, y(low) - y(high))} fill="#E3E4D6" />}
      <Polyline points={pts} fill="none" stroke={col} strokeWidth={2} />
      {values.map((v, i) => <Circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 4 : 2.5} fill={col} />)}
    </Svg>
  )
}

export default function PatientRecord({
  patient,
  onMessage,
  onOpenCareTeam,
  onOpenLifestyle,
  onOpenScribe,
}: {
  patient: Patient
  onMessage: () => void
  onOpenCareTeam: () => void
  onOpenLifestyle: () => void
  onOpenScribe: () => void
}) {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const [tab, setTab] = useState<Tab>('story')
  const [loading, setLoading] = useState(true)
  const [labs, setLabs] = useState<Lab[]>([])
  const [notes, setNotes] = useState<any[]>([])
  const [supps, setSupps] = useState<any[]>([])
  const [records, setRecords] = useState<any[]>([])
  const [prof, setProf] = useState<any>({})
  const [period, setPeriod] = useState<'3' | '6' | 'all'>('all')

  useEffect(() => {
    let alive = true
    async function load() {
      setLoading(true)
      const [l, n, s, r, p] = await Promise.all([
        supabase.from('lab_values').select('*').eq('patient_id', patient.id).order('record_date', { ascending: true }),
        supabase.from('consultation_notes').select('*').eq('patient_id', patient.id).order('visit_date', { ascending: false }),
        supabase.from('supplements').select('*').eq('patient_id', patient.id),
        supabase.from('medical_records').select('*').eq('patient_id', patient.id).order('record_date', { ascending: false }).limit(10),
        supabase.from('profiles').select('*').eq('id', patient.id).maybeSingle(),
      ])
      if (!alive) return
      setLabs((l.data as any) || [])
      setNotes((n.data as any) || [])
      setSupps((s.data as any) || [])
      setRecords((r.data as any) || [])
      setProf((p.data as any) || {})
      setLoading(false)
    }
    load()
    return () => { alive = false }
  }, [patient.id])

  const groups = useMemo(() => {
    const m: Record<string, Lab[]> = {}
    const cutoff = period === 'all' ? 0 : Date.now() - Number(period) * 30 * 86400000
    for (const l of labs) {
      if (cutoff && new Date(l.record_date).getTime() < cutoff) continue
      ;(m[l.test_name] = m[l.test_name] || []).push(l)
    }
    return Object.entries(m)
      .map(([name, arr]) => ({ name, arr }))
      .sort((a, b) => Number(outOfRange(b.arr[b.arr.length - 1])) - Number(outOfRange(a.arr[a.arr.length - 1])) || b.arr.length - a.arr.length)
  }, [labs, period])

  const flaggedLatest = groups.filter((g) => outOfRange(g.arr[g.arr.length - 1]))
  const prescribed = supps.filter((x) => x.kind === 'medication')
  const supplements = supps.filter((x) => x.kind !== 'medication')
  const careTeam = useMemo(() => {
    const m: Record<string, { name: string; spec: string; last: string }> = {}
    for (const n of notes) {
      const name = n.doctor_name || ''
      if (!name) continue
      if (!m[name]) m[name] = { name, spec: n.doctor_specialty || '', last: n.visit_date || '' }
    }
    return Object.values(m)
  }, [notes])
  const conditions = Array.from(new Set(notes.map((n) => n.diagnosis).filter(Boolean))) as string[]
  const lastNote = notes[0]
  const activity = useMemo(() => {
    const out: { when: string; text: string }[] = []
    notes.slice(0, 4).forEach((n) => out.push({ when: n.visit_date || '', text: `Visit note${n.doctor_name ? ' by ' + n.doctor_name : ''}` }))
    records.slice(0, 4).forEach((r) => out.push({ when: r.record_date || '', text: `${patient.full_name.split(' ')[0]} shared ${r.title || 'a record'}` }))
    return out.filter((a) => a.when).sort((a, b) => (a.when < b.when ? 1 : -1)).slice(0, 6)
  }, [notes, records])

  const first = patient.full_name.split(' ')[0]

  /* ------------ sections ------------ */

  const Strip = (
    <View style={s.strip}>
      <View style={s.stripAvatar}><Text style={s.stripAvatarText}>{initialsOf(patient.full_name)}</Text></View>
      <View style={{ flex: 1, minWidth: 180 }}>
        <Text style={s.stripName}>{patient.full_name}</Text>
        <Text style={s.stripSub}>{[age(patient.date_of_birth), conditions[0]].filter(Boolean).join(', ')}</Text>
      </View>
      <View style={s.facts}>
        <Fact label="Date of birth" value={patient.date_of_birth ? fmt(patient.date_of_birth) : 'Not shared'} />
        <Fact label="City" value={patient.city || 'Not shared'} />
        <Fact label="Allergies" value={prof.allergies || 'None listed'} />
        <Fact label="Last shared" value={patient.last_record_date ? fmt(patient.last_record_date) : 'Nothing yet'} />
      </View>
      <TouchableOpacity style={s.msgBtn} onPress={onMessage}><Text style={s.msgBtnText}>Message</Text></TouchableOpacity>
    </View>
  )

  const Banner = flaggedLatest.length > 0 && (
    <View style={s.banner}>
      <Text style={s.bannerText} numberOfLines={2}>
        {flaggedLatest.length} result{flaggedLatest.length > 1 ? 's are' : ' is'} outside the lab range:{' '}
        <Text style={{ fontWeight: '700' }}>{flaggedLatest[0].name} {flaggedLatest[0].arr[flaggedLatest[0].arr.length - 1].value}{flaggedLatest[0].arr[flaggedLatest[0].arr.length - 1].unit ? ' ' + flaggedLatest[0].arr[flaggedLatest[0].arr.length - 1].unit : ''}</Text>
      </Text>
      <TouchableOpacity onPress={() => setTab('labs')}><Text style={s.bannerLink}>View results</Text></TouchableOpacity>
    </View>
  )

  const LabTiles = (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>Labs and trends</Text>
        <View style={s.seg}>
          {([['3', '3 months'], ['6', '6 months'], ['all', 'All time']] as const).map(([k, label]) => (
            <TouchableOpacity key={k} style={[s.segBtn, period === k && s.segOn]} onPress={() => setPeriod(k)}>
              <Text style={[s.segText, period === k && { color: '#fff' }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      {groups.length === 0 ? <Text style={s.empty}>No lab results shared yet.</Text> : (
        <View style={s.tileGrid}>
          {groups.slice(0, 4).map((g) => {
            const latest = g.arr[g.arr.length - 1]
            const firstV = g.arr[0]
            const bad = outOfRange(latest)
            const change = g.arr.length > 1 && firstV.value ? Math.round(((latest.value - firstV.value) / Math.abs(firstV.value)) * 100) : null
            return (
              <View key={g.name} style={s.labTile}>
                <View style={s.labTop}>
                  <Text style={s.labName}>{g.name}</Text>
                  <Text style={[s.labStatus, { color: bad ? TD : G }]}>{bad ? 'Above or below range' : 'In range'}</Text>
                </View>
                <Text style={s.labVal}>{latest.value} <Text style={s.labUnit}>{latest.unit || ''}</Text></Text>
                <View style={{ alignItems: 'center', marginVertical: 4 }}>
                  <Spark values={g.arr.map((x) => x.value)} low={latest.reference_low} high={latest.reference_high} bad={bad} />
                </View>
                <Text style={s.labFoot}>{rangeText(latest)}{change !== null ? `. ${change >= 0 ? 'Up' : 'Down'} ${Math.abs(change)}% since ${fmt(firstV.record_date)}` : ''}</Text>
              </View>
            )
          })}
        </View>
      )}
      <Text style={s.note}>The shaded band is the lab range printed on the report.</Text>
      {groups.length > 4 && <TouchableOpacity style={s.ghost} onPress={() => setTab('labs')}><Text style={s.ghostText}>Open all lab results</Text></TouchableOpacity>}
    </View>
  )

  const MedRow = ({ m }: { m: any }) => (
    <View style={s.medRow}>
      <Text style={s.medName}>{m.name}</Text>
      <Text style={s.medSub}>{[m.dosage, m.reason].filter(Boolean).join(', ') || 'No dose listed'}</Text>
      <View style={s.tag}><Text style={s.tagText}>{m.source === 'doctor' ? 'Prescribed' : 'Self added'}{m.created_at ? ', ' + fmt(m.created_at) : ''}</Text></View>
    </View>
  )

  const HistoryCard = (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>Medications, history and care team</Text>
        <TouchableOpacity style={s.ghostSm} onPress={() => setTab('meds')}><Text style={s.ghostText}>Open full list</Text></TouchableOpacity>
      </View>
      <View style={[s.cols3, !wide && { flexDirection: 'column' }]}>
        <View style={s.colBox}>
          <Text style={s.colHead}>History</Text>
          <KV k="Conditions" v={conditions.length ? conditions.join(', ') : 'None listed'} />
          <KV k="Allergies" v={prof.allergies || 'None listed'} />
          {!!prof.family_history && <KV k="Family history" v={String(prof.family_history)} />}
        </View>
        <View style={s.colBox}>
          <Text style={s.colHead}>Prescribed meds</Text>
          {prescribed.length === 0 && !lastNote?.medications_prescribed ? <Text style={s.empty}>None listed.</Text> : null}
          {prescribed.map((m) => <MedRow key={m.id} m={m} />)}
          {!!lastNote?.medications_prescribed && prescribed.length === 0 && (
            <View style={s.medRow}><Text style={s.medName}>{lastNote.medications_prescribed}</Text><View style={s.tag}><Text style={s.tagText}>From visit note, {fmt(lastNote.visit_date)}</Text></View></View>
          )}
        </View>
        <View style={s.colBox}>
          <Text style={s.colHead}>Supplements</Text>
          {supplements.length === 0 ? <Text style={s.empty}>None listed.</Text> : supplements.map((m) => <MedRow key={m.id} m={m} />)}
        </View>
      </View>
      <View style={[s.cols3, { marginTop: 10 }, !wide && { flexDirection: 'column' }]}>
        <View style={s.colBox}>
          <Text style={s.colHead}>Care team</Text>
          {careTeam.length === 0 ? <Text style={s.empty}>No doctors listed yet.</Text> : careTeam.map((c) => (
            <TouchableOpacity key={c.name} style={s.careRow} onPress={onOpenCareTeam}>
              <View style={s.careDot}><Text style={s.careDotText}>{initialsOf(c.name.replace(/^dr\.?\s+/i, ''))}</Text></View>
              <View style={{ flex: 1 }}><Text style={s.medName}>{c.name}</Text><Text style={s.medSub}>{c.spec}</Text></View>
            </TouchableOpacity>
          ))}
        </View>
        <View style={[s.colBox, { flex: 2 }]}>
          <Text style={s.colHead}>Last doctor's note</Text>
          {lastNote ? (
            <>
              <Text style={s.medName}>{lastNote.doctor_name || 'Doctor'}{lastNote.doctor_specialty ? ', ' + lastNote.doctor_specialty : ''}</Text>
              <Text style={s.medSub}>{fmt(lastNote.visit_date)}</Text>
              {!!lastNote.chief_complaint && <KV k="Reason" v={lastNote.chief_complaint} />}
              {!!lastNote.diagnosis && <KV k="Diagnosis" v={lastNote.diagnosis} />}
              {!!lastNote.next_steps && <KV k="Next steps" v={lastNote.next_steps} />}
            </>
          ) : <Text style={s.empty}>No doctor's notes yet.</Text>}
        </View>
      </View>
    </View>
  )

  const Activity = (
    <View style={s.sideCard}>
      <Text style={s.cardTitle}>Recent activity</Text>
      {activity.length === 0 ? <Text style={s.empty}>Nothing yet.</Text> : activity.map((a, i) => (
        <View key={i} style={s.actRow}>
          <View style={s.actDot} />
          <View style={{ flex: 1 }}><Text style={s.actDate}>{fmt(a.when)}</Text><Text style={s.actText}>{a.text}</Text></View>
        </View>
      ))}
    </View>
  )

  const Nav = wide ? (
    <View style={s.sideCard}>
      <Text style={s.navHead}>{first}'s record</Text>
      {TABS.map((t) => (
        <TouchableOpacity key={t.key} style={[s.navItem, tab === t.key && s.navItemOn]} onPress={() => (t.key === 'visit' ? onOpenScribe() : setTab(t.key))}>
          <Text style={[s.navText, tab === t.key && { color: TD }]}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  ) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }} contentContainerStyle={{ gap: 8 }}>
      {TABS.map((t) => (
        <TouchableOpacity key={t.key} style={[s.chip, tab === t.key && s.chipOn]} onPress={() => (t.key === 'visit' ? onOpenScribe() : setTab(t.key))}>
          <Text style={[s.chipText, tab === t.key && { color: '#fff' }]}>{t.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  )

  let body: React.ReactNode = null
  if (loading) body = <ActivityIndicator color={T} style={{ marginTop: 40 }} />
  else if (tab === 'story') {
    body = (
      <>
        <View style={s.quick}>
          <TouchableOpacity style={s.ghostPill} onPress={() => setTab('home')}><Text style={s.ghostText}>Home readings</Text></TouchableOpacity>
          <TouchableOpacity style={s.ghostPill} onPress={() => setTab('labs')}><Text style={s.ghostText}>Recent labs</Text></TouchableOpacity>
          <TouchableOpacity style={s.ghostPill} onPress={() => setTab('notes')}><Text style={s.ghostText}>Doctors' notes</Text></TouchableOpacity>
          <TouchableOpacity style={s.addNote} onPress={onOpenScribe}><Text style={s.addNoteText}>Add note</Text></TouchableOpacity>
        </View>
        {Banner}
        {LabTiles}
        <View style={s.card}>
          <Text style={s.cardTitle}>Home readings</Text>
          <Text style={s.empty}>Food, sleep and activity logs from {first}.</Text>
          <TouchableOpacity style={s.ghost} onPress={onOpenLifestyle}><Text style={s.ghostText}>Open logs</Text></TouchableOpacity>
        </View>
        {HistoryCard}
        {!wide && Activity}
      </>
    )
  } else if (tab === 'meds') {
    body = (
      <View style={s.card}>
        <Text style={s.cardTitle}>Medications and supplements</Text>
        <Text style={s.cardSub}>What {first} added or what a doctor prescribed.</Text>
        {supps.length === 0 && !lastNote?.medications_prescribed ? <Text style={s.empty}>Nothing listed yet.</Text> : null}
        {supps.map((m) => <MedRow key={m.id} m={m} />)}
        {notes.filter((n) => n.medications_prescribed).map((n) => (
          <View key={n.id} style={s.medRow}>
            <Text style={s.medName}>{n.medications_prescribed}</Text>
            <Text style={s.medSub}>{n.doctor_name || 'Doctor'}</Text>
            <View style={s.tag}><Text style={s.tagText}>Visit note, {fmt(n.visit_date)}</Text></View>
          </View>
        ))}
      </View>
    )
  } else if (tab === 'labs') {
    const byDate: Record<string, Lab[]> = {}
    labs.forEach((l) => { (byDate[l.record_date] = byDate[l.record_date] || []).push(l) })
    const dates = Object.keys(byDate).sort().reverse()
    body = (
      <View style={s.card}>
        <Text style={s.cardTitle}>Lab results</Text>
        <Text style={s.cardSub}>Shown against the lab range printed on each report.</Text>
        {dates.length === 0 ? <Text style={s.empty}>No lab results shared yet.</Text> : dates.map((d) => (
          <View key={d} style={{ marginTop: 10 }}>
            <Text style={s.dateHead}>{fmt(d)}</Text>
            {byDate[d].map((l) => (
              <View key={l.id} style={s.labLine}>
                <Text style={[s.medName, { flex: 1 }]}>{l.test_name}</Text>
                <Text style={[s.labLineVal, outOfRange(l) && { color: TD }]}>{l.value} {l.unit || ''}</Text>
                {outOfRange(l) && <View style={s.flagPill}><Text style={s.flagText}>Out of range</Text></View>}
              </View>
            ))}
          </View>
        ))}
      </View>
    )
  } else if (tab === 'home') {
    body = (
      <View style={s.card}>
        <Text style={s.cardTitle}>Home readings</Text>
        <Text style={s.cardSub}>Meals, sleep and workouts {first} logs between visits, shared with their consent.</Text>
        <TouchableOpacity style={[s.addNote, { alignSelf: 'flex-start', marginTop: 12 }]} onPress={onOpenLifestyle}><Text style={s.addNoteText}>Open {first}'s logs</Text></TouchableOpacity>
      </View>
    )
  } else if (tab === 'notes') {
    body = (
      <View style={s.card}>
        <View style={s.cardHead}>
          <Text style={s.cardTitle}>Doctors' notes</Text>
          <TouchableOpacity style={s.addNote} onPress={onOpenScribe}><Text style={s.addNoteText}>Add note</Text></TouchableOpacity>
        </View>
        {notes.length === 0 ? <Text style={s.empty}>No notes yet.</Text> : notes.map((n, i) => (
          <View key={n.id} style={[s.noteBox, i > 0 && { marginTop: 10 }]}>
            <Text style={s.medName}>{n.doctor_name || 'Doctor'}{n.doctor_specialty ? ', ' + n.doctor_specialty : ''}</Text>
            <Text style={s.medSub}>{fmt(n.visit_date)}</Text>
            {!!n.chief_complaint && <KV k="Reason" v={n.chief_complaint} />}
            {!!n.diagnosis && <KV k="Diagnosis" v={n.diagnosis} />}
            {!!n.next_steps && <KV k="Next steps" v={n.next_steps} />}
          </View>
        ))}
      </View>
    )
  } else if (tab === 'consent') {
    body = (
      <View style={s.card}>
        <Text style={s.cardTitle}>Sharing and consent</Text>
        <Text style={[s.cardSub, { fontSize: 13, lineHeight: 20 }]}>{first} owns this record and chooses what you can see. What you see here is what {first} shared with you. They can stop sharing at any time, and your access ends right away.</Text>
        <KV k="Last shared" v={patient.last_record_date ? fmt(patient.last_record_date) : 'Nothing yet'} />
        <KV k="Your access" v="View, add visit notes and message" />
      </View>
    )
  }

  return (
    <View>
      {Strip}
      {wide ? (
        <View style={s.layout}>
          <View style={s.leftCol}>{Nav}{Activity}</View>
          <View style={{ flex: 1 }}>{body}</View>
        </View>
      ) : (
        <>{Nav}{body}</>
      )}
    </View>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return <View style={s.fact}><Text style={s.factLabel}>{label}</Text><Text style={s.factVal} numberOfLines={1}>{value}</Text></View>
}
function KV({ k, v }: { k: string; v: string }) {
  return <View style={s.kv}><Text style={s.kvK}>{k}</Text><Text style={s.kvV}>{v}</Text></View>
}

const shadow = { shadowColor: '#503214', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 } as const

const s = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, backgroundColor: '#FBEEE3', borderWidth: 1, borderColor: '#F0D5BC', borderRadius: 20, padding: 14, marginBottom: 14 },
  stripAvatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#4F8A7B', alignItems: 'center', justifyContent: 'center' },
  stripAvatarText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  stripName: { fontSize: 17, color: INK, fontFamily: 'DMSans-Medium' },
  stripSub: { fontSize: 12, color: MU, marginTop: 1 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, flex: 2, minWidth: 200 },
  fact: { minWidth: 90 },
  factLabel: { fontSize: 11, color: MU },
  factVal: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium', marginTop: 1 },
  msgBtn: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3DDCF', borderRadius: 12, paddingHorizontal: 16, height: 38, justifyContent: 'center' },
  msgBtnText: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium' },

  layout: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  leftCol: { width: 230, gap: 14 },
  sideCard: { backgroundColor: '#fff', borderRadius: 20, padding: 14, marginBottom: 14, ...shadow },
  navHead: { fontSize: 11, color: MU, marginBottom: 8, marginLeft: 6 },
  navItem: { paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12 },
  navItemOn: { backgroundColor: TT },
  navText: { fontSize: 14, color: '#3E3F3A', fontFamily: 'DMSans-Medium' },
  chip: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: T },
  chipText: { fontSize: 13, color: '#3E3F3A', fontFamily: 'DMSans-Medium' },

  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end', marginBottom: 12 },
  ghostPill: { backgroundColor: '#FFF7EF', borderWidth: 1, borderColor: '#F0D5BC', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  ghostText: { fontSize: 12, color: TD, fontFamily: 'DMSans-Medium' },
  addNote: { backgroundColor: G, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 9 },
  addNoteText: { fontSize: 12, color: '#fff', fontFamily: 'DMSans-Medium' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: TT, borderWidth: 1, borderColor: '#F0D5BC', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 14 },
  bannerText: { flex: 1, fontSize: 13, color: TD },
  bannerLink: { fontSize: 13, color: TD, textDecorationLine: 'underline', fontFamily: 'DMSans-Medium' },

  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16, marginBottom: 14, ...shadow },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  cardTitle: { fontSize: 16, color: INK, fontFamily: 'DMSans-Medium' },
  cardSub: { fontSize: 12, color: MU, marginTop: 3, marginBottom: 6 },
  empty: { fontSize: 13, color: MU, lineHeight: 19, paddingVertical: 8 },
  note: { fontSize: 11, color: MU, marginTop: 8 },
  seg: { flexDirection: 'row', backgroundColor: BG, borderRadius: 12, padding: 3 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 9 },
  segOn: { backgroundColor: INK },
  segText: { fontSize: 12, color: MU, fontFamily: 'DMSans-Medium' },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  labTile: { flexGrow: 1, flexBasis: 230, backgroundColor: '#F7F4EC', borderRadius: 16, padding: 12 },
  labTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  labName: { fontSize: 12, color: MU },
  labStatus: { fontSize: 11, fontWeight: '700' },
  labVal: { fontSize: 22, color: INK, fontFamily: 'DMSans-Medium', marginTop: 2 },
  labUnit: { fontSize: 13, color: MU },
  labFoot: { fontSize: 11, color: MU, lineHeight: 16 },
  ghost: { alignSelf: 'flex-start', marginTop: 10, borderWidth: 1, borderColor: '#E3DDCF', backgroundColor: '#FAF8F3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  ghostSm: { borderWidth: 1, borderColor: '#E3DDCF', backgroundColor: '#FAF8F3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },

  cols3: { flexDirection: 'row', gap: 10, marginTop: 12 },
  colBox: { flex: 1, borderWidth: 1, borderColor: LN, borderRadius: 14, padding: 12 },
  colHead: { fontSize: 12, color: TD, fontFamily: 'DMSans-Medium', marginBottom: 8 },
  kv: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  kvK: { width: 90, fontSize: 12, color: MU },
  kvV: { flex: 1, fontSize: 13, color: INK, lineHeight: 18 },
  medRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: LN },
  medName: { fontSize: 14, color: INK, fontFamily: 'DMSans-Medium' },
  medSub: { fontSize: 12, color: MU, marginTop: 1 },
  tag: { alignSelf: 'flex-start', marginTop: 6, borderWidth: 1, borderColor: '#F0C9A5', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3 },
  tagText: { fontSize: 11, color: TD },
  careRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  careDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: G, alignItems: 'center', justifyContent: 'center' },
  careDotText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  actRow: { flexDirection: 'row', gap: 10, paddingVertical: 8 },
  actDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: T, marginTop: 5 },
  actDate: { fontSize: 11, color: MU },
  actText: { fontSize: 12, color: INK, marginTop: 1, lineHeight: 17 },
  dateHead: { fontSize: 12, color: TD, fontFamily: 'DMSans-Medium', marginBottom: 4 },
  labLine: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: LN },
  labLineVal: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium' },
  flagPill: { backgroundColor: TT, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  flagText: { fontSize: 11, color: TD, fontWeight: '700' },
  noteBox: { backgroundColor: '#F7F4EC', borderRadius: 14, padding: 12 },
})
