import { useState, useEffect, useMemo, useCallback } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, TextInput, Alert, Modal, KeyboardAvoidingView, Platform } from 'react-native'
import { useAuthStore } from '../../store/authStore'
import { supabase } from '../../lib/supabase'
import { careTeamHistory } from './sharelink'
import MedicalRecordsScreen from './medicalrecords'

export type HubTab = 'all' | 'surgery' | 'records'

const INK = '#383A33'
const MUTED = '#4F5048'
const GREEN = '#5C7340'
const GREEN_TINT = '#EEF3E6'
const TERRA = '#C4611A'
const TERRA_TINT = '#FBEBDD'
const LINE = '#DDD7CB'
const CHIP = '#EFEBE2'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Surgery = { id: string; procedure: string; surgery_year: number; surgery_month: number | null; hospital: string | null; surgeon: string | null; notes: string | null }
type Kind = 'condition' | 'visit' | 'surgery' | 'record' | 'note'
type Item = { id: string; kind: Kind; ts: number; when: string; title: string; sub: string; doctor?: string; tag: string }
type Filter = 'all' | Kind

const FILTERS: [Filter, string][] = [['all', 'All'], ['condition', 'Conditions'], ['visit', 'Visits'], ['surgery', 'Surgery'], ['record', 'Records'], ['note', 'My notes']]

function when(ts: number, monthKnown = true) {
  if (!ts) return ''
  const d = new Date(ts)
  return monthKnown ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : String(d.getFullYear())
}

let lastFilter: any = 'all'

