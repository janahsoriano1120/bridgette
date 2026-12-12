import { useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Modal, ActivityIndicator } from 'react-native'
import Icon from './Icon'

// DUMMY sync. Shows the connect, consent and synced flow with sample numbers.
// The real version will read from HealthKit once the app runs as a development build.

type Sample = { steps: number; activeMin: number; sleepH: number; weightKg: number; workouts: { name: string; mins: number; when: string }[] }

const SAMPLE: Sample = {
  steps: 6842,
  activeMin: 38,
  sleepH: 7.2,
  weightKg: 62.4,
  workouts: [
    { name: 'Walking', mins: 32, when: 'Today, 6:10 AM' },
    { name: 'Strength training', mins: 45, when: 'Yesterday, 5:30 PM' },
  ],
}

const DATA = [
  { key: 'steps', label: 'Steps' },
  { key: 'workouts', label: 'Workouts' },
  { key: 'sleep', label: 'Sleep' },
  { key: 'weight', label: 'Weight' },
]

// Kept at module level so it stays connected while you move between pages in this session.
let connectedMemo = false
let lastSyncMemo = ''

function nowLabel() {
  return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export default function AppleHealthSync() {
  const [connected, setConnected] = useState(connectedMemo)
  const [lastSync, setLastSync] = useState(lastSyncMemo)
  const [consent, setConsent] = useState(false)
  const [syncing, setSyncing] = useState(false)

  function runSync(after?: () => void) {
    setSyncing(true)
    setTimeout(() => {
      const t = nowLabel()
      lastSyncMemo = t
      setLastSync(t)
      setSyncing(false)
      after?.()
    }, 1400)
  }

  function allow() {
    setConsent(false)
    connectedMemo = true
    setConnected(true)
    runSync()
  }

  function disconnect() {
    connectedMemo = false
    lastSyncMemo = ''
    setConnected(false)
    setLastSync('')
  }

  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.badge}><Icon name="insight" size={20} color="#2F4A1E" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>Apple Health</Text>
          <Text style={s.sub}>
            {!connected ? 'Bring in steps, workouts, sleep and weight' : syncing ? 'Syncing' : `Synced${lastSync ? ` at ${lastSync}` : ''}`}
          </Text>
        </View>
        {connected && (
          syncing
            ? <ActivityIndicator color="#5C7340" />
            : <TouchableOpacity onPress={() => runSync()} style={s.syncBtn} accessibilityRole="button" accessibilityLabel="Sync now">
                <Icon name="refresh" size={15} color="#2F4A1E" />
                <Text style={s.syncText}>Sync</Text>
              </TouchableOpacity>
        )}
      </View>

      {!connected ? (
        <TouchableOpacity style={s.connect} onPress={() => setConsent(true)} accessibilityRole="button" accessibilityLabel="Connect Apple Health">
          <Text style={s.connectText}>Connect Apple Health</Text>
        </TouchableOpacity>
      ) : (
        <View>
          <View style={s.statsRow}>
            <View style={s.stat}><Text style={s.statNum}>{SAMPLE.steps.toLocaleString()}</Text><Text style={s.statLabel}>Steps</Text></View>
            <View style={s.stat}><Text style={s.statNum}>{SAMPLE.activeMin}m</Text><Text style={s.statLabel}>Active</Text></View>
            <View style={s.stat}><Text style={s.statNum}>{SAMPLE.sleepH}h</Text><Text style={s.statLabel}>Sleep</Text></View>
            <View style={s.stat}><Text style={s.statNum}>{SAMPLE.weightKg}</Text><Text style={s.statLabel}>kg</Text></View>
          </View>
          {SAMPLE.workouts.map((w, i) => (
            <View key={i} style={s.workout}>
              <Icon name="trainer" size={16} color="#2F4A1E" />
              <View style={{ flex: 1 }}>
                <Text style={s.wName}>{w.name}, {w.mins} minutes</Text>
                <Text style={s.wWhen}>{w.when}</Text>
              </View>
              <View style={s.fromTag}><Text style={s.fromText}>From Apple Health</Text></View>
            </View>
          ))}
          <View style={s.footer}>
            <Text style={s.sample}>Sample data for now</Text>
            <TouchableOpacity onPress={disconnect} accessibilityRole="button" accessibilityLabel="Disconnect Apple Health">
              <Text style={s.disconnect}>Disconnect</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Modal visible={consent} transparent animationType="slide" onRequestClose={() => setConsent(false)}>
        <View style={s.backdrop}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setConsent(false)} />
          <View style={s.sheet}>
            <View style={s.grab} />
            <Text style={s.sheetTitle}>Connect Apple Health</Text>
            <Text style={s.sheetBody}>Bridgette will bring in this information from Apple Health and add it to your logs:</Text>
            {DATA.map((d) => (
              <View key={d.key} style={s.itemRow}>
                <Icon name="ok" size={16} color="#5C7340" />
                <Text style={s.itemText}>{d.label}</Text>
              </View>
            ))}
            <Text style={s.fine}>This stays in your own record. Your care team only sees it if you share it. You can disconnect any time in the app, and in Apple Health under Sharing.</Text>
            <TouchableOpacity style={s.allow} onPress={allow} accessibilityRole="button" accessibilityLabel="Allow">
              <Text style={s.allowText}>Allow</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => setConsent(false)} accessibilityRole="button" accessibilityLabel="Not now">
              <Text style={s.cancelText}>Not now</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const s = StyleSheet.create({
  card: { marginTop: 14, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 20, borderWidth: 1, borderColor: '#DDD7CB', padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#383A33' },
  sub: { fontSize: 13, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 1 },
  syncBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: '#EEF3E6', borderWidth: 1, borderColor: '#2F4A1E44' },
  syncText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  connect: { marginTop: 12, backgroundColor: '#2F4A1E', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  connectText: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 12, backgroundColor: '#F5F2EC' },
  statNum: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#383A33' },
  statLabel: { fontSize: 12, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 2 },
  workout: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: '#ECE8DE', backgroundColor: '#FFFFFF' },
  wName: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33' },
  wWhen: { fontSize: 12, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 1 },
  fromTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: '#EEF3E6' },
  fromText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  sample: { fontSize: 12, fontFamily: 'DMSans-Medium', color: '#4F5048' },
  disconnect: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#B5451B' },
  backdrop: { flex: 1, backgroundColor: 'rgba(31,42,23,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD7CB', marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontFamily: 'DMSans-Bold', color: '#383A33' },
  sheetBody: { fontSize: 14, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 6, marginBottom: 10 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  itemText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#383A33' },
  fine: { fontSize: 12.5, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 10, lineHeight: 18 },
  allow: { marginTop: 16, backgroundColor: '#2F4A1E', borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  allowText: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  cancel: { marginTop: 8, paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
})
