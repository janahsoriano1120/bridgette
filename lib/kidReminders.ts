import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { to12 } from './kidMeds'

// Reminders for a child's medicines and supplements. They are scheduled on the phone itself, so they work offline.
// The text never names the medicine, so nothing private shows on the lock screen.
const PREFIX = 'kidmed:'

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  })
}

export { to12 } from './kidMeds'
export function toHHMM(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export function defaultTimes(freq: string): string[] {
  if (freq === 'Once a day') return ['08:00']
  if (freq === 'Twice a day') return ['08:00', '20:00']
  if (freq === '3 times a day') return ['08:00', '14:00', '20:00']
  if (freq === 'Weekly') return ['09:00']
  return []
}

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false
  try {
    const cur = await Notifications.getPermissionsAsync()
    if (cur.granted) return true
    const asked = await Notifications.requestPermissionsAsync()
    return !!asked.granted
  } catch { return false }
}

export type ReminderItem = { id: string; kid: string; frequency: string | null; times: string[]; weekday: number }

// Cancels the old reminders and schedules the current ones.
export async function syncReminders(items: ReminderItem[]) {
  if (Platform.OS === 'web') return
  try {
    const perm = await Notifications.getPermissionsAsync()
    const all = await Notifications.getAllScheduledNotificationsAsync()
    for (const n of all) if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier)
    if (!perm.granted) return
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('reminders', { name: 'Medicine reminders', importance: Notifications.AndroidImportance.HIGH })
    for (const it of items) {
      if (!it.frequency || it.frequency === 'As needed') continue
      for (const t of it.times) {
        const [hour, minute] = t.split(':').map((n) => parseInt(n, 10))
        const trigger: any = it.frequency === 'Weekly'
          ? { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: it.weekday, hour, minute, channelId: 'reminders' }
          : { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'reminders' }
        await Notifications.scheduleNotificationAsync({
          identifier: `${PREFIX}${it.id}:${t}`,
          content: { title: 'Bridgette', body: `Time for ${it.kid}'s ${to12(t)} dose`, sound: true },
          trigger,
        })
      }
    }
  } catch { /* reminders are best effort */ }
}

// A heads-up before a child turns 18: 7 days and 1 day before, at 9 AM. Only scheduled when notifications are allowed.
const P18 = 'kid18:'
export async function syncTurning18(items: { id: string; name: string; birth: string }[]) {
  if (Platform.OS === 'web') return
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync()
    for (const n of all) if (n.identifier.startsWith(P18)) await Notifications.cancelScheduledNotificationAsync(n.identifier)
    const perm = await Notifications.getPermissionsAsync()
    if (!perm.granted) return
    for (const it of items) {
      const [y, m, d] = it.birth.split('-').map((x) => parseInt(x, 10))
      if (!y) continue
      for (const before of [7, 1]) {
        const when = new Date(y + 18, m - 1, d - before, 9, 0, 0)
        if (when.getTime() <= Date.now()) continue
        await Notifications.scheduleNotificationAsync({
          identifier: `${P18}${it.id}:${before}`,
          content: { title: 'Bridgette for Kids', body: before === 1 ? `${it.name} turns 18 tomorrow. Open Bridgette to download their records.` : `${it.name} turns 18 in a week. Open Bridgette to download their records.`, sound: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when } as any,
        })
      }
    }
  } catch { /* best effort */ }
}
