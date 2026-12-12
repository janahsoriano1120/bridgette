import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native'
import Icon from './Icon'

const G = '#5C7340'
const GD = '#2F4A1E'
const GT = '#EEF2E6'

type Props = {
  onMenu: () => void
  onBell: () => void
  onAvatar: () => void
  unread?: number
  name?: string
  title?: string
  onBack?: () => void
}

function initialsOf(name: string) {
  const parts = (name || '').replace(/^(dr\.?|doc)\s+/i, '').split(/\s+/).filter(Boolean)
  return (parts.slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'B')
}

export default function PatientTopBar({ onMenu, onBell, onAvatar, unread = 0, name = '', title, onBack }: Props) {
  if (title) {
    return (
      <View style={s.bar}>
        {onBack && (
          <TouchableOpacity style={s.menuBtn} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="back" size={18} color={GD} />
          </TouchableOpacity>
        )}
        <View style={s.markClip}>
          <Image source={require('../assets/bridgette-logo.png')} style={s.logo} resizeMode="contain" />
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={s.bell} onPress={onBell} accessibilityRole="button" accessibilityLabel="Notifications">
          <Icon name="bell" size={18} color={GD} />
          {unread > 0 && <View style={s.badge}><Text style={s.badgeText}>{unread}</Text></View>}
        </TouchableOpacity>
        <View style={s.titleWrap} pointerEvents="none">
          <Text style={s.title} numberOfLines={1}>{title}</Text>
        </View>
      </View>
    )
  }
  return (
    <View style={s.bar}>
      <TouchableOpacity style={s.menuBtn} onPress={onMenu} accessibilityRole="button" accessibilityLabel="Open menu">
        <View style={s.line} /><View style={s.line} /><View style={[s.line, { marginBottom: 0 }]} />
      </TouchableOpacity>
      <View style={{ flex: 1 }} />
      <TouchableOpacity style={s.bell} onPress={onBell} accessibilityRole="button" accessibilityLabel="Notifications">
        <Icon name="bell" size={18} color={GD} />
        {unread > 0 && <View style={s.badge}><Text style={s.badgeText}>{unread}</Text></View>}
      </TouchableOpacity>
      <View style={s.titleWrap} pointerEvents="none">
        <Image source={require('../assets/bridgette-logo.png')} style={s.logo} resizeMode="contain" />
      </View>
      <TouchableOpacity onPress={onAvatar} accessibilityRole="button" accessibilityLabel="Profile">
        <View style={s.avatar}><Text style={s.avatarText}>{initialsOf(name)}</Text></View>
      </TouchableOpacity>
    </View>
  )
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', marginTop: 50, marginHorizontal: 16, marginBottom: 8, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, shadowColor: '#2F4A1E', shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  menuBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: GT, alignItems: 'center', justifyContent: 'center' },
  line: { width: 18, height: 2, backgroundColor: GD, borderRadius: 1, marginBottom: 4 },
  logo: { width: 120, height: 26 },
  markClip: { width: 33, height: 26, overflow: 'hidden' },
  titleWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, color: GD, fontFamily: 'DMSans-Bold', maxWidth: 170 },
  bell: { width: 40, height: 40, borderRadius: 20, backgroundColor: GT, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: G, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  badgeText: { fontSize: 9, fontFamily: 'DMSans-Bold', color: '#fff' },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: G, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontFamily: 'DMSans-Bold', fontSize: 13 },
})
