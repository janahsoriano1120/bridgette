import { useContext, useEffect, useState } from 'react'
import { EmbeddedCtx } from '../../lib/embedded'
import { providerFullName } from './sharelink'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

export type Notification = {
  id: string
  type: 'appointment' | 'summary' | 'data_request'
  title: string
  body: string
  time: string
  read: boolean
  provider?: string
  date?: string
}

export const MOCK_NOTIFICATIONS: Notification[] = [
  {
    id: '1',
    type: 'data_request',
    title: 'Data Request',
    body: 'Dr. David del Prado is requesting access to your recent health data.',
    time: '2 mins ago',
    read: false,
    provider: 'Dr. David del Prado',
  },
  {
    id: '2',
    type: 'summary',
    title: 'Your Daily Summary is Ready',
    body: 'Your health summary for today is ready to view.',
    time: '8:00 AM',
    read: false,
  },
  {
    id: '3',
    type: 'appointment',
    title: 'Upcoming Appointment',
    body: 'Your follow-up with Dr. Raymond Uy is on December 15, 2026. Message your provider if you need to move it.',
    time: 'Yesterday',
    read: true,
    provider: 'Dr. Raymond Uy',
    date: 'December 15, 2026',
  },
  {
    id: '4',
    type: 'summary',
    title: 'Your Daily Summary is Ready',
    body: 'Your health summary for yesterday is ready to view.',
    time: 'Yesterday',
    read: true,
  },
  {
    id: '5',
    type: 'data_request',
    title: 'Data Request',
    body: 'Beatrix Mercado, RND is requesting access to your recent health data.',
    time: '2 days ago',
    read: true,
    provider: 'Beatrix Mercado',
  },
]

export const NOTIFICATION_ICONS: Record<string, string> = {
  appointment: 'bookappt',
  summary: 'trends',
  data_request: 'share',
}

type Props = {
  onBack: () => void
  onOpenSummary: () => void
  onOpenDataRequest: (provider: string) => void
  onReviewNote?: (note: any) => void
}

