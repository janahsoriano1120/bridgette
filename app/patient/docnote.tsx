import { useContext, useEffect, useState } from 'react'
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, StyleSheet, Image, Linking } from 'react-native'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { ChromeInsetCtx } from '../../lib/embedded'
import { syncSharedNotes, providerFullName } from './sharelink'
import Icon from '../../components/Icon'

export type PendingNote = {
  id: string
  provider_name: string
  provider_profession?: string | null
  provider_specialty?: string | null
  provider_prc?: string | null
  title?: string | null
  note: string
  diagnosis?: string | null
  provider_subspecialty?: string | null
  provider_credentials?: string | null
  meds?: { name: string; dose?: string; frequency?: string; until?: string }[] | null
  attachments?: { path: string; name: string; kind?: string; type?: string; size?: number }[] | null
  created_at: string
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

export default function DocNoteScreen({ note, onDone }: { note: PendingNote; onDone: (accepted: boolean) => void }) {
  const inset = useContext(ChromeInsetCtx)
  const session = useAuthStore((s) => s.session)
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const atts = Array.isArray(note.attachments) ? note.attachments : []
  const meds = Array.isArray(note.meds) ? note.meds : []
  useEffect(() => {
    let live = true
    ;(async () => {
      const out: Record<string, string> = {}
      for (const a of atts) {
        const { data } = await supabase.storage.from('share-notes').createSignedUrl(a.path, 3600)
        if (data?.signedUrl) out[a.path] = data.signedUrl
      }
      if (live) setUrls(out)
    })()
    return () => { live = false }
  }, [note.id])

  // Files the provider attached go to the patient's vault only after the patient accepts.
  async function saveToVault(uid: string) {
    let failed = 0
    for (let i = 0; i < atts.length; i++) {
      const a = atts[i]
      try {
        const dl = await supabase.storage.from('share-notes').download(a.path)
        if (dl.error || !dl.data) throw new Error('download')
        const isPdf = /pdf/i.test(a.type || '') || /\.pdf$/i.test(a.path)
        const ext = isPdf ? 'pdf' : /png$/i.test(a.path) ? 'png' : 'jpg'
        const contentType = isPdf ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg'
        const path = `${uid}/${Date.now()}_share${i + 1}.${ext}`
        const up = await supabase.storage.from('medical-records').upload(path, dl.data, { contentType })
        if (up.error) throw new Error('upload')
        const type = a.kind === 'Prescription given in person' ? 'prescription' : a.kind === 'Lab result' ? 'lab' : 'other'
        const ins = await supabase.from('medical_records').insert({
          patient_id: uid, photo_url: path, page_urls: [path], status: 'verified',
          lab_facility: providerFullName(note), record_date: new Date().toISOString().slice(0, 10),
          record_type: type, title: a.name, summary: null,
          details: { shared_by_doctor: true, provider_name: providerFullName(note), kind: a.kind || 'Other' },
        })
        if (ins.error) throw new Error('insert')
      } catch { failed++ }
    }
    return failed
  }

  async function decide(accept: boolean) {
    const uid = session?.user.id
    if (!uid) return
    setBusy(true)
    const { error } = await supabase.from('share_notes').update({ status: accept ? 'accepted' : 'declined', decided_at: new Date().toISOString() }).eq('id', note.id)
    if (error) { setBusy(false); Alert.alert('Could not save', error.message); return }
    let failed = 0
    if (accept) { failed = await saveToVault(uid); await syncSharedNotes(uid) }
    setBusy(false)
    if (failed) Alert.alert('Added, with a problem', `${failed} file${failed > 1 ? 's' : ''} could not be saved to your vault. You can ask the provider to send ${failed > 1 ? 'them' : 'it'} again.`)
    onDone(accept)
  }

  const sub = [note.provider_specialty, String(note.provider_profession).toLowerCase() === 'physician' ? '' : note.provider_profession].filter(Boolean).join(', ')

  return (
    <View style={{ flex: 1, backgroundColor: '#F5F2EC' }}>
      <ScrollView contentContainerStyle={{ paddingTop: inset.top + 6, paddingHorizontal: 16, paddingBottom: inset.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={s.banner}>
          <Icon name="lock" size={14} color="#9A6A12" />
          <Text style={s.bannerText}>For your review. This note is not in your Care Team yet. You decide if it goes in.</Text>
        </View>

        <View style={s.card}>
          <View style={s.row}>
            <View style={s.avatar}><Icon name="doctor" size={22} color="#C4611A" /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{providerFullName(note)}</Text>
              {!!sub && <Text style={s.sub}>{sub}</Text>}
              {!!note.provider_subspecialty && <Text style={s.sub}>Subspecialty: {note.provider_subspecialty}</Text>}
              {!!note.provider_prc && <Text style={s.sub}>PRC {note.provider_prc}, as typed by the provider</Text>}
            </View>
          </View>
          <View style={s.pillRow}>
            <View style={s.pill}><Text style={s.pillText}>Not verified by Bridgette</Text></View>
            <View style={s.pillGrey}><Text style={s.pillGreyText}>Doctor added via share link</Text></View>
          </View>
          <Text style={s.when}>Sent {longDate(note.created_at)}</Text>
        </View>

        <View style={s.card}>
          <Text style={s.label}>Note</Text>
          {!!note.title && <Text style={s.title}>{note.title}</Text>}
          <Text style={s.body}>{note.note}</Text>
          {meds.length > 0 && (
            <View style={s.dx}>
              <Text style={s.label}>Medications advised by this provider</Text>
              {meds.map((m, i) => (
                <View key={i} style={{ marginBottom: 8 }}>
                  <Text style={[s.body, { fontFamily: 'DMSans-Bold' }]}>{m.name}{m.dose ? `, ${m.dose}` : ''}</Text>
                  <Text style={s.sub}>{[m.frequency, m.until ? `until ${m.until}` : ''].filter(Boolean).join(', ')}</Text>
                </View>
              ))}
            </View>
          )}
          {!!note.diagnosis && (
            <View style={s.dx}>
              <Text style={s.label}>Diagnosis written by the provider</Text>
              <Text style={s.body}>{note.diagnosis}</Text>
            </View>
          )}
        </View>

        {atts.length > 0 && (
          <View style={s.card}>
            <Text style={s.label}>Files from this provider</Text>
            {atts.map((a) => {
              const url = urls[a.path]
              const img = /image/i.test(a.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(a.path)
              return (
                <TouchableOpacity key={a.path} disabled={!url} onPress={() => url && Linking.openURL(url)} style={{ marginBottom: 12 }} accessibilityRole="button">
                  {img && url ? <Image source={{ uri: url }} style={{ width: '100%', height: 180, borderRadius: 10, backgroundColor: '#EFEBE2' }} resizeMode="cover" /> : null}
                  <Text style={[s.body, { fontFamily: 'DMSans-Bold', marginTop: 6 }]}>{a.name}</Text>
                  <Text style={s.sub}>{a.kind || 'Other'}{!url ? '  |  Loading' : '  |  Tap to open'}</Text>
                </TouchableOpacity>
              )
            })}
            <Text style={s.sub}>If you add this note, these files are saved to your vault under the names shown.</Text>
          </View>
        )}

        <View style={s.card}>
          <Text style={s.label}>If you add it</Text>
          <Text style={s.body}>This provider and note appear in your Care Team, marked as added via share link. Their medications show with the note, and any files go to your vault. You can remove them anytime. If you decline, the note stays in a private archive and is not shared with anyone.</Text>
          <TouchableOpacity onPress={() => setConfirmed(!confirmed)} style={s.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }}>
            <View style={[s.box, confirmed && s.boxOn]}>{confirmed && <Icon name="ok" size={14} color="#fff" />}</View>
            <Text style={s.checkText}>I know this provider and I confirm they wrote this note. I want it added to my Care Team.</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity disabled={!confirmed || busy} onPress={() => decide(true)} style={[s.primary, (!confirmed || busy) && { opacity: 0.45 }]} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Add to Care Team</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          disabled={busy}
          onPress={() => Alert.alert('Decline this note?', 'It will be kept in a private archive and will not be added to your Care Team.', [{ text: 'Keep reviewing', style: 'cancel' }, { text: 'Decline', style: 'destructive', onPress: () => decide(false) }])}
          style={s.secondary}
          accessibilityRole="button"
        >
          <Text style={s.secondaryText}>Decline</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  banner: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: '#F6EDDA', borderRadius: 12, padding: 12, marginBottom: 12 },
  bannerText: { flex: 1, fontSize: 13, color: '#6B4A0C', lineHeight: 18, fontFamily: 'DMSans-Medium' },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#DDD7CB', padding: 16, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#FBEBDD', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontFamily: 'DMSans-Bold', color: '#383A33' },
  sub: { fontSize: 13, color: '#4F5048', marginTop: 2 },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  pill: { backgroundColor: '#F6EDDA', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#9A6A12' },
  pillGrey: { backgroundColor: '#EFEBE2', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  pillGreyText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  when: { fontSize: 12.5, color: '#4F5048', marginTop: 10 },
  label: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#4F5048', marginBottom: 6 },
  title: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#383A33', marginBottom: 6 },
  body: { fontSize: 14.5, color: '#2A2B27', lineHeight: 22 },
  dx: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#EFEBE2' },
  checkRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 16 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#C9C2B2', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: '#5C7340', borderColor: '#5C7340' },
  checkText: { flex: 1, fontSize: 13.5, color: '#383A33', lineHeight: 19 },
  primary: { backgroundColor: '#5C7340', borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 4 },
  primaryText: { color: '#fff', fontSize: 15, fontFamily: 'DMSans-Bold' },
  secondary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: '#DDD7CB', backgroundColor: '#fff' },
  secondaryText: { color: '#4F5048', fontSize: 15, fontFamily: 'DMSans-Bold' },
})
