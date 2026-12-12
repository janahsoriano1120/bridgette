import { Platform } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { supabase } from './supabase'

// Asks the person to prove it is them (Face ID, fingerprint or phone passcode). Used before removing safety information.
export async function confirmIdentity(reason: string): Promise<{ ok: boolean; message?: string }> {
  if (Platform.OS === 'web') {
    const email = (await supabase.auth.getUser()).data.user?.email
    const pw = typeof window !== 'undefined' ? window.prompt('Enter your Bridgette password to continue') : null
    if (!email || !pw) return { ok: false }
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
    return error ? { ok: false, message: 'That password did not match.' } : { ok: true }
  }
  try {
    const hasHw = await LocalAuthentication.hasHardwareAsync()
    const enrolled = await LocalAuthentication.isEnrolledAsync()
    const level = await LocalAuthentication.getEnrolledLevelAsync()
    if (!hasHw || !enrolled || level === LocalAuthentication.SecurityLevel.NONE) {
      return { ok: false, message: 'Turn on Face ID, fingerprint or a passcode on this phone first, so Bridgette can confirm it is you.' }
    }
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel', disableDeviceFallback: false })
    return r.success ? { ok: true } : { ok: false }
  } catch {
    return { ok: false, message: 'Could not confirm it is you. Please try again.' }
  }
}
