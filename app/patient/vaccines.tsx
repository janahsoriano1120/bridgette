import { useContext, useEffect, useMemo, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, ActivityIndicator, Platform, Modal, KeyboardAvoidingView } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { EmbeddedCtx } from '../../lib/embedded'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { tick } from '../../lib/haptics'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'

// Common vaccines in the Philippines. Names only, the user picks or types their own.
const COMMON = ['BCG', 'Hepatitis B', 'Pentavalent', 'Polio (OPV/IPV)', 'PCV (pneumococcal)', 'Rotavirus', 'MMR', 'Varicella', 'Hepatitis A', 'HPV', 'Influenza (flu)', 'COVID-19', 'Tdap / Td', 'Typhoid', 'Rabies', 'Shingles', 'Meningococcal', 'Yellow fever']

type Vax = {
  id: string
  vaccine_name: string
  dose_label: string | null
  given_on: string | null
  next_due_on: string | null
  facility: string | null
  administered_by: string | null
  lot_number: string | null
  notes: string | null
  source: string
}

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
// Parse YYYY-MM-DD by hand so it is safe on Hermes.
function parse(s: string | null): Date | null {
  if (!s) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3])
}
function pretty(s: string | null) {
  const d = parse(s)
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
}
function daysUntil(s: string | null) {
  const d = parse(s)
  if (!d) return null
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.round((d.getTime() - t.getTime()) / 86400000)
}

