import { useContext, useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native'
import { EmbeddedCtx } from '../../lib/embedded'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { tick } from '../../lib/haptics'
import { Label, wholePack } from '../../lib/labelReader'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'

type Item = { id: string; product_name: string; label: Label | null; checked: boolean; created_at: string }

export default function GroceryScreen({ onBack, onScan, onOpenItem }: { onBack: () => void; onScan?: () => void; onOpenItem?: (label: Label) => void }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((st) => st.session)?.user.id
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => { load() }, [userId])

  async function load() {
    if (!userId) return
    const { data, error } = await supabase.from('grocery_items').select('*').eq('user_id', userId).order('created_at', { ascending: false })
    if (error) { setMissing(true); setLoading(false); return }
    setMissing(false); setItems((data as Item[]) || []); setLoading(false)
  }

  function menu(it: Item) {
    Alert.alert(it.product_name, undefined, [
      { text: 'Remove from list', style: 'destructive', onPress: async () => { tick(); setItems((all) => all.filter((x) => x.id !== it.id)); await supabase.from('grocery_items').delete().eq('id', it.id) } },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  function Row({ it, last }: { it: Item; last: boolean }) {
    const l = it.label
    const servings = l ? Math.max(1, Math.round(l.servings_per_container || 1)) : 1
    const lines = l ? wholePack(l, servings).filter((x) => ['sugar', 'sodium', 'satfat', 'kcal'].includes(x.key)) : []
    const expanded = open === it.id
    return (
      <View style={!last && s.divider}>
        <View style={s.row}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setOpen(expanded ? null : it.id)}>
            <Text style={s.name} numberOfLines={2}>{it.product_name}</Text>
            {l?.serving_size_text ? <Text style={s.sub} numberOfLines={1}>Serving: {l.serving_size_text}</Text> : null}
          </TouchableOpacity>
          <TouchableOpacity style={s.dots} onPress={() => menu(it)} accessibilityRole="button" accessibilityLabel={`More options for ${it.product_name}`}>
            <View style={s.dot} /><View style={s.dot} /><View style={s.dot} />
          </TouchableOpacity>
        </View>
        {expanded && (
          <View style={s.detail}>
            {lines.length ? lines.map((x) => (
              <Text key={x.key} style={s.detailLine}><Text style={s.detailKey}>{x.label} (whole pack): </Text>{x.amount}</Text>
            )) : <Text style={s.sub}>No label details saved.</Text>}
            {l && onOpenItem && (
              <TouchableOpacity style={s.viewBtn} onPress={() => onOpenItem(l)} accessibilityRole="button"><Text style={s.viewBtnText}>View full scan</Text></TouchableOpacity>
            )}
            {l && <Text style={s.small}>Saved from your scan. Based on {servings} serving{servings === 1 ? '' : 's'} in the pack.</Text>}
          </View>
        )}
      </View>
    )
  }

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Grocery List</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} /> : missing ? (
          <View style={s.card}><Text style={s.cardTitle}>One setup step left</Text><Text style={s.cardBody}>Run supabase/grocery_items.sql in the Supabase SQL editor, then reopen this page.</Text></View>
        ) : items.length === 0 ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}><Icon name="notes" size={26} color={GREEN} /></View>
            <Text style={s.emptyTitle}>Nothing in your cart yet</Text>
            <Text style={s.emptyBody}>Scan a product with Label Reader, then tap Add to cart. It shows up here.</Text>
            {onScan && <TouchableOpacity style={s.primary} onPress={onScan}><Text style={s.primaryText}>Scan a product</Text></TouchableOpacity>}
          </View>
        ) : (
          <>
            <Text style={s.section}>{items.length} {items.length === 1 ? 'item' : 'items'} in your cart</Text>
            <View style={s.block}>{items.map((it, i) => <Row key={it.id} it={it} last={i === items.length - 1} />)}</View>
            {onScan && <TouchableOpacity style={s.secondary} onPress={onScan}><Text style={s.secondaryText}>Scan another product</Text></TouchableOpacity>}
          </>
        )}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 14, marginBottom: 8, marginLeft: 4 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  clear: { fontSize: 12, color: GREEN, fontFamily: 'DMSans-Medium', marginBottom: 8, marginRight: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  divider: { borderBottomWidth: 1, borderBottomColor: '#EEE9DE' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  dots: { width: 40, height: 40, marginRight: -10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: MUTED },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: '#B8AE9E', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  boxOn: { backgroundColor: GREEN, borderColor: GREEN },
  name: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  nameDone: { textDecorationLine: 'line-through', color: '#8A8B80' },
  sub: { fontSize: 13, color: MUTED, marginTop: 2 },
  detail: { paddingHorizontal: 14, paddingBottom: 14 },
  viewBtn: { marginTop: 10, height: 42, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  viewBtnText: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  detailLine: { fontSize: 13, color: INK, lineHeight: 20 },
  detailKey: { fontFamily: 'DMSans-Medium' },
  small: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 6 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 18 },
  cardTitle: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK },
  cardBody: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 4 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: LINE, padding: 22, alignItems: 'center', marginTop: 6 },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  emptyBody: { fontSize: 14, color: MUTED, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  primary: { marginTop: 18, height: 48, borderRadius: 14, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' },
  primaryText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  secondary: { marginTop: 16, height: 48, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
})
