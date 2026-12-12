import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native'
import Icon from './Icon'

type TabKey = 'dashboard' | 'messages' | 'records' | 'labelreader' | 'share' | 'notifications'

const TABS: { key: TabKey; label: string; icon: string }[] = [
  { key: 'dashboard', label: 'Home', icon: 'home' },
  { key: 'messages', label: 'Messages', icon: 'message' },
  { key: 'labelreader', label: 'Scan', icon: 'scan' },
  { key: 'records', label: 'Vault', icon: 'vault' },
  { key: 'share', label: 'Care Team', icon: 'careteam' },
  { key: 'notifications', label: 'Alerts', icon: 'bell' },
]

export default function PatientTabBar({
  active,
  onNavigate,
  unread = 0,
}: {
  active: string
  onNavigate: (key: TabKey) => void
  unread?: number
}) {
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.bar}>
        {TABS.map((t) => {
          const on = active === t.key
          return (
            <TouchableOpacity key={t.key} style={styles.tab} activeOpacity={0.7} onPress={() => onNavigate(t.key)} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on }}>
              <View style={[styles.pill, on && styles.pillOn]}>
                <Icon name={t.icon as any} size={22} color={on ? '#FFFFFF' : '#4F5048'} />
                {t.key === 'notifications' && unread > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>{t.label}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: Platform.OS === 'ios' ? 26 : 12, backgroundColor: 'transparent' },
  bar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#DDD7CB',
    paddingVertical: 8,
    paddingHorizontal: 4,
    shadowColor: '#2F4A1E',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  pill: { width: 52, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: '#2F4A1E' },
  label: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  labelOn: { color: '#2F4A1E' },
  badge: {
    position: 'absolute', top: -4, right: 2, minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: '#C4611A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    borderWidth: 1.5, borderColor: '#FFFFFF',
  },
  badgeText: { fontSize: 9, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
})