export default function PatientNotificationsScreen({
  onBack,
  onOpenSummary,
  onOpenDataRequest,
  onReviewNote,
}: Props) {
  const embedded = useContext(EmbeddedCtx)
  const [notifications, setNotifications] = useState(MOCK_NOTIFICATIONS)
  const session = useAuthStore((s) => s.session)
  const [docNotes, setDocNotes] = useState<any[]>([])
  async function loadDocNotes() {
    if (!session?.user.id) return
    const { data } = await supabase.from('share_notes').select('*').eq('patient_id', session.user.id).eq('status', 'pending').order('created_at', { ascending: false })
    setDocNotes(data || [])
  }
  useEffect(() => { loadDocNotes() }, [session?.user.id])
  const agoText = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago` }

  const unreadCount = notifications.filter(n => !n.read).length + docNotes.length

  function markAllRead() {
    setNotifications(notifications.map(n => ({ ...n, read: true })))
  }

  function markRead(id: string) {
    setNotifications(notifications.map(n =>
      n.id === id ? { ...n, read: true } : n
    ))
  }

  function handleTap(notification: Notification) {
    markRead(notification.id)
    if (notification.type === 'summary') {
      onOpenSummary()
    } else if (notification.type === 'data_request' && notification.provider) {
      onOpenDataRequest(notification.provider)
    }
  }

  const fresh = notifications.filter(n => !n.read)
  const earlier = notifications.filter(n => n.read)

  const renderCard = (notification: Notification) => (
    <TouchableOpacity
      key={notification.id}
      style={[styles.notifCard, !notification.read && styles.notifCardUnread]}
      onPress={() => handleTap(notification)}
      activeOpacity={0.85}
    >
      <View style={styles.notifIconBg}>
        <Icon name={NOTIFICATION_ICONS[notification.type] as any} size={20} color="#2F4A1E" />
      </View>
      <View style={styles.notifBody}>
        <View style={styles.notifTitleRow}>
          <Text style={styles.notifTitle}>{notification.title}</Text>
          {!notification.read && <View style={styles.unreadDot} />}
        </View>
        <Text style={styles.notifText}>{notification.body}</Text>
        <Text style={styles.notifTime}>{notification.time}</Text>
        {notification.type === 'data_request' && !notification.read && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={() => {
                markRead(notification.id)
                if (notification.provider) onOpenDataRequest(notification.provider)
              }}
            >
              <Text style={styles.confirmBtnText}>Confirm</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.denyBtn} onPress={() => markRead(notification.id)}>
              <Text style={styles.denyBtnText}>Deny</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </TouchableOpacity>
  )

  return (
    <View style={styles.container}>
      <ScreenBackground />
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={[styles.backBtn, embedded && { display: 'none' }]}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.title, embedded && { display: 'none' }]}>Notifications</Text>
            <Text style={styles.unreadCount}>{unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}</Text>
          </View>
          {unreadCount > 0 && (
            <TouchableOpacity onPress={markAllRead} style={styles.markAllBtn}>
              <Text style={styles.markAllText}>Mark all read</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {notifications.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconBg}><Icon name="bell" size={28} color="#2F4A1E" /></View>
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptyDesc}>We'll let you know about follow ups, daily summaries and data requests.</Text>
          </View>
        ) : (
          <>
            {(fresh.length > 0 || docNotes.length > 0) && <Text style={styles.sectionLabel}>New</Text>}
            {docNotes.map((n) => (
              <TouchableOpacity key={n.id} style={[styles.notifCard, styles.notifCardUnread]} onPress={() => onReviewNote && onReviewNote(n)} activeOpacity={0.85} accessibilityRole="button">
                <View style={styles.notifIconBg}><Icon name={'record' as any} size={20} color="#2F4A1E" /></View>
                <View style={styles.notifBody}>
                  <View style={styles.notifTitleRow}><Text style={styles.notifTitle}>{providerFullName(n)} sent you a note</Text><View style={styles.unreadDot} /></View>
                  <Text style={styles.notifText} numberOfLines={2}>{n.title ? `${n.title}. ` : ''}Review it to add it to your care team.</Text>
                  <Text style={styles.notifTime}>{agoText(n.created_at)}</Text>
                  <View style={styles.actionRow}>
                    <View style={styles.confirmBtn}><Text style={styles.confirmBtnText}>Review note</Text></View>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
            {fresh.map(renderCard)}
            {earlier.length > 0 && <Text style={styles.sectionLabel}>Earlier</Text>}
            {earlier.map(renderCard)}
          </>
        )}
        <View style={{ height: 40 }} />
      </ScrollView>

    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { paddingTop: 10, paddingHorizontal: 16, paddingBottom: 6 },
  backBtn: { marginBottom: 8 },
  backText: { fontSize: 13, color: '#2F4A1E', fontFamily: 'DMSans-Bold' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: 'DMSans-Bold', fontSize: 24, color: '#383A33' },
  markAllBtn: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 99, borderWidth: 1, borderColor: '#DDD7CB' },
  markAllText: { fontSize: 12.5, color: '#2F4A1E', fontFamily: 'DMSans-Bold' },
  unreadCount: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 6 },
  sectionLabel: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048', marginTop: 10, marginBottom: 8, marginLeft: 2 },
  emptyState: { alignItems: 'center', paddingVertical: 80 },
  emptyIconBg: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  emptyTitle: { fontFamily: 'DMSans-Bold', fontSize: 18, color: '#383A33', marginBottom: 8 },
  emptyDesc: { fontSize: 13, color: '#4F5048', textAlign: 'center', lineHeight: 20, paddingHorizontal: 24 },
  notifCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1,
    borderColor: '#DDD7CB',
  },
  notifCardUnread: { borderColor: '#5C7340', backgroundColor: '#F7FAF2' },
  notifIconBg: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  notifBody: { flex: 1 },
  notifTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  notifTitle: { fontSize: 14.5, fontFamily: 'DMSans-Bold', color: '#383A33', flex: 1 },
  unreadDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#5C7340' },
  notifText: { fontSize: 13, color: '#383A33', lineHeight: 19, marginBottom: 6 },
  notifTime: { fontSize: 11.5, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  confirmBtn: { flex: 1, backgroundColor: '#2F4A1E', borderRadius: 99, paddingVertical: 10, alignItems: 'center' },
  confirmBtnText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#fff' },
  denyBtn: { flex: 1, backgroundColor: '#fff', borderRadius: 99, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#DDD7CB' },
  denyBtnText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048' },
})
