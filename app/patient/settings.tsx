import { SANDBOX_ENABLED } from '../../lib/plans'
import { useContext } from 'react'
import { EmbeddedCtx } from '../../lib/embedded'
import { useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, Alert, Modal, TextInput, ActivityIndicator, Share, Linking } from 'react-native'
import Constants from 'expo-constants'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#5B6650'

type Prefs = {
  n_meds: boolean
  n_labs: boolean
  n_notes: boolean
  n_messages: boolean
  n_weekly: boolean
  ai_summaries: boolean
  language: 'en' | 'taglish'
  glucose_unit: 'mgdl' | 'mmol'
  deletion_requested_at?: string | null
}

const DEFAULTS: Prefs = { n_meds: true, n_labs: true, n_notes: true, n_messages: true, n_weekly: true, ai_summaries: true, language: 'taglish', glucose_unit: 'mgdl' }

type Target = 'profile' | 'caregivers' | 'share' | 'activitylog' | 'plansandbox'

export default function SettingsScreen({ onBack, onOpen }: { onBack: () => void; onOpen: (t: Target) => void }) {
  const embedded = useContext(EmbeddedCtx)
  const session = useAuthStore((s) => s.session)
  const signOut = useAuthStore((s) => s.signOut)
  const userId = session?.user.id
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS)
  const [loaded, setLoaded] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let alive = true
    async function load() {
      if (!userId) return
      const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (!alive) return
      const st = ((data as any)?.settings || {}) as Partial<Prefs>
      setPrefs({ ...DEFAULTS, ...st })
      setLoaded(true)
    }
    load()
    return () => { alive = false }
  }, [userId])

  async function update<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    const next = { ...prefs, [key]: value }
    setPrefs(next)
    if (!userId) return
    const { error } = await supabase.from('profiles').update({ settings: next }).eq('id', userId)
    setSaveError(!!error)
  }

  async function changePassword() {
    if (pw1.length < 8) { Alert.alert('Password too short', 'Use at least 8 characters.'); return }
    if (pw1 !== pw2) { Alert.alert('Passwords do not match', 'Type the same password twice.'); return }
    setPwBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw1 })
    setPwBusy(false)
    if (error) { Alert.alert('Could not change password', error.message); return }
    setPwOpen(false); setPw1(''); setPw2('')
    Alert.alert('Password changed', 'Use your new password next time you sign in.')
  }

  async function exportData() {
    if (!userId) return
    setExporting(true)
    try {
      const tables = ['lab_values', 'food_logs', 'sleep_logs', 'activity_logs', 'medical_records', 'consultation_notes', 'supplements']
      const out: Record<string, any> = { exported_at: new Date().toISOString(), email: session?.user.email }
      const prof = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      out.profile = prof.data
      for (const t of tables) {
        const { data } = await supabase.from(t).select('*').eq('patient_id', userId)
        out[t] = data || []
      }
      await Share.share({ title: 'My Bridgette data', message: JSON.stringify(out, null, 2) })
    } catch (e: any) {
      Alert.alert('Could not export', 'Please try again in a moment.')
    }
    setExporting(false)
  }

  function confirmDelete() {
    Alert.alert(
      'Delete your account?',
      'We will remove your account and health records within 30 days. Doctors you shared with will lose access right away. This cannot be undone after that.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Request deletion',
          style: 'destructive',
          onPress: async () => {
            await update('deletion_requested_at', new Date().toISOString())
            Alert.alert('Request received', 'We will confirm by email. You have been signed out.', [{ text: 'OK', onPress: () => signOut() }])
          },
        },
      ],
    )
  }

  const version = Constants.expoConfig?.version || '1.0.0'

  return (
    <View style={s.root}>
      <ScreenBackground />
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="back" size={20} color={GREEN} />
        </TouchableOpacity>
        <Text style={s.title}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {saveError && <Text style={s.errorNote}>Some preferences could not be saved to your account yet. They will reset when you close the app.</Text>}

        <Text style={s.section}>Account</Text>
        <View style={s.card}>
          <NavRow icon="doctor" label="Edit profile" sub="Name, birthday, emergency contact" onPress={() => onOpen('profile')} />
          <Info label="Email" value={session?.user.email || ''} />
          <NavRow icon="lock" label="Change password" onPress={() => setPwOpen(true)} last />
        </View>

        <Text style={s.section}>Notifications</Text>
        <View style={s.card}>
          <ToggleRow label="Medicine and supplement reminders" value={prefs.n_meds} onChange={(v) => update('n_meds', v)} />
          <ToggleRow label="New lab results" value={prefs.n_labs} onChange={(v) => update('n_labs', v)} />
          <ToggleRow label="Notes from my doctors" value={prefs.n_notes} onChange={(v) => update('n_notes', v)} />
          <ToggleRow label="Messages" value={prefs.n_messages} onChange={(v) => update('n_messages', v)} />
          <ToggleRow label="Weekly summary" value={prefs.n_weekly} onChange={(v) => update('n_weekly', v)} last />
        </View>

        <Text style={s.section}>Privacy and sharing</Text>
        <View style={s.card}>
          <NavRow icon="careteam" label="Caregivers" sub="Who can see or help with your record" onPress={() => onOpen('caregivers')} />
          <NavRow icon="share" label="Doctors and share links" sub="See who has access and turn it off" onPress={() => onOpen('share')} />
          <ToggleRow label="AI summaries" sub="Your logs are de-identified before they are sent to the AI service. Turn off to stop summaries." value={prefs.ai_summaries} onChange={(v) => update('ai_summaries', v)} last />
        </View>
        <Text style={s.note}>You own your health record. Nothing is shared with a doctor, caregiver or company unless you allow it, and you can take access back anytime.</Text>

        <Text style={s.section}>Preferences</Text>
        <View style={s.card}>
          <Text style={s.rowLabel}>Language</Text>
          <Segment options={[['taglish', 'Taglish'], ['en', 'English']]} value={prefs.language} onChange={(v) => update('language', v as any)} />
          <View style={{ height: 14 }} />
          <Text style={s.rowLabel}>Glucose units</Text>
          <Segment options={[['mgdl', 'mg/dL'], ['mmol', 'mmol/L']]} value={prefs.glucose_unit} onChange={(v) => update('glucose_unit', v as any)} />
        </View>

        <Text style={s.section}>Your data</Text>
        <View style={s.card}>
          <NavRow icon="notes" label="Activity log" sub="A permanent, dated record of what you log" onPress={() => onOpen('activitylog')} />
          <TouchableOpacity style={[s.navRow, s.divider]} onPress={exportData} disabled={exporting} activeOpacity={0.7}>
            <View style={s.tile}><Icon name="record" size={18} color={GREEN} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.rowLabel}>Download my data</Text>
              <Text style={s.rowSub}>A copy of your records, logs and notes</Text>
            </View>
            {exporting ? <ActivityIndicator color={GREEN} /> : <Icon name="forward" size={16} color={MUTED} />}
          </TouchableOpacity>
        </View>

        {SANDBOX_ENABLED ? (
          <>
            <Text style={s.section}>Testing</Text>
            <View style={s.card}>
              <NavRow icon="lock" label="Plan sandbox" sub="Switch plans to see what each one includes" onPress={() => onOpen('plansandbox')} last />
            </View>
          </>
        ) : null}

        <Text style={s.section}>About</Text>
        <View style={s.card}>
          <NavRow icon="notes" label="Terms of Service" onPress={() => Linking.openURL('https://bridgette.com.ph/terms')} />
          <NavRow icon="lock" label="Privacy Policy" onPress={() => Linking.openURL('https://bridgette.com.ph/privacy')} />
          <NavRow icon="message" label="Help and support" onPress={() => Linking.openURL('https://bridgette.com.ph')} />
          <Info label="Version" value={version} last />
        </View>

        <TouchableOpacity style={s.signOut} onPress={() => signOut()}>
          <Text style={s.signOutText}>Sign out</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.deleteBtn} onPress={confirmDelete} disabled={!loaded}>
          <Text style={s.deleteText}>{prefs.deletion_requested_at ? 'Deletion requested' : 'Delete my account'}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={pwOpen} transparent animationType="fade" onRequestClose={() => setPwOpen(false)}>
        <View style={s.modalBack}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Change password</Text>
            <TextInput style={s.input} secureTextEntry placeholder="New password" placeholderTextColor="#9AA48E" value={pw1} onChangeText={setPw1} autoCapitalize="none" />
            <TextInput style={[s.input, { marginTop: 10 }]} secureTextEntry placeholder="Type it again" placeholderTextColor="#9AA48E" value={pw2} onChangeText={setPw2} autoCapitalize="none" />
            <Text style={s.rowSub}>At least 8 characters.</Text>
            <View style={s.modalActions}>
              <TouchableOpacity style={s.ghost} onPress={() => { setPwOpen(false); setPw1(''); setPw2('') }}><Text style={s.ghostText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.primary} onPress={changePassword} disabled={pwBusy}>
                {pwBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Update</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

function NavRow({ icon, label, sub, onPress, last }: { icon: any; label: string; sub?: string; onPress: () => void; last?: boolean }) {
  return (
    <TouchableOpacity style={[s.navRow, !last && s.divider]} onPress={onPress} activeOpacity={0.7}>
      <View style={s.tile}><Icon name={icon} size={18} color={GREEN} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        {!!sub && <Text style={s.rowSub}>{sub}</Text>}
      </View>
      <Icon name="forward" size={16} color={MUTED} />
    </TouchableOpacity>
  )
}

function Info({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[s.infoRow, !last && s.divider]}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  )
}

