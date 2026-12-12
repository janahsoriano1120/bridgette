import { useContext, useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native'
import { EmbeddedCtx } from '../../lib/embedded'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { ActivityEvent } from '../../lib/activityLog'
import { prettyDate } from '../../lib/kidsSchedule'
import { to12 } from '../../lib/kidMeds'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'
const RED = '#B8442E'
const PAGE = 40

const LABELS: Record<string, string> = { dose: 'Doses', medicine: 'Medicines and supplements', vaccine: 'Vaccines', document: 'Documents', child: 'Children', share: 'Sharing' }

function dayKey(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function ActivityLogScreen({ onBack }: { onBack: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((st) => st.session)?.user.id
  const [rows, setRows] = useState<ActivityEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(true)
  const [missing, setMissing] = useState(false)

  async function load(from: number) {
    if (!userId) return
    const { data, error } = await supabase.from('activity_events').select('*').eq('user_id', userId).order('created_at', { ascending: false }).range(from, from + PAGE - 1)
    if (error) { setMissing(true); setLoading(false); return }
    const list = (data as ActivityEvent[]) || []
    setRows((cur) => (from === 0 ? list : [...cur, ...list]))
    setMore(list.length === PAGE)
    setLoading(false)
  }
  useEffect(() => { load(0) }, [userId])

  const today = dayKey(new Date())
  const yest = dayKey(new Date(Date.now() - 86400000))
  const groups: { key: string; label: string; items: ActivityEvent[] }[] = []
  for (const r of rows) {
    const d = new Date(r.created_at)
    const k = dayKey(d)
    let g = groups.find((x) => x.key === k)
    if (!g) { g = { key: k, label: k === today ? 'Today' : k === yest ? 'Yesterday' : prettyDate(d), items: [] }; groups.push(g) }
    g.items.push(r)
  }

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Activity log</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        <Text style={s.lead}>A permanent, dated record of what was logged in your account, newest first. It cannot be edited or deleted from here, so it stays a reliable history.</Text>
        {loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} /> : missing ? (
          <View style={s.block}><Text style={s.empty}>The activity log is not set up yet. Run the new SQL for the activity log in Supabase, then reopen this page.</Text></View>
        ) : !rows.length ? (
          <View style={s.block}><Text style={s.empty}>Nothing here yet. Doses ticked off, medicines, vaccines and documents will show up as you log them.</Text></View>
        ) : (
          <>
            {groups.map((g) => (
              <View key={g.key}>
                <Text style={s.head}>{g.label}</Text>
                <View style={s.block}>
                  {g.items.map((r, i) => (
                    <View key={r.id} style={[s.row, i > 0 && s.divider]}>
                      <View style={[s.mark, r.action === 'removed' || r.action === 'unmarked' ? { backgroundColor: '#F6E4DE' } : null]}>
                        <Icon name={r.action === 'removed' || r.action === 'unmarked' ? 'delete' : 'ok'} size={14} color={r.action === 'removed' || r.action === 'unmarked' ? RED : GREEN} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.name}>{r.title}</Text>
                        <Text style={s.sub}>{[r.kid_name, LABELS[r.category] || r.category, r.detail].filter(Boolean).join('  |  ')}</Text>
                      </View>
                      <Text style={s.time}>{to12(`${String(new Date(r.created_at).getHours()).padStart(2, '0')}:${String(new Date(r.created_at).getMinutes()).padStart(2, '0')}`)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
            {more && <TouchableOpacity style={s.moreBtn} onPress={() => load(rows.length)} accessibilityRole="button"><Text style={s.moreTxt}>Show earlier days</Text></TouchableOpacity>}
          </>
        )}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 54, paddingBottom: 8 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: LINE },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  lead: { fontSize: 14, lineHeight: 20, color: MUTED, marginBottom: 4, marginHorizontal: 4 },
  head: { fontSize: 14, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, overflow: 'hidden', marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEE9DE' },
  mark: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  sub: { fontSize: 13, color: MUTED, marginTop: 1 },
  time: { fontSize: 12, color: MUTED },
  empty: { fontSize: 14, lineHeight: 20, color: MUTED, padding: 16 },
  moreBtn: { alignSelf: 'center', marginTop: 16, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE },
  moreTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
})
