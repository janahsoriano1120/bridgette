import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import Constants from 'expo-constants'
import { supabase } from './supabase'

// Registers this phone so Bridgette can send a push when a provider leaves a note.
// Safe to call on every launch. Never throws.
export async function registerPushToken(userId: string) {
  try {
    if (Platform.OS === 'web') return
    const cur = await Notifications.getPermissionsAsync()
    let status = cur.status
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
    if (status !== 'granted') return
    const projectId = (Constants as any)?.expoConfig?.extra?.eas?.projectId || (Constants as any)?.easConfig?.projectId
    const tok = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)
    if (!tok?.data) return
    await supabase.from('push_tokens').upsert({ user_id: userId, token: tok.data, platform: Platform.OS, updated_at: new Date().toISOString() }, { onConflict: 'token' })
  } catch {}
}
