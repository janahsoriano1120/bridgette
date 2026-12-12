import { useState, useEffect, useContext } from 'react'
import { ChromeInsetCtx, pendingProfile } from '../lib/embedded'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput } from 'react-native'
import { supabase } from '../lib/supabase'
import Icon from './Icon'
import ChatThread from './ChatThread'
import { SampleList, SampleThread, Convo } from './SampleMessages'

type Doctor = { provider_id: string; provider_name: string }

function ago(iso?: string) {
  if (!iso) return ''
  const d = new Date(iso), n = new Date()
  if (d.toDateString() === n.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function DoctorMessages({
  patientId,
  myId,
  myRole,
  myName,
  accent = '#5C7340',
  headerTitle,
  onBack,
  onThreadActiveChange,
  plain,
  onOpenCareTeam,
}: {
  patientId: string
  myId: string
  myRole: 'patient' | 'caregiver'
  myName: string
  accent?: string
  headerTitle: string
  onBack: () => void
  onThreadActiveChange?: (active: boolean) => void
  plain?: boolean
  onOpenCareTeam?: () => void
}) {
  const inset = useContext(ChromeInsetCtx)
  const [doctors, setDoctors] = useState<Doctor[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Doctor | null>(null)
  const [sample, setSample] = useState<Convo | null>(null)
  const [liveConvos, setLiveConvos] = useState<Convo[]>([])
  const [liveSel, setLiveSel] = useState<Convo | null>(null)
  const [query, setQuery] = useState('')
  const useSample = !!plain && myRole === 'patient' && !loading && doctors.length === 0

  useEffect(() => { load() }, [patientId])

  useEffect(() => { onThreadActiveChange?.(!!selected || !!sample || !!liveSel) }, [selected, sample, liveSel])
  useEffect(() => () => { onThreadActiveChange?.(false) }, [])

  async function load() {
    setLoading(true)
    const { data } = await supabase.rpc('get_doctors_for_patient', { p_patient: patientId })
    const docs = (data as Doctor[]) || []
    setDoctors(docs)
    if (plain && docs.length) {
      const ids = docs.map((d) => d.provider_id)
      const [{ data: profs }, { data: msgs }] = await Promise.all([
        supabase.from('profiles').select('id, specialty').in('id', ids),
        supabase.from('messages').select('provider_id, body, sender_id, created_at').eq('patient_id', patientId).in('provider_id', ids).order('created_at', { ascending: false }).limit(100),
      ])
      let kidConvos: Convo[] = []
      try {
        const kr = await supabase.from('messages').select('provider_id, kid_id, kid_name, body, sender_id, created_at').eq('patient_id', patientId).not('kid_id', 'is', null).order('created_at', { ascending: false }).limit(200)
        const seen = new Set<string>()
        for (const m of ((kr.data as any[]) || [])) {
          const key = `${m.provider_id}|${m.kid_id}`
          if (seen.has(key)) continue
          seen.add(key)
          const d = docs.find((x) => x.provider_id === m.provider_id)
          if (!d) continue
          kidConvos.push({ id: key, name: d.provider_name, role: `For ${m.kid_name || 'your child'}`, when: ago(m.created_at), unread: false, messages: [{ id: 'last', mine: m.sender_id === myId, body: String(m.body || '').replace(/^\[[^\]]*\]\s*/, '') }] })
        }
      } catch {}
      setLiveConvos([...kidConvos, ...docs.map((d) => {
        const last = (msgs || []).find((m: any) => m.provider_id === d.provider_id) as any
        const spec = (profs || []).find((p: any) => p.id === d.provider_id) as any
        return { id: d.provider_id, name: d.provider_name, role: spec?.specialty || 'Doctor', when: ago(last?.created_at), unread: false, messages: last ? [{ id: 'last', mine: last.sender_id === myId, body: last.body }] : [] }
      })])
    }
    setLoading(false)
  }

  if (liveSel) {
    const others = liveConvos.filter((c) => c.id !== liveSel.id && !c.id.includes('|')).map((c) => ({ id: c.id, name: c.name, role: c.role }))
    const [pid, kidId] = liveSel.id.split('|')
    return <SampleThread key={liveSel.id} convo={liveSel} accent={accent} onBack={() => { setLiveSel(null); load() }} live={{ patientId, providerId: pid, myId, myRole, myName, others, ...(kidId ? { kidId, kidName: liveSel.role.replace(/^For /, '') } : {}) }} />
  }

  if (sample) {
    return <SampleThread convo={sample} accent={accent} onBack={() => setSample(null)} onOpenProfile={onOpenCareTeam ? (name) => { pendingProfile.name = name; onOpenCareTeam() } : undefined} />
  }

  if (selected) {
    return (
      <ChatThread
        patientId={patientId}
        providerId={selected.provider_id}
        myId={myId}
        myRole={myRole}
        myName={myName}
        accent={accent}
        title={selected.provider_name}
        onBack={() => setSelected(null)}
      />
    )
  }

  if (plain) {
    return (
      <View style={[styles.container, { backgroundColor: 'transparent' }]}>
        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: inset.top, paddingBottom: 40 + inset.bottom }}
        >
          <View style={styles.searchBar}>
            <Icon name="search" size={20} color="#4F5048" />
            <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder="Search doctors and messages" placeholderTextColor="#8A8B80" autoCorrect={false} returnKeyType="search" />
            {query.length > 0 && <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel="Clear search"><Icon name="close" size={18} color="#4F5048" /></TouchableOpacity>}
          </View>
          {loading ? (
            <ActivityIndicator color={accent} style={{ marginTop: 24 }} />
          ) : useSample ? (
            <SampleList accent={accent} onOpen={setSample} query={query} />
          ) : doctors.length > 0 ? (
            <SampleList accent={accent} onOpen={setLiveSel} query={query} convos={liveConvos} />
          ) : doctors.length === 0 ? (
            <View style={styles.block}>
              <View style={styles.emptyBody}>
                <View style={styles.emptyIcon}><Icon name="message" size={26} color={accent} /></View>
                <Text style={styles.emptyTitle}>No doctors connected yet</Text>
                <Text style={styles.emptyText}>Doctors you can message show up here once their chat is turned on.</Text>
              </View>
              {onOpenCareTeam && (
                <TouchableOpacity style={styles.emptyAction} onPress={onOpenCareTeam} accessibilityRole="button">
                  <Text style={[styles.emptyActionText, { color: accent }]}>Open your care team</Text>
                  <Icon name="forward" size={16} color={accent} />
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <View style={styles.block}>
              {doctors.map((d, i) => (
                <TouchableOpacity key={d.provider_id} style={[styles.blockRow, i > 0 && styles.blockDivider]} onPress={() => setSelected(d)}>
                  <View style={[styles.avatar, { backgroundColor: '#EBEFE3' }]}><Icon name="careteam" size={20} color={accent} /></View>
                  <Text style={styles.name}>{d.provider_name}</Text>
                  <Icon name="forward" size={18} color="#B8AE9E" />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}><Icon name="back" size={22} color="#383A33" /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{headerTitle}</Text>
          <Text style={styles.subtitle}>{myRole === 'caregiver' ? 'Messaging as a caregiver' : 'Message your care team'}</Text>
        </View>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={{ paddingBottom: 60 }}>
        {loading ? (
          <ActivityIndicator color={accent} style={{ marginTop: 24 }} />
        ) : doctors.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No doctors connected yet. A doctor appears here once they are added to the care team.</Text>
          </View>
        ) : (
          doctors.map((d) => (
            <TouchableOpacity key={d.provider_id} style={styles.row} onPress={() => setSelected(d)}>
              <View style={[styles.avatar, { backgroundColor: '#EBEFE3' }]}><Icon name="careteam" size={20} color={accent} /></View>
              <Text style={styles.name}>{d.provider_name}</Text>
              <Icon name="forward" size={18} color="#B8AE9E" />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E5DFD3', paddingTop: 60, paddingBottom: 16, paddingHorizontal: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'DMSans-Medium', fontSize: 20, color: '#383A33' },
  subtitle: { fontSize: 12, color: '#4F5048', marginTop: 2 },
  content: { flex: 1, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E5DFD3', padding: 14, marginBottom: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 15, color: '#383A33', fontFamily: 'DMSans-Medium' },
  emptyCard: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#E5DFD3', padding: 24, alignItems: 'center', marginTop: 10 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: '#DDD7CB', paddingHorizontal: 16, marginBottom: 14 },
  searchInput: { flex: 1, fontSize: 16, color: '#383A33', paddingVertical: 0 },
  plainHead: { paddingHorizontal: 4, paddingBottom: 14 },
  block: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#DDD7CB', backgroundColor: '#FFFFFF' },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  blockDivider: { borderTopWidth: 1, borderTopColor: '#DDD7CB' },
  emptyBody: { alignItems: 'center', paddingTop: 28, paddingBottom: 22, paddingHorizontal: 28 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#383A33', marginBottom: 6 },
  emptyAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 15, borderTopWidth: 2, borderTopColor: '#DDD7CB' },
  emptyActionText: { fontSize: 14, fontFamily: 'DMSans-Bold' },
  emptyText: { fontSize: 13, color: '#4F5048', textAlign: 'center', lineHeight: 19 },
})