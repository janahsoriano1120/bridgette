import { useContext } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native'
import { EmbeddedCtx } from '../../lib/embedded'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'
import { FEATURES, PLAN_INFO, PLAN_ORDER, PER_FOOD_DAILY_CAP, PlanId, hasFeature } from '../../lib/plans'
import { usePlan, usePlanStore, useRealPlan } from '../../store/planStore'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#5B6650'
const TERRA = '#C4611A'

export default function PlanSandboxScreen({ onBack }: { onBack: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const real = useRealPlan()
  const active = usePlan()
  const override = usePlanStore((s) => s.override)
  const setOverride = usePlanStore((s) => s.setOverride)

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Plan sandbox</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        <View style={s.banner}>
          <Text style={s.bannerTitle}>For testing only</Text>
          <Text style={s.bannerBody}>Pick a plan to see how the app behaves on it. This changes this phone only. It does not change your billing or your account.</Text>
        </View>

        <Text style={s.section}>Switch plan</Text>
        <View style={s.card}>
          <Row label="My real plan" sub={PLAN_INFO[real].label + ' (' + PLAN_INFO[real].price + ')'} on={!override} onPress={() => setOverride(null)} />
          {PLAN_ORDER.map((p) => (
            <Row key={p} label={PLAN_INFO[p].label} sub={PLAN_INFO[p].price + '. ' + PLAN_INFO[p].blurb} on={override === p} onPress={() => setOverride(p)} />
          ))}
        </View>

        <Text style={s.section}>{'On ' + PLAN_INFO[active].label + (override ? ' (sandbox)' : '')}</Text>
        <View style={s.card}>
          {FEATURES.map((f, i) => {
            const yes = hasFeature(active, f.key)
            return (
              <View key={f.key} style={[s.feat, i > 0 && s.divider]}>
                <View style={[s.dot, yes ? s.dotYes : s.dotNo]}>
                  {yes ? <Text style={s.dotTxt}>On</Text> : <Icon name="lock" size={13} color={MUTED} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.featLabel, !yes && { color: MUTED }]}>{f.label}</Text>
                  {f.note ? <Text style={s.featNote}>{f.key === 'per_food_ai' ? 'Up to ' + PER_FOOD_DAILY_CAP + ' meals a day.' : f.note}</Text> : null}
                  {!f.built ? <Text style={s.soon}>Not in the app yet</Text> : null}
                </View>
              </View>
            )
          })}
        </View>
        <Text style={s.foot}>Features marked "Not in the app yet" are defined for the plan but not built or enforced, so they will not change anything you see today.</Text>
      </ScrollView>
    </View>
  )
}

function Row({ label, sub, on, onPress }: { label: string; sub: string; on: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity style={[s.row, s.divider0]} onPress={onPress} activeOpacity={0.7} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowSub}>{sub}</Text>
      </View>
    </TouchableOpacity>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F4EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  banner: { backgroundColor: '#FBEBDD', borderRadius: 16, padding: 16, marginTop: 6 },
  bannerTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#9A4A12' },
  bannerBody: { fontSize: 13, color: '#6B4A2A', lineHeight: 19, marginTop: 4 },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 22, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: 'rgba(255,255,255,0.78)', borderRadius: 16, borderWidth: 1.5, borderColor: 'rgba(47,74,30,0.35)', paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: 'rgba(47,74,30,0.10)' },
  divider0: {},
  divider: { borderTopWidth: 1, borderTopColor: 'rgba(47,74,30,0.10)' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(47,74,30,0.4)', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: GREEN },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: GREEN },
  rowLabel: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  rowSub: { fontSize: 12, color: MUTED, lineHeight: 17, marginTop: 2 },
  feat: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  dot: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  dotYes: { backgroundColor: GREEN },
  dotNo: { backgroundColor: '#ECEAE2' },
  dotTxt: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  featLabel: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  featNote: { fontSize: 12, color: MUTED, marginTop: 2, lineHeight: 17 },
  soon: { fontSize: 11, fontFamily: 'DMSans-Bold', color: TERRA, marginTop: 3 },
  foot: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 12, marginLeft: 4 },
})