export default function MedicalHubScreen({ initialTab = 'all', onBack, onOpenTrends, onOpenCare, onTabChange }: { onTabChange?: (t: HubTab) => void; initialTab?: HubTab; onBack: () => void; onOpenTrends: () => void; onOpenCare: (doctorName: string) => void }) {
  const session = useAuthStore((s) => s.session)
  const [tab, setTab] = useState<HubTab>(initialTab)
  useEffect(() => { setTab(initialTab) }, [initialTab])
  const [filter, setFilterRaw] = useState<Filter>(lastFilter)
  const setFilter = (f: Filter) => { lastFilter = f; setFilterRaw(f) }
  const [loading, setLoading] = useState(true)
  const [surgeries, setSurgeries] = useState<Surgery[]>([])
  const [notes, setNotes] = useState<any[]>([])
  const [records, setRecords] = useState<any[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [condOpen, setCondOpen] = useState(false)
  const [cName, setCName] = useState('')
  const [cYear, setCYear] = useState('')
  const [cMonth, setCMonth] = useState<number | null>(null)
  const [cWho, setCWho] = useState('')
  const [cNote, setCNote] = useState('')
  const [fProc, setFProc] = useState('')
  const [fYear, setFYear] = useState('')
  const [fMonth, setFMonth] = useState<number | null>(null)
  const [fHosp, setFHosp] = useState('')
  const [fDoc, setFDoc] = useState('')
  const [fNote, setFNote] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const uid = session?.user.id
    if (!uid) { setLoading(false); return }
    const [s, n, r] = await Promise.all([
      supabase.from('surgeries').select('*').eq('patient_id', uid).order('surgery_year', { ascending: false }),
      supabase.from('consultation_notes').select('id, diagnosis, visit_date, doctor_name, facility_name, source').eq('patient_id', uid).order('visit_date', { ascending: false }),
      supabase.from('medical_records').select('id, lab_facility, record_date, title').eq('patient_id', uid).order('record_date', { ascending: false }),
    ])
    setSurgeries((s.data as Surgery[]) || [])
    setNotes(n.data || [])
    setRecords(r.data || [])
    setLoading(false)
  }, [session])
  useEffect(() => { load() }, [load])

  const items = useMemo<Item[]>(() => {
    const out: Item[] = []
    const ct = careTeamHistory()
    ct.conditions.forEach((c, i) => {
      const ts = new Date(Number(c.year) || 2000, 0, 1).getTime()
      out.push({ id: 'c' + i, kind: 'condition', ts, when: c.year, title: c.name, sub: [c.doctorStatus || (c.status === 'past' ? 'Past condition' : 'Current condition'), c.doctor ? 'from ' + c.doctor : ''].filter(Boolean).join(' · '), doctor: c.doctor, tag: c.status === 'past' ? 'Past' : 'Condition' })
    })
    ct.visits.forEach((v, i) => out.push({ id: 'v' + i, kind: 'visit', ts: v.ts, when: when(v.ts), title: v.title, sub: v.doctor + (v.diagnosis[0] ? ' · ' + v.diagnosis[0] : ''), doctor: v.doctor, tag: 'Visit' }))
    surgeries.forEach((s) => out.push({ id: 's' + s.id, kind: 'surgery', ts: new Date(s.surgery_year, (s.surgery_month || 1) - 1, 1).getTime(), when: s.surgery_month ? `${MONTHS[s.surgery_month - 1]} ${s.surgery_year}` : String(s.surgery_year), title: s.procedure, sub: [s.hospital, s.surgeon].filter(Boolean).join(' · ') || 'Surgery', tag: 'Surgery' }))
    records.forEach((r) => { const ts = Date.parse(r.record_date) || 0; out.push({ id: 'r' + r.id, kind: 'record', ts, when: ts ? when(ts) : '', title: r.title || r.lab_facility || 'Medical record', sub: r.lab_facility || 'Uploaded record', tag: 'Record' }) })
    notes.forEach((n) => { const ts = Date.parse(n.visit_date) || 0; out.push({ id: 'n' + n.id, kind: 'note', ts, when: ts ? when(ts) : '', title: n.diagnosis || 'Note', sub: [n.source === 'patient' ? 'Added by you' : 'From your doctor', n.doctor_name, n.facility_name].filter(Boolean).join(' · '), tag: 'My note' }) })
    return out.sort((a, b) => b.ts - a.ts)
  }, [surgeries, notes, records])

  const shown = filter === 'all' ? items : items.filter((i) => i.kind === filter)

  function resetForm() { setFProc(''); setFYear(''); setFMonth(null); setFHosp(''); setFDoc(''); setFNote('') }

  async function saveSurgery() {
    const uid = session?.user.id
    const year = parseInt(fYear, 10)
    if (!fProc.trim()) { Alert.alert('Add the procedure', 'For example: Appendectomy.'); return }
    if (!year || year < 1900 || year > new Date().getFullYear()) { Alert.alert('Add the year', 'Enter a 4-digit year, like 2019.'); return }
    if (!uid) return
    setSaving(true)
    const { error } = await supabase.from('surgeries').insert({ patient_id: uid, procedure: fProc.trim(), surgery_year: year, surgery_month: fMonth, hospital: fHosp.trim() || null, surgeon: fDoc.trim() || null, notes: fNote.trim() || null })
    setSaving(false)
    if (error) { Alert.alert('Could not save', String(error.message || '').includes('surgeries') ? 'Run the new SQL for surgeries in Supabase first.' : 'Please try again.'); return }
    setFormOpen(false); resetForm(); load()
  }

  async function saveCondition() {
    const uid = session?.user.id
    const year = parseInt(cYear, 10)
    if (!cName.trim()) { Alert.alert('Add the condition', 'For example: Hypertension.'); return }
    if (!year || year < 1900 || year > new Date().getFullYear()) { Alert.alert('Add the year', 'Enter a 4-digit year, like 2021.'); return }
    if (!uid) return
    setSaving(true)
    const mm = String(cMonth || 1).padStart(2, '0')
    const { error } = await supabase.from('consultation_notes').insert({ patient_id: uid, doctor_id: null, source: 'patient', doctor_name: cWho.trim() || null, chief_complaint: cName.trim(), diagnosis: cName.trim(), next_steps: cNote.trim() || 'No further notes added.', visit_date: `${year}-${mm}-01`, ai_validation_status: 'no_documents', is_emergency: false })
    setSaving(false)
    if (error) { Alert.alert('Could not save', 'Please try again.'); return }
    setCondOpen(false); setCName(''); setCYear(''); setCMonth(null); setCWho(''); setCNote(''); load()
  }

  function removeSurgery(s: Surgery) {
    Alert.alert('Remove this surgery?', s.procedure, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { await supabase.from('surgeries').delete().eq('id', s.id); load() } },
    ])
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={st.segWrap}>
        {([['all', 'All history'], ['surgery', 'Past surgery'], ['records', 'Medical records']] as [HubTab, string][]).map(([k, label]) => (
          <TouchableOpacity key={k} onPress={() => { setTab(k); onTabChange && onTabChange(k) }} style={[st.seg, tab === k && st.segOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
            <Text style={[st.segTxt, tab === k && st.segTxtOn]} numberOfLines={1}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'records' && <View style={{ flex: 1 }}><MedicalRecordsScreen onBack={onBack} onOpenTrends={onOpenTrends} /></View>}

      {tab === 'all' && (
        <ScrollView contentContainerStyle={st.body} showsVerticalScrollIndicator={false}>
          <Text style={st.intro}>Your conditions, visits, surgeries and records in one place. Diagnoses from your Care Team show up here automatically.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
            {FILTERS.map(([k, label]) => (
              <TouchableOpacity key={k} onPress={() => setFilter(k)} style={[st.chip, filter === k && st.chipOn]}>
                <Text style={[st.chipTxt, filter === k && st.chipTxtOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity style={st.addBtn} onPress={() => setCondOpen(true)} accessibilityRole="button">
            <Text style={st.addTxt}>+ Add a past condition</Text>
          </TouchableOpacity>
          {loading ? <ActivityIndicator style={{ marginTop: 30 }} color={GREEN} /> : shown.length === 0 ? (
            <Text style={st.empty}>Nothing here yet.</Text>
          ) : (
            <View style={st.block}>
              {shown.map((it, i) => (
                <View key={it.id} style={[st.row, i > 0 && st.rowDivider]}>
                  <View style={{ flex: 1 }}>
                    {!!it.when && <Text style={st.when}>{it.when}</Text>}
                    <Text style={[st.title, { marginTop: 2 }]}>{it.title}</Text>
                    {!!it.sub && <Text style={st.sub}>{it.sub}</Text>}
                  </View>
                  {!!it.doctor && (
                    <TouchableOpacity style={st.viewBtn} onPress={() => onOpenCare(it.doctor as string)} accessibilityRole="button" accessibilityLabel={'View ' + it.title}>
                      <Text style={st.viewTxt}>View</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {tab === 'surgery' && (
        <ScrollView contentContainerStyle={st.body} showsVerticalScrollIndicator={false}>
          <Text style={st.intro}>Operations and procedures you have had. Your doctors will ask, so keep it handy.</Text>
          <TouchableOpacity style={[st.addBtn, { marginTop: 12 }]} onPress={() => { resetForm(); setFormOpen(true) }} accessibilityRole="button">
            <Text style={st.addTxt}>+ Add a surgery</Text>
          </TouchableOpacity>
          {loading ? <ActivityIndicator style={{ marginTop: 30 }} color={GREEN} /> : surgeries.length === 0 ? (
            <Text style={st.empty}>No surgeries added yet.</Text>
          ) : surgeries.map((s) => (
            <View key={s.id} style={st.card}>
              <View style={st.rowTop}>
                <Text style={st.when}>{s.surgery_month ? `${MONTHS[s.surgery_month - 1]} ${s.surgery_year}` : s.surgery_year}</Text>
                <TouchableOpacity onPress={() => removeSurgery(s)} hitSlop={8}><Text style={st.remove}>Remove</Text></TouchableOpacity>
              </View>
              <Text style={st.title}>{s.procedure}</Text>
              {!!(s.hospital || s.surgeon) && <Text style={st.sub}>{[s.hospital, s.surgeon].filter(Boolean).join(' · ')}</Text>}
              {!!s.notes && <Text style={[st.sub, { marginTop: 6 }]}>{s.notes}</Text>}
            </View>
          ))}
        </ScrollView>
      )}

      <Modal visible={condOpen} transparent animationType="fade" onRequestClose={() => setCondOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.scrim}>
          <View style={st.modal}>
            <Text style={st.modalTitle}>Add a past condition</Text>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={st.lbl}>Condition</Text>
              <TextInput style={st.input} value={cName} onChangeText={setCName} placeholder="e.g. Hypertension" placeholderTextColor="#9AA48E" />
              <Text style={st.lbl}>Year</Text>
              <TextInput style={st.input} value={cYear} onChangeText={setCYear} placeholder="e.g. 2021" placeholderTextColor="#9AA48E" keyboardType="number-pad" maxLength={4} />
              <Text style={st.lbl}>Month <Text style={st.opt}>(optional)</Text></Text>
              <View style={st.months}>
                {MONTHS.map((m, i) => (
                  <TouchableOpacity key={m} onPress={() => setCMonth(cMonth === i + 1 ? null : i + 1)} style={[st.mChip, cMonth === i + 1 && st.chipOn]}>
                    <Text style={[st.chipTxt, cMonth === i + 1 && st.chipTxtOn]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={st.lbl}>Doctor or clinic <Text style={st.opt}>(optional)</Text></Text>
              <TextInput style={st.input} value={cWho} onChangeText={setCWho} placeholder="e.g. Dr. Santos, Makati Clinic" placeholderTextColor="#9AA48E" />
              <Text style={st.lbl}>Notes <Text style={st.opt}>(optional)</Text></Text>
              <TextInput style={[st.input, { height: 80, textAlignVertical: 'top' }]} value={cNote} onChangeText={setCNote} placeholder="Anything your doctors should know" placeholderTextColor="#9AA48E" multiline />
            </ScrollView>
            <View style={st.btnRow}>
              <TouchableOpacity style={st.btnGhost} onPress={() => setCondOpen(false)}><Text style={st.btnGhostTxt}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[st.btn, saving && { opacity: 0.6 }]} onPress={saveCondition} disabled={saving}><Text style={st.btnTxt}>{saving ? 'Saving...' : 'Save'}</Text></TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={formOpen} transparent animationType="fade" onRequestClose={() => setFormOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.scrim}>
          <View style={st.modal}>
            <Text style={st.modalTitle}>Add a surgery</Text>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={st.lbl}>Procedure</Text>
              <TextInput style={st.input} value={fProc} onChangeText={setFProc} placeholder="e.g. Appendectomy" placeholderTextColor="#9AA48E" />
              <Text style={st.lbl}>Year</Text>
              <TextInput style={st.input} value={fYear} onChangeText={setFYear} placeholder="e.g. 2019" placeholderTextColor="#9AA48E" keyboardType="number-pad" maxLength={4} />
              <Text style={st.lbl}>Month <Text style={st.opt}>(optional)</Text></Text>
              <View style={st.months}>
                {MONTHS.map((m, i) => (
                  <TouchableOpacity key={m} onPress={() => setFMonth(fMonth === i + 1 ? null : i + 1)} style={[st.mChip, fMonth === i + 1 && st.chipOn]}>
                    <Text style={[st.chipTxt, fMonth === i + 1 && st.chipTxtOn]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={st.lbl}>Hospital <Text style={st.opt}>(optional)</Text></Text>
              <TextInput style={st.input} value={fHosp} onChangeText={setFHosp} placeholder="e.g. St. Luke's BGC" placeholderTextColor="#9AA48E" />
              <Text style={st.lbl}>Surgeon <Text style={st.opt}>(optional)</Text></Text>
              <TextInput style={st.input} value={fDoc} onChangeText={setFDoc} placeholder="e.g. Dr. Santos" placeholderTextColor="#9AA48E" />
              <Text style={st.lbl}>Notes <Text style={st.opt}>(optional)</Text></Text>
              <TextInput style={[st.input, { height: 80, textAlignVertical: 'top' }]} value={fNote} onChangeText={setFNote} placeholder="Anything your doctors should know" placeholderTextColor="#9AA48E" multiline />
            </ScrollView>
            <View style={st.btnRow}>
              <TouchableOpacity style={st.btnGhost} onPress={() => setFormOpen(false)}><Text style={st.btnGhostTxt}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[st.btn, saving && { opacity: 0.6 }]} onPress={saveSurgery} disabled={saving}><Text style={st.btnTxt}>{saving ? 'Saving...' : 'Save'}</Text></TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

    </View>
  )
}

const st = StyleSheet.create({
  segWrap: { flexDirection: 'row', gap: 6, marginHorizontal: 16, marginTop: 8, marginBottom: 4, padding: 4, backgroundColor: CHIP, borderRadius: 14 },
  seg: { flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center' },
  segOn: { backgroundColor: '#FFFFFF' },
  segTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED },
  segTxtOn: { fontFamily: 'DMSans-Bold', color: INK },
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 120 },
  intro: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED, lineHeight: 19 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: CHIP },
  chipOn: { backgroundColor: GREEN },
  chipTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED },
  chipTxtOn: { color: '#FFFFFF' },
  addBtn: { borderWidth: 1.5, borderColor: GREEN, borderRadius: 14, paddingVertical: 12, alignItems: 'center', backgroundColor: '#FFFFFF', marginBottom: 12 },
  addTxt: { fontSize: 14, fontFamily: 'DMSans-Bold', color: GREEN },
  block: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: LINE },
  viewBtn: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: TERRA, alignItems: 'center', justifyContent: 'center' },
  viewTxt: { fontSize: 12, fontFamily: 'DMSans-Bold', color: TERRA },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 14, marginBottom: 10 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  tagTxt: { fontSize: 12, fontFamily: 'DMSans-Bold' },
  when: { fontSize: 12, fontFamily: 'DMSans-Medium', color: MUTED },
  title: { fontSize: 15, fontFamily: 'DMSans-Bold', color: INK, lineHeight: 21 },
  sub: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED, marginTop: 3, lineHeight: 19 },
  link: { fontSize: 12, fontFamily: 'DMSans-Bold', color: TERRA, marginTop: 8 },
  remove: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#C8524A' },
  empty: { fontSize: 14, fontFamily: 'DMSans-Medium', color: MUTED, textAlign: 'center', marginTop: 30 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 18, fontFamily: 'DMSans-Bold', color: INK, marginBottom: 6 },
  lbl: { fontSize: 13, fontFamily: 'DMSans-Bold', color: INK, marginTop: 12, marginBottom: 6 },
  opt: { fontFamily: 'DMSans-Medium', color: MUTED },
  input: { borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, fontFamily: 'DMSans-Medium', color: INK, backgroundColor: '#FBFAF6' },
  months: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, backgroundColor: CHIP },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btn: { flex: 1, backgroundColor: GREEN, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  btnTxt: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  btnGhost: { flex: 1, borderWidth: 1.5, borderColor: LINE, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  btnGhostTxt: { fontSize: 15, fontFamily: 'DMSans-Bold', color: MUTED },
})