function ToggleRow({ label, sub, value, onChange, last }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  return (
    <View style={[s.toggleRow, !last && s.divider]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={s.rowLabel}>{label}</Text>
        {!!sub && <Text style={s.rowSub}>{sub}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: GREEN, false: '#D5D9CC' }} thumbColor="#FFFFFF" />
    </View>
  )
}

function Segment({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={s.segment}>
      {options.map(([k, label]) => (
        <TouchableOpacity key={k} style={[s.segBtn, value === k && s.segOn]} onPress={() => onChange(k)}>
          <Text style={[s.segText, value === k && s.segTextOn]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F4EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: 'rgba(255,255,255,0.78)', borderRadius: 16, borderWidth: 1.5, borderColor: 'rgba(47,74,30,0.35)', paddingHorizontal: 14, paddingVertical: 4 },
  note: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 8, marginLeft: 4, marginRight: 4 },
  errorNote: { fontSize: 12, color: '#9A3412', backgroundColor: '#FBEBDD', borderRadius: 12, padding: 10, marginBottom: 4, lineHeight: 18 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: 'rgba(47,74,30,0.10)' },
  tile: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  rowSub: { fontSize: 12, color: MUTED, marginTop: 2, lineHeight: 17 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, gap: 12 },
  infoValue: { fontSize: 14, color: MUTED, flexShrink: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  segment: { flexDirection: 'row', backgroundColor: '#F0EEE6', borderRadius: 12, padding: 3, marginTop: 8, marginBottom: 12 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segOn: { backgroundColor: GREEN },
  segText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: MUTED },
  segTextOn: { color: '#FFFFFF' },
  signOut: { marginTop: 24, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  deleteBtn: { marginTop: 12, height: 44, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#B3402A' },
  modalBack: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', backgroundColor: '#F7F4EC', borderRadius: 20, padding: 20, borderWidth: 1.5, borderColor: 'rgba(47,74,30,0.35)' },
  modalTitle: { fontSize: 17, fontFamily: 'DMSans-Medium', color: INK, marginBottom: 14 },
  input: { height: 46, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(47,74,30,0.2)', backgroundColor: '#FFFFFF', paddingHorizontal: 12, fontSize: 15, color: INK },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  ghost: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontFamily: 'DMSans-Medium', color: GREEN },
  primary: { flex: 1, height: 46, borderRadius: 12, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
})
