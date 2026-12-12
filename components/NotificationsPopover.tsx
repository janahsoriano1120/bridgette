import { useEffect } from 'react'
import { tick } from '../lib/haptics'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native'
import Icon from './Icon'
import { MOCK_NOTIFICATIONS, NOTIFICATION_ICONS } from '../app/patient/notifications'

// Floating notifications card that drops down from the top bar. Tap outside to close.
export default function NotificationsPopover({ onClose, onSeeAll, accent = '#5C7340' }: { onClose: () => void; onSeeAll: () => void; accent?: string }) {
  useEffect(() => { tick() }, [])
  return (
    <View style={s.wrap} pointerEvents="box-none">
      <TouchableOpacity style={s.dim} activeOpacity={1} onPress={onClose} accessibilityLabel="Close notifications" />
      <View style={s.card}>
        <View style={s.head}>
          <Text style={s.title}>Notifications</Text>
          <TouchableOpacity style={s.x} onPress={onClose} accessibilityLabel="Close"><Icon name="close" size={16} color="#383A33" /></TouchableOpacity>
        </View>
        <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
          {MOCK_NOTIFICATIONS.slice(0, 4).map((n, i) => (
            <View key={n.id} style={[s.row, i > 0 && s.divider]}>
              <View style={s.icon}><Icon name={(NOTIFICATION_ICONS[n.type] || 'bell') as any} size={17} color={accent} /></View>
              <View style={{ flex: 1 }}>
                <View style={s.topLine}>
                  <Text style={s.rowTitle} numberOfLines={1}>{n.title}</Text>
                  <Text style={s.time}>{n.time}</Text>
                </View>
                <Text style={s.body} numberOfLines={2}>{n.body}</Text>
              </View>
              {!n.read && <View style={[s.dot, { backgroundColor: accent }]} />}
            </View>
          ))}
        </ScrollView>
        <TouchableOpacity style={s.all} onPress={onSeeAll} accessibilityRole="button">
          <Text style={[s.allText, { color: accent }]}>See all notifications</Text>
          <Icon name="forward" size={16} color={accent} />
        </TouchableOpacity>
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 },
  dim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(31,42,23,0.25)' },
  card: { position: 'absolute', top: 112, left: 16, right: 16, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: '#DDD7CB', overflow: 'hidden', shadowColor: '#2F4A1E', shadowOpacity: 0.18, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { fontSize: 17, fontFamily: 'DMSans-Medium', color: '#383A33' },
  x: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F5F2EC', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEE9DF' },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  topLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  rowTitle: { flex: 1, fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33' },
  time: { fontSize: 11.5, color: '#4F5048' },
  body: { fontSize: 12.5, color: '#4F5048', marginTop: 2, lineHeight: 17 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  all: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14, borderTopWidth: 2, borderTopColor: '#DDD7CB' },
  allText: { fontSize: 14, fontFamily: 'DMSans-Bold' },
})
