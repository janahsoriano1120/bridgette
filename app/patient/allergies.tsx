import { useContext, useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert } from 'react-native'
import { EmbeddedCtx } from '../../lib/embedded'
import { useAuthStore } from '../../store/authStore'
import { tick } from '../../lib/haptics'
import { COMMON_ALLERGENS, COMMON_MEDS, loadAllergies, saveAllergies, loadMedAllergies, saveMedAllergies } from '../../lib/allergies'
import { checkDrug, suggestDrugs } from '../../lib/drugNames'
import { confirmIdentity } from '../../lib/confirmIdentity'
import Icon from '../../components/Icon'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'
const RED = '#C8524A'
const ALLERGY = '#B8442E'

type Tab = 'food' | 'medicine'

export default function AllergiesScreen({ onBack }: { onBack: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((st) => st.session)?.user.id
  const [tab, setTab] = useState<Tab>('food')
  const [food, setFood] = useState<string[]>([])
  const [meds, setMeds] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  const [text, setText] = useState('')
  const [status, setStatus] = useState<'' | 'saving' | 'saved'>('')

  useEffect(() => {
    let alive = true
    if (userId) Promise.all([loadAllergies(userId), loadMedAllergies(userId)]).then(([a, m]) => { if (alive) { setFood(a); setMeds(m); setLoaded(true) } }).catch(() => { if (alive) setLoaded(true) })
    return () => { alive = false }
  }, [userId])

  const isFood = tab === 'food'
  const list = isFood ? food : meds
  const common = isFood ? COMMON_ALLERGENS : COMMON_MEDS
  const labelOf = (k: string) => common.find((c) => c.key === k)?.label || k
  const left = common.filter((c) => !list.includes(c.key))
  const hints = isFood ? [] : suggestDrugs(text).filter((h) => !list.includes(h))

  // Every change saves right away, so there is no separate Save step.
  async function commit(next: string[]) {
    if (!userId) return
    const prev = list
    if (isFood) setFood(next); else setMeds(next)
    setStatus('saving')
    const err = isFood ? await saveAllergies(userId, next) : await saveMedAllergies(userId, next)
    if (err) {
      if (isFood) setFood(prev); else setMeds(prev)
      setStatus('')
      Alert.alert('Could not save', err)
      return
    }
    setStatus('saved')
  }

  function add(k: string) {
    const v = k.trim().toLowerCase()
    if (!v || list.includes(v)) { setText(''); return }
    tick(); setText(''); commit([...list, v])
  }

  function addTyped() {
    const v = text.trim().toLowerCase()
    if (!v) return
    if (isFood) { add(v); return }
    const fix = checkDrug(v)
    if ((fix.kind === 'close' || fix.kind === 'brand') && fix.name) {
      const msg = fix.kind === 'brand' ? `${v} is a brand name. The generic name is ${fix.name}.` : `Did you mean ${fix.name}?`
      Alert.alert('Check the spelling', msg, [
        { text: `Use ${fix.name}`, onPress: () => add(fix.name as string) },
        { text: 'Keep what I typed', onPress: () => add(v) },
      ])
      return
    }
    add(v)
  }

  function menu(k: string) {
    Alert.alert(labelOf(k), undefined, [
      { text: 'Remove from my list', style: 'destructive', onPress: async () => { const r = await confirmIdentity('Confirm it is you to remove an allergy'); if (!r.ok) { if (r.message) Alert.alert('Not removed', r.message); return } tick(); commit(list.filter((x) => x !== k)) } },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  return (
    <View style={s.root}>
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Allergies</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 340 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={s.tabs}>
          <TouchableOpacity style={[s.tabBtn, isFood && s.tabOn]} onPress={() => { tick(); setTab('food'); setText(''); setStatus('') }}><Text style={[s.tabTxt, isFood && s.tabTxtOn]}>Food</Text></TouchableOpacity>
          <TouchableOpacity style={[s.tabBtn, !isFood && s.tabOn]} onPress={() => { tick(); setTab('medicine'); setText(''); setStatus('') }}><Text style={[s.tabTxt, !isFood && s.tabTxtOn]}>Medicine</Text></TouchableOpacity>
        </View>
        <Text style={s.lead}>{isFood ? 'Label Reader warns you when a scanned product contains something on this list.' : 'Medicines that gave you a reaction. Your doctor can see this when you share your record.'}</Text>

        <View style={s.rowHead}>
          <Text style={s.section}>{isFood ? 'Your food allergies' : 'Your medicine allergies'}</Text>
          <Text style={s.status}>{status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : ''}</Text>
        </View>
        {!loaded ? null : list.length === 0 ? (
          <View style={s.empty}><Text style={s.emptyTxt}>{isFood ? 'None added yet. Add one below.' : 'None added yet. Add one below.'}</Text></View>
        ) : (
          <View style={s.card}>{list.map((k, i) => (
            <View key={k} style={[s.item, i > 0 && s.divider]}>
              <Text style={s.itemTxt}>{labelOf(k)}</Text>
              <TouchableOpacity style={s.dots} onPress={() => menu(k)} accessibilityRole="button" accessibilityLabel={`More options for ${labelOf(k)}`}>
                <View style={s.dot} /><View style={s.dot} /><View style={s.dot} />
              </TouchableOpacity>
            </View>
          ))}</View>
        )}

        <Text style={[s.section, { marginTop: 26 }]}>Add an allergy</Text>
        <View style={s.addRow}>
          <TextInput style={s.input} value={text} onChangeText={setText} placeholder={isFood ? 'For example: mango, chocolate' : 'Medicine name (generic)'} placeholderTextColor="#8A8C82" onSubmitEditing={addTyped} returnKeyType="done" autoCapitalize="none" />
          <TouchableOpacity style={s.addBtn} onPress={addTyped}><Text style={s.addTxt}>Add</Text></TouchableOpacity>
        </View>
        {hints.length > 0 && (
          <View style={[s.wrap, { marginTop: 10 }]}>
            {hints.map((h) => (<TouchableOpacity key={h} style={s.hint} onPress={() => add(h)}><Text style={s.hintTxt}>{h}</Text></TouchableOpacity>))}
          </View>
        )}
        {left.length > 0 && (
          <>
            <Text style={s.sub}>Or tap a common one</Text>
            <View style={s.wrap}>
              {left.map((c) => (<TouchableOpacity key={c.key} style={s.chip} onPress={() => add(c.key)}><Text style={s.chipTxt}>+ {c.label}</Text></TouchableOpacity>))}
            </View>
          </>
        )}
        <Text style={s.small}>{isFood ? 'Typed food items are matched against the ingredient list by name, so use the simple word printed on labels. ' : ''}Your lists are private to you. They are only shared with a provider when you choose to share your record.</Text>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 54, paddingBottom: 8 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: LINE },
  title: { fontSize: 18, fontFamily: 'DMSans-Bold', color: GREEN },
  tabs: { flexDirection: 'row', backgroundColor: '#EFE9DD', borderRadius: 16, padding: 4, marginTop: 4 },
  tabBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  tabOn: { backgroundColor: GREEN },
  tabTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: MUTED },
  tabTxtOn: { color: '#FFFFFF' },
  lead: { fontSize: 15, color: INK, lineHeight: 22, marginTop: 14 },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  section: { fontSize: 15, fontFamily: 'DMSans-Bold', color: INK },
  status: { fontSize: 13, color: GREEN, fontFamily: 'DMSans-Medium' },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: LINE, padding: 14 },
  emptyTxt: { fontSize: 15, color: MUTED },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 2 },
  itemTxt: { fontSize: 15, fontFamily: 'DMSans-Bold', color: ALLERGY, textTransform: 'capitalize' },
  dots: { width: 40, height: 40, marginRight: -10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: MUTED },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#EBC9C0' },
  divider: { borderTopWidth: 1, borderTopColor: '#F3E0DA' },
  removeTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: RED },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  addBtn: { paddingHorizontal: 18, borderRadius: 12, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  addTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  sub: { fontSize: 15, color: MUTED, marginTop: 18, marginBottom: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE },
  chipTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  hint: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: '#DCE6D3' },
  hintTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  small: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 22 },
})