export default function VaccinesScreen({ onBack }: { onBack: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((s) => s.session)?.user.id
  const [rows, setRows] = useState<Vax[]>([])
  const [loading, setLoading] = useState(true)
  const [missingTable, setMissingTable] = useState(false)

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Vax | null>(null)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [dose, setDose] = useState('')
  const [given, setGiven] = useState<Date | null>(null)
  const [due, setDue] = useState<Date | null>(null)
  const [facility, setFacility] = useState('')
  const [by, setBy] = useState('')
  const [lot, setLot] = useState('')
  const [notes, setNotes] = useState('')
  const [picker, setPicker] = useState<'given' | 'due' | null>(null)

  useEffect(() => { load() }, [userId])

  async function load() {
    if (!userId) return
    const { data, error } = await supabase.from('vaccinations').select('*').eq('patient_id', userId).order('given_on', { ascending: false, nullsFirst: false })
    if (error) { setMissingTable(true); setLoading(false); return }
    setMissingTable(false)
    setRows((data as Vax[]) || [])
    setLoading(false)
  }

  function openAdd(prefill?: string) {
    setEditing(null); setName(prefill || ''); setDose(''); setGiven(new Date()); setDue(null)
    setFacility(''); setBy(''); setLot(''); setNotes(''); setPicker(null); setShowForm(true)
  }
  function openEdit(v: Vax) {
    setEditing(v); setName(v.vaccine_name); setDose(v.dose_label || ''); setGiven(parse(v.given_on)); setDue(parse(v.next_due_on))
    setFacility(v.facility || ''); setBy(v.administered_by || ''); setLot(v.lot_number || ''); setNotes(v.notes || ''); setPicker(null); setShowForm(true)
  }

  async function save() {
    if (!userId) return
    if (!name.trim()) { Alert.alert('Add a vaccine name', 'Pick one from the list or type it in.'); return }
    setSaving(true)
    const payload = {
      patient_id: userId,
      vaccine_name: name.trim(),
      dose_label: dose.trim() || null,
      given_on: given ? iso(given) : null,
      next_due_on: due ? iso(due) : null,
      facility: facility.trim() || null,
      administered_by: by.trim() || null,
      lot_number: lot.trim() || null,
      notes: notes.trim() || null,
    }
    const { error } = editing
      ? await supabase.from('vaccinations').update(payload).eq('id', editing.id)
      : await supabase.from('vaccinations').insert(payload)
    setSaving(false)
    if (error) { Alert.alert('Could not save', 'Please try again in a moment.'); return }
    setShowForm(false)
    load()
  }

  function remove(v: Vax) {
    Alert.alert('Delete this record?', `${v.vaccine_name}${v.dose_label ? ', ' + v.dose_label : ''} will be removed from your list.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await supabase.from('vaccinations').delete().eq('id', v.id); setShowForm(false); load() } },
    ])
  }

  const upcoming = useMemo(() => rows.filter((r) => r.next_due_on).map((r) => ({ r, d: daysUntil(r.next_due_on) as number })).filter((x) => x.d !== null).sort((a, b) => a.d - b.d), [rows])
  const given_ = rows.filter((r) => r.given_on)

  function dueLabel(d: number) {
    if (d < 0) return `Overdue by ${-d} day${-d === 1 ? '' : 's'}`
    if (d === 0) return 'Due today'
    if (d <= 30) return `Due in ${d} day${d === 1 ? '' : 's'}`
    return `Due ${pretty(upcoming.find((u) => u.d === d)?.r.next_due_on || null)}`
  }

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Vaccines</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 90 }} showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />
        ) : missingTable ? (
          <View style={s.card}><Text style={s.cardTitle}>One setup step left</Text><Text style={s.cardBody}>Run supabase/vaccinations.sql in the Supabase SQL editor, then reopen this page.</Text></View>
        ) : rows.length === 0 ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}><Icon name="vaccine" size={26} color={GREEN} /></View>
            <Text style={s.emptyTitle}>Keep every vaccine in one place</Text>
            <Text style={s.emptyBody}>Add shots from your own vaccination card or your baby's immunization booklet, with the date and when the next one is due.</Text>
            <TouchableOpacity style={s.primary} onPress={() => openAdd()} accessibilityRole="button"><Text style={s.primaryText}>Add a vaccine</Text></TouchableOpacity>
            <Text style={s.quick}>Quick add</Text>
            <View style={s.chipRow}>
              {['Influenza (flu)', 'COVID-19', 'Hepatitis B', 'HPV'].map((c) => (
                <TouchableOpacity key={c} style={s.chip} onPress={() => { tick(); openAdd(c) }}><Text style={s.chipText}>{c}</Text></TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          <>
            {upcoming.length > 0 && (
              <>
                <Text style={s.section}>Coming up</Text>
                <View style={s.block}>
                  {upcoming.map(({ r, d }, i) => (
                    <TouchableOpacity key={r.id} style={[s.row, i > 0 && s.divider]} onPress={() => openEdit(r)}>
                      <View style={[s.tile, d < 0 && { backgroundColor: '#FBEBDD' }]}><Icon name="bell" size={18} color={d < 0 ? '#C4611A' : GREEN} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.rowTitle}>{r.vaccine_name}{r.dose_label ? `, ${r.dose_label}` : ''}</Text>
                        <Text style={[s.rowSub, d < 0 && { color: '#C4611A' }]}>{dueLabel(d)}</Text>
                      </View>
                      <Icon name="forward" size={18} color="#B8AE9E" />
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={s.note}>Ask your doctor which vaccines and dates are right for you. Dates here come from you or your doctor.</Text>
              </>
            )}

            <Text style={s.section}>Given</Text>
            <View style={s.block}>
              {given_.map((r, i) => (
                <TouchableOpacity key={r.id} style={[s.row, i > 0 && s.divider]} onPress={() => openEdit(r)}>
                  <View style={s.tile}><Icon name="vaccine" size={18} color={GREEN} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowTitle}>{r.vaccine_name}{r.dose_label ? `, ${r.dose_label}` : ''}</Text>
                    <Text style={s.rowSub} numberOfLines={1}>{pretty(r.given_on)}{r.facility ? `, ${r.facility}` : ''}</Text>
                  </View>
                  <Icon name="forward" size={18} color="#B8AE9E" />
                </TouchableOpacity>
              ))}
              {given_.length === 0 && <Text style={[s.rowSub, { padding: 16 }]}>No given dates yet.</Text>}
            </View>
          </>
        )}
      </ScrollView>

      {!loading && !missingTable && rows.length > 0 && (
        <TouchableOpacity style={s.fab} onPress={() => openAdd()} accessibilityRole="button" accessibilityLabel="Add a vaccine"><Icon name="add" size={24} color="#FFFFFF" /></TouchableOpacity>
      )}

      <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.sheet}>
            <View style={s.handle} />
            <View style={s.sheetHeader}>
              <Text style={s.sheetTitle}>{editing ? 'Edit vaccine' : 'Add a vaccine'}</Text>
              <TouchableOpacity onPress={() => setShowForm(false)} style={{ padding: 6 }} accessibilityLabel="Close"><Icon name="close" size={20} color={MUTED} /></TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.label}>Vaccine</Text>
              <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Type a name or pick below" placeholderTextColor="#A89E90" />
              <View style={[s.chipRow, { marginTop: 10 }]}>
                {COMMON.map((c) => (
                  <TouchableOpacity key={c} style={[s.chip, name === c && s.chipOn]} onPress={() => { tick(); setName(c) }}><Text style={[s.chipText, name === c && { color: '#FFFFFF' }]}>{c}</Text></TouchableOpacity>
                ))}
              </View>

              <Text style={s.label}>Dose (optional)</Text>
              <TextInput style={s.input} value={dose} onChangeText={setDose} placeholder="e.g. Dose 2 of 3, Booster" placeholderTextColor="#A89E90" />

              <Text style={s.label}>Date given</Text>
              <TouchableOpacity style={s.field} onPress={() => setPicker(picker === 'given' ? null : 'given')}>
                <Text style={s.fieldVal}>{given ? pretty(iso(given)) : 'Not set'}</Text>
                <Text style={s.fieldHint}>{picker === 'given' ? 'Done' : 'Tap to change'}</Text>
              </TouchableOpacity>
              {picker === 'given' && (
                <DateTimePicker value={given || new Date()} mode="date" maximumDate={new Date()} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { if (Platform.OS === 'android') setPicker(null); if (d) setGiven(d) }} />
              )}

              <Text style={s.label}>Next dose due (optional)</Text>
              <TouchableOpacity style={s.field} onPress={() => setPicker(picker === 'due' ? null : 'due')}>
                <Text style={s.fieldVal}>{due ? pretty(iso(due)) : 'Not set'}</Text>
                <Text style={s.fieldHint}>{picker === 'due' ? 'Done' : 'Tap to change'}</Text>
              </TouchableOpacity>
              {picker === 'due' && (
                <DateTimePicker value={due || new Date()} mode="date" minimumDate={new Date(2000, 0, 1)} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { if (Platform.OS === 'android') setPicker(null); if (d) setDue(d) }} />
              )}
              {due && <TouchableOpacity onPress={() => setDue(null)}><Text style={s.clear}>Clear due date</Text></TouchableOpacity>}

              <Text style={s.label}>Where it was given (optional)</Text>
              <TextInput style={s.input} value={facility} onChangeText={setFacility} placeholder="Clinic, hospital or health center" placeholderTextColor="#A89E90" />
              <Text style={s.label}>Given by (optional)</Text>
              <TextInput style={s.input} value={by} onChangeText={setBy} placeholder="Doctor or nurse" placeholderTextColor="#A89E90" />
              <Text style={s.label}>Lot number (optional)</Text>
              <TextInput style={s.input} value={lot} onChangeText={setLot} placeholder="From the card" placeholderTextColor="#A89E90" autoCapitalize="characters" />
              <Text style={s.label}>Notes (optional)</Text>
              <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} value={notes} onChangeText={setNotes} multiline placeholderTextColor="#A89E90" />

              <View style={s.actions}>
                {editing ? (
                  <TouchableOpacity style={s.cancel} onPress={() => remove(editing)}><Text style={[s.cancelText, { color: '#C8524A' }]}>Delete</Text></TouchableOpacity>
                ) : (
                  <TouchableOpacity style={s.cancel} onPress={() => setShowForm(false)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
                )}
                <TouchableOpacity style={s.save} onPress={save} disabled={saving}>
                  {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveText}>{editing ? 'Save' : 'Add vaccine'}</Text>}
                </TouchableOpacity>
              </View>
              <View style={{ height: 16 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEE9DE' },
  tile: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  rowSub: { fontSize: 13, color: MUTED, marginTop: 2 },
  note: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 8, marginHorizontal: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 18 },
  cardTitle: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK },
  cardBody: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 4 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: LINE, padding: 22, alignItems: 'center', marginTop: 6 },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK, textAlign: 'center' },
  emptyBody: { fontSize: 14, color: MUTED, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  primary: { marginTop: 18, height: 48, borderRadius: 14, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  primaryText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  quick: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5DFD3' },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED },
  fab: { position: 'absolute', right: 20, bottom: 28, width: 56, height: 56, borderRadius: 28, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#F5F2EC', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 10, maxHeight: '90%' },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#D8D0C2', alignSelf: 'center', marginBottom: 10 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  label: { fontSize: 11, fontFamily: 'DMSans-Bold', letterSpacing: 1, textTransform: 'uppercase', color: MUTED, marginBottom: 8, marginTop: 16 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, padding: 13, fontSize: 15, color: INK },
  field: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, padding: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldVal: { fontSize: 15, color: INK },
  fieldHint: { fontSize: 12, color: GREEN, fontFamily: 'DMSans-Medium' },
  clear: { fontSize: 12, color: MUTED, marginTop: 8, textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
  cancel: { flex: 1, padding: 14, borderRadius: 10, alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5DFD3' },
  cancelText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: MUTED },
  save: { flex: 2, backgroundColor: GREEN, padding: 14, borderRadius: 10, alignItems: 'center' },
  saveText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#fff' },
})
