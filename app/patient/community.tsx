import { useContext } from 'react'
import { EmbeddedCtx } from '../../lib/embedded'
import { useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#5B6650'

const TEASERS: { icon: any; title: string; body: string }[] = [
  { icon: 'doctor', title: 'Health Talks', body: 'Live and recorded talks with Filipino doctors, in Taglish, on the things families actually ask about.' },
  { icon: 'careteam', title: 'Groups', body: 'Small groups for people who share the same journey, like diabetes, PCOS or caring for a parent. You choose what you share.' },
  { icon: 'message', title: 'Ask a doctor', body: 'Send a general question and read answers from Bridgette partner doctors. General information only, not a consultation.' },
]

export default function CommunityScreen({ onBack }: { onBack: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const session = useAuthStore((s) => s.session)
  const userId = session?.user.id
  const [joined, setJoined] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    async function load() {
      if (!userId) return
      const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (alive && (data as any)?.settings?.community_waitlist) setJoined(true)
    }
    load()
    return () => { alive = false }
  }, [userId])

  async function notifyMe() {
    if (!userId || busy) return
    setBusy(true)
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
    const current = ((data as any)?.settings || {}) as Record<string, any>
    const { error } = await supabase.from('profiles').update({ settings: { ...current, community_waitlist: true } }).eq('id', userId)
    setBusy(false)
    if (error) { Alert.alert('Could not save', 'Please try again in a moment.'); return }
    setJoined(true)
  }

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="back" size={20} color={GREEN} />
        </TouchableOpacity>
        <Text style={s.title}>Community</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.soon}><Text style={s.soonText}>Coming soon</Text></View>
          <Text style={s.heroTitle}>You are not doing this alone</Text>
          <Text style={s.heroBody}>Community is where Bridgette members and doctors learn from each other. We are building it carefully so your health story stays yours.</Text>
          <TouchableOpacity style={[s.cta, joined && s.ctaDone]} onPress={notifyMe} disabled={joined || busy}>
            <Text style={[s.ctaText, joined && { color: GREEN }]}>{joined ? 'You are on the list' : 'Notify me when it opens'}</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.section}>What is coming</Text>
        {TEASERS.map((t) => (
          <View key={t.title} style={s.card}>
            <View style={s.tile}><Icon name={t.icon} size={20} color={GREEN} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.cardTitle}>{t.title}</Text>
              <Text style={s.cardBody}>{t.body}</Text>
            </View>
          </View>
        ))}
        <Text style={s.note}>Your health data is never visible in Community unless you choose to share it.</Text>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F4EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  hero: { backgroundColor: GREEN, borderRadius: 20, padding: 20, marginTop: 6 },
  soon: { alignSelf: 'flex-start', backgroundColor: '#C4611A', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 12 },
  soonText: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  heroTitle: { fontSize: 22, fontFamily: 'DMSans-Medium', color: '#FFFFFF', lineHeight: 28 },
  heroBody: { fontSize: 14, color: 'rgba(255,255,255,0.85)', lineHeight: 21, marginTop: 8 },
  cta: { marginTop: 16, height: 48, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  ctaDone: { backgroundColor: '#EEF3E6' },
  ctaText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 22, marginBottom: 8, marginLeft: 4 },
  card: { flexDirection: 'row', gap: 14, backgroundColor: 'rgba(255,255,255,0.78)', borderRadius: 16, borderWidth: 1.5, borderColor: 'rgba(47,74,30,0.35)', padding: 16, marginBottom: 12 },
  tile: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK },
  cardBody: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 3 },
  note: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 4, marginHorizontal: 4 },
})
