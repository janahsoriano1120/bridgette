import { useContext, useEffect, useRef, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, ActivityIndicator, Platform, Modal, KeyboardAvoidingView, Image, Share, Linking } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import { signedUrl } from '../../lib/shareData'
import { EmbeddedCtx, ChromeInsetCtx, subBack } from '../../lib/embedded'
import { SampleThread } from '../../components/SampleMessages'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { tick } from '../../lib/haptics'
import { confirmIdentity } from '../../lib/confirmIdentity'
import { logEvent } from '../../lib/activityLog'
import { KidMed, KidLog, slotsFor, takenKeys, dueSlots, logDay, scheduledToday } from '../../lib/kidMeds'
import { syncReminders, syncTurning18, ensurePermission, to12, toHHMM, defaultTimes } from '../../lib/kidReminders'
import { SCHEDULE, OTHER_COMMON, groups, parseISO, toISO, prettyDate, daysOld, ageText } from '../../lib/kidsSchedule'
import Icon from '../../components/Icon'
import Svg, { Rect, Path, Circle as SvgCircle } from 'react-native-svg'
import ScreenBackground from '../../components/ScreenBackground'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'
const AMBER = '#B7791F'

// Kids means under 18. The earliest birthday allowed is the day after someone turned 18 today.
function oldestBirthday() { const t = new Date(); return new Date(t.getFullYear() - 18, t.getMonth(), t.getDate() + 1) }

type Kid = { id: string; name: string; birth_date: string; photo_path?: string | null }
type Vax = { id: string; kid_id: string; vaccine_name: string; dose_label: string | null; given_on: string | null; date_precision: string | null }
type Note = { id: string; kid_id: string; visit_date: string; doctor: string | null; specialty?: string | null; facility?: string | null; complaint?: string | null; diagnosis?: string | null; medications?: string | null; next_steps?: string | null; note?: string | null; source?: string | null; created_at: string }
type NFile = { id: string; note_id: string; kid_id: string; path: string; name: string | null; mime: string | null; created_at: string }
type Med = KidMed
type Log = KidLog
const FREQS = ['Once a day', 'Twice a day', '3 times a day', 'Weekly', 'As needed']
type Doc = { id: string; kid_id: string; path: string; title: string; category: string; mime: string | null; created_at: string }
const DOC_CATS = ['Lab result', 'Prescription', "Doctor's note", 'Birth record', 'Other']
type Proof = { id: string; kid_id: string; path: string; created_at: string }
type Prec = 'day' | 'month' | 'year' | 'unknown'
type Result = { d: Date | null; prec: Prec }
type DatePrompt = { title: string; initial: Date; min?: Date; onSave: (r: Result) => void }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const PRECS: { k: Prec; label: string }[] = [{ k: 'day', label: 'Exact date' }, { k: 'month', label: 'Month and year' }, { k: 'year', label: 'Year only' }, { k: 'unknown', label: 'Not sure' }]

// How a saved date is shown. Older records can be approximate, so they carry an est. label.
function givenText(v: { given_on: string | null; date_precision: string | null }) {
  const d = parseISO(v.given_on)
  if (!d || v.date_precision === 'unknown') return 'Date unknown'
  if (v.date_precision === 'month') return `${MONTHS[d.getMonth()]} ${d.getFullYear()} (est.)`
  if (v.date_precision === 'year') return `${d.getFullYear()} (est.)`
  return prettyDate(d)
}

function SupplementBottle({ size = 24, color = '#5C7340' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <Rect x="14" y="3" width="20" height="8" rx="2" />
      <Path d="M18 11v4M24 11v4M30 11v4" />
      <Path d="M18 11v5l-6 4.5a3 3 0 0 0-1 2.3V40a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3V22.8a3 3 0 0 0-1-2.3L30 16v-5" />
      <Path d="M11 38h26" />
      <SvgCircle cx="24" cy="28" r="7" />
      <Path d="M22.5 30.5c.5-2 2-3 3.5-3.5M24.5 24c1.5 1 2 2.5 1.5 3.5-1.2.2-2.4-.3-3-1.4-.3-.9.2-1.7 1.5-2.1z" />
    </Svg>
  )
}

function daysTo18(birth: Date | null) {
  if (!birth) return null
  const t = new Date()
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  const b18 = new Date(birth.getFullYear() + 18, birth.getMonth(), birth.getDate())
  return Math.round((b18.getTime() - today.getTime()) / 86400000)
}
function turnsText(n: number) { return n <= 0 ? 'Turned 18' : n === 1 ? 'Turns 18 tomorrow' : `Turns 18 in ${n} days` }
function relTime(d: Date) {
  const t = new Date()
  const n = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000)
  if (n <= 0) return 'Today'
  if (n === 1) return 'Yesterday'
  if (n < 30) return `${n} days ago`
  if (n < 365) { const m = Math.floor(n / 30); return `${m} ${m === 1 ? 'month' : 'months'} ago` }
  const y = Math.floor(n / 365); return `${y} ${y === 1 ? 'year' : 'years'} ago`
}

export default function KidsScreen({ onBack, onTitle }: { onBack: () => void; onTitle?: (t: string) => void }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((st) => st.session)?.user.id
  const myName = useAuthStore((st) => st.profile)?.full_name || useAuthStore((st) => st.session)?.user.email || 'You'
  const [kids, setKids] = useState<Kid[]>([])
  const [vax, setVax] = useState<Vax[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'detail'>('list')
  const [tab, setTab] = useState<'vaccines' | 'meds' | 'notes' | 'vault' | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [noteOpen, setNoteOpen] = useState(false)
  const [editNote, setEditNote] = useState<Note | null>(null)
  const [nDoctor, setNDoctor] = useState('')
  const [nSpec, setNSpec] = useState('')
  const [nFacility, setNFacility] = useState('')
  const [nComplaint, setNComplaint] = useState('')
  const [nDiag, setNDiag] = useState('')
  const [nMeds, setNMeds] = useState('')
  const [nNext, setNNext] = useState('')
  const [nDate, setNDate] = useState<Date>(new Date())
  const [nText, setNText] = useState('')
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({})
  const [careFilter, setCareFilter] = useState<'all' | 'md' | 'nonmd'>('all')
  const [careSpec, setCareSpec] = useState('all')
  const [careQuery, setCareQuery] = useState('')
  const [careSearch, setCareSearch] = useState(false)
  const [careSort, setCareSort] = useState<'recent' | 'name' | 'specialty'>('recent')
  const [visitId, setVisitId] = useState<string | null>(null)
  const [nfiles, setNfiles] = useState<NFile[]>([])
  const [formFiles, setFormFiles] = useState<{ uri: string; mime: string; name: string }[]>([])
  const [nfUrls, setNfUrls] = useState<Record<string, string>>({})
  const [nfBusy, setNfBusy] = useState(false)
  const warned = useRef<Set<string>>(new Set())
  const [providers, setProviders] = useState<{ provider_id: string; provider_name: string }[]>([])
  const [chat, setChat] = useState<{ providerId: string; name: string; role: string; kidId: string; kidName: string } | null>(null)
  const consented = useRef<Set<string>>(new Set())
  const [avatars, setAvatars] = useState<Record<string, string>>({})
  const [calMonth, setCalMonth] = useState<Date>(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1) })
  const [calDay, setCalDay] = useState<string>(toISO(new Date()))
  const [meds, setMeds] = useState<Med[]>([])
  const [medOpen, setMedOpen] = useState(false)
  const [editMed, setEditMed] = useState<Med | null>(null)
  const [mTimes, setMTimes] = useState<string[]>([])
  const [showTime, setShowTime] = useState(false)
  const [timeVal, setTimeVal] = useState<Date>(new Date(2000, 0, 1, 8, 0))
  const [logs, setLogs] = useState<Log[]>([])
  const [mName, setMName] = useState('')
  const [mKind, setMKind] = useState<'medicine' | 'supplement'>('medicine')
  const [mDose, setMDose] = useState('')
  const [mFreq, setMFreq] = useState('')
  const [mReason, setMReason] = useState('')
  const [proofs, setProofs] = useState<Proof[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [viewer, setViewer] = useState<{ path: string; remove: () => void } | null>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [pending, setPending] = useState<{ uri: string; mime: string; name: string } | null>(null)
  const [dTitle, setDTitle] = useState('')
  const [dCat, setDCat] = useState('Other')
  const [docBusy, setDocBusy] = useState(false)
  const [docOpen, setDocOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)

  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [birth, setBirth] = useState<Date>(new Date())
  const [dp, setDp] = useState<DatePrompt | null>(null)
  const [dpVal, setDpVal] = useState<Date>(new Date())
  const [prec, setPrec] = useState<Prec>('day')
  const [yr, setYr] = useState<number>(new Date().getFullYear())
  const [mon, setMon] = useState<number | null>(null)
  const [showAnd, setShowAnd] = useState(false)
  const [showBirth, setShowBirth] = useState(false)
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherName, setOtherName] = useState('')

  useEffect(() => { load() }, [userId])

  const myProofs = proofs.filter((p) => p.kid_id === sel)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const next: Record<string, string> = {}
      for (const p of [...myProofs, ...docs.filter((d) => d.kid_id === sel && (d.mime || '').startsWith('image'))]) { if (!urls[p.path]) { const u = await signedUrl(p.path); if (u) next[p.path] = u } }
      if (alive && Object.keys(next).length) setUrls((cur) => ({ ...cur, ...next }))
    })()
    return () => { alive = false }
  }, [sel, proofs, docs])

  useEffect(() => {
    if (!userId) return
    ;(async () => {
      try { const { data } = await supabase.rpc('get_doctors_for_patient', { p_patient: userId }); setProviders((data as any[]) || []) } catch {}
    })()
  }, [userId])
  const normName = (x: string) => x.toLowerCase().replace(/\b(dr|dra|md)\b\.?/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
  function messageDoctor(doctor: string | null, specialty: string) {
    if (!kid) return
    const match = doctor ? providers.find((p) => normName(p.provider_name) === normName(doctor)) : undefined
    if (!match) {
      Alert.alert(`${doctor || 'This doctor'} is not connected yet`, `Chat opens once ${doctor || 'the pediatrician'} is connected to your Bridgette account. Share your link with them from the Care Team page, and they will show up here.`)
      return
    }
    const go = () => setChat({ providerId: match.provider_id, name: match.provider_name, role: `For ${kid.name}`, kidId: kid.id, kidName: kid.name })
    if (consented.current.has(`${match.provider_id}:${kid.id}`)) { go(); return }
    Alert.alert(`Message ${match.provider_name} about ${kid.name}`, `Your messages here are about ${kid.name} and are visible to ${match.provider_name}. Only send what you are comfortable sharing. The conversation also shows up in your Messages tab.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: () => { consented.current.add(`${match.provider_id}:${kid.id}`); go() } },
    ])
  }
  useEffect(() => {
    let alive = true
    ;(async () => {
      const next: Record<string, string> = {}
      for (const k of kids) { if (k.photo_path) { const u = await signedUrl(k.photo_path); if (u) next[k.id] = u } }
      if (alive) setAvatars(next)
    })()
    return () => { alive = false }
  }, [kids])
  function Avatar({ k, size }: { k: Kid; size: number }) {
    const u = avatars[k.id]
    return (
      <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
        {u ? <Image source={{ uri: u }} style={{ width: size, height: size }} resizeMode="cover" /> : <Text style={[s.avatarTxt, { fontSize: size * 0.42 }]}>{(k.name || '?').trim().charAt(0).toUpperCase()}</Text>}
      </View>
    )
  }
  async function setPhoto(source: 'camera' | 'library') {
    if (!kid || !userId) return
    try {
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) { Alert.alert('Permission needed', 'Allow access in your phone Settings to add a photo.'); return }
      const opts: any = { quality: 0.6, allowsEditing: true, aspect: [1, 1] }
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync({ ...opts, mediaTypes: ['images'] })
      if (r.canceled || !r.assets?.[0]) return
      const path = `${userId}/kids/${kid.id}/avatar-${Date.now()}.jpg`
      const blob = await (await fetch(r.assets[0].uri)).blob()
      const up = await supabase.storage.from('medical-records').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) throw new Error(up.error.message)
      const old = kid.photo_path
      const { error } = await supabase.from('kids').update({ photo_path: path }).eq('id', kid.id)
      if (error) throw new Error(error.message)
      if (old) supabase.storage.from('medical-records').remove([old])
      tick(); setKids((all) => all.map((x) => (x.id === kid.id ? { ...x, photo_path: path } : x)))
      ev(kid.id, 'child', 'edited', `Photo updated for ${kid.name}`)
    } catch (e: any) {
      Alert.alert('Could not add the photo', String(e?.message || '').includes('photo_path') ? 'Run the updated SQL for kids photos in Supabase first.' : 'Please try again in a moment.')
    }
  }
  function photoMenu() {
    if (!kid) return
    Alert.alert(`${kid.name}'s photo`, undefined, [
      { text: 'Take a photo', onPress: () => setPhoto('camera') },
      { text: 'Choose from photos', onPress: () => setPhoto('library') },
      ...(kid.photo_path ? [{ text: 'Remove photo', style: 'destructive' as const, onPress: async () => {
        const old = kid.photo_path as string
        await supabase.from('kids').update({ photo_path: null }).eq('id', kid.id)
        supabase.storage.from('medical-records').remove([old])
        setKids((all) => all.map((x) => (x.id === kid.id ? { ...x, photo_path: null } : x)))
      } }] : []),
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  function ev(kidId: string, category: string, action: string, title: string, detail?: string) {
    if (userId) logEvent(userId, { kid_id: kidId, kid_name: kids.find((k) => k.id === kidId)?.name || null, category, action, title, detail: detail || null })
  }

  async function load() {
    if (!userId) return
    const k = await supabase.from('kids').select('*').eq('parent_id', userId).order('created_at', { ascending: true })
    if (k.error) { setMissing(true); setLoading(false); return }
    const v = await supabase.from('kid_vaccinations').select('*').eq('parent_id', userId)
    const pr = await supabase.from('kid_proofs').select('*').eq('parent_id', userId).order('created_at', { ascending: true })
    setProofs(pr.error ? [] : ((pr.data as Proof[]) || []))
    const md = await supabase.from('kid_meds').select('*').eq('parent_id', userId).order('created_at', { ascending: true })
    setMeds(md.error ? [] : ((md.data as Med[]) || []))
    const lg = await supabase.from('kid_med_logs').select('*').eq('parent_id', userId).order('taken_at', { ascending: false }).limit(1500)
    setLogs(lg.error ? [] : ((lg.data as Log[]) || []))
    const nt = await supabase.from('kid_notes').select('*').eq('parent_id', userId).order('visit_date', { ascending: false })
    setNotes(nt.error ? [] : ((nt.data as Note[]) || []))
    const nf = await supabase.from('kid_note_files').select('*').eq('parent_id', userId).order('created_at', { ascending: true })
    setNfiles(nf.error ? [] : ((nf.data as NFile[]) || []))
    const dc = await supabase.from('kid_docs').select('*').eq('parent_id', userId).order('created_at', { ascending: false })
    setDocs(dc.error ? [] : ((dc.data as Doc[]) || []))
    setMissing(false)
    const list = (k.data as Kid[]) || []
    setKids(list); setVax((v.data as Vax[]) || [])
    setSel((cur) => (cur && list.some((x) => x.id === cur) ? cur : null))
    setLoading(false)
  }

  const kid = kids.find((k) => k.id === sel) || null
  const birthDate = kid ? parseISO(kid.birth_date) : null
  const age = birthDate ? daysOld(birthDate) : 0
  const is18 = !!birthDate && (daysTo18(birthDate) ?? 1) <= 0
  function lockedNow() {
    if (!is18) return false
    Alert.alert(`${kid?.name || 'Your child'} is 18`, 'You can no longer add or change vaccines, medicines, supplements, visits or documents. They need their own Bridgette account. You can download a copy of their data or invite them to sign up.', [
      { text: 'Invite to sign up', onPress: inviteKid },
      { text: 'Download their data', onPress: downloadKidData },
      { text: 'Close', style: 'cancel' },
    ])
    return true
  }
  const mine = vax.filter((v) => v.kid_id === sel)
  const find = (vaccine: string, dose: string) => mine.find((v) => v.vaccine_name === vaccine && v.dose_label === dose)
  const givenCount = SCHEDULE.filter((d) => find(d.vaccine, d.dose)).length
  const others = mine.filter((v) => !SCHEDULE.some((d) => d.vaccine === v.vaccine_name && d.dose === v.dose_label))

  function askDate(p: DatePrompt) {
    const start = p.min && p.initial.getTime() < p.min.getTime() ? p.min : p.initial
    setDpVal(start); setPrec('day'); setYr(start.getFullYear()); setMon(null); setShowAnd(false); setDp(p)
  }
  function finishDate() {
    if (!dp) return
    let d: Date | null = null
    if (prec === 'day') d = dpVal
    else if (prec === 'month') { if (mon === null) { Alert.alert('Pick a month', 'Choose the month, or switch to Year only.'); return } d = new Date(yr, mon, 1) }
    else if (prec === 'year') d = new Date(yr, 0, 1)
    if (d && birthDate && prec !== 'day' && d.getTime() < birthDate.getTime()) d = birthDate
    const cb = dp.onSave
    setDp(null)
    cb({ d, prec })
  }

  async function saveKid() {
    const n = name.trim()
    if (!n || !userId) { Alert.alert('Add a name', 'Type your child\'s name first.'); return }
    if (birth.getTime() < oldestBirthday().getTime()) { Alert.alert('Kids profiles are for ages 0 to 17', 'This birthday makes them 18 or older. Adults can track their own vaccines in the Vaccines page.'); return }
    if (birth.getTime() > Date.now()) { Alert.alert('Check the birthday', 'The birthday cannot be in the future.'); return }
    const { data, error } = await supabase.from('kids').insert({ parent_id: userId, name: n, birth_date: toISO(birth) }).select().single()
    if (error) { Alert.alert('Could not save', error.message); return }
    tick(); setAdding(false); setShowBirth(false); setName(''); setBirth(new Date())
    if (userId) logEvent(userId, { kid_id: (data as Kid).id, kid_name: n, category: 'child', action: 'added', title: `Added ${n}` })
    setKids((all) => [...all, data as Kid]); setSel((data as Kid).id); setTab(null); setView('detail')
  }

  // A dose cannot be recorded before the child was born, or in the future.
  function okDate(r: Result) {
    const d = r.d
    if (!d) return true
    if (r.prec === 'day' && birthDate && d.getTime() < birthDate.getTime()) { Alert.alert('Check the date', `${kid?.name || 'Your child'} was born on ${prettyDate(birthDate)}, so a dose cannot be recorded before that.`); return false }
    if (d.getTime() > Date.now()) { Alert.alert('Check the date', 'The date cannot be in the future.'); return false }
    return true
  }

  async function markGiven(vaccine: string, dose: string | null, r: Result) {
    if (lockedNow()) return
    if (!kid || !userId || !okDate(r)) return
    const { data, error } = await supabase.from('kid_vaccinations').insert({ kid_id: kid.id, parent_id: userId, vaccine_name: vaccine, dose_label: dose, given_on: r.d ? toISO(r.d) : null, date_precision: r.prec }).select().single()
    if (error) { Alert.alert('Could not save', error.message); return }
    tick(); setVax((all) => [...all, data as Vax])
    ev(kid.id, 'vaccine', 'recorded', `${vaccine}${dose ? ', ' + dose : ''} recorded`, givenText(data as Vax))
  }
  async function changeDate(v: Vax, r: Result) {
    if (!okDate(r)) return
    const patch = { given_on: r.d ? toISO(r.d) : null, date_precision: r.prec }
    setVax((all) => all.map((x) => (x.id === v.id ? { ...x, ...patch } : x)))
    ev(v.kid_id, 'vaccine', 'changed', `${v.vaccine_name}${v.dose_label ? ', ' + v.dose_label : ''} date changed`, givenText({ given_on: patch.given_on, date_precision: patch.date_precision }))
    const { error } = await supabase.from('kid_vaccinations').update(patch).eq('id', v.id)
    if (error) { Alert.alert('Could not save', error.message); load() }
  }
  function recordMenu(v: Vax) {
    const title = `${v.vaccine_name}${v.dose_label ? ', ' + v.dose_label : ''}`
    Alert.alert(title, `Given: ${givenText(v)}`, [
      { text: 'Change date', onPress: () => askDate({ title: 'Date given', initial: parseISO(v.given_on) || new Date(), min: birthDate || undefined, onSave: (r) => changeDate(v, r) }) },
      { text: 'Remove record', style: 'destructive', onPress: () => Alert.alert('Remove this record?', title, [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: async () => { ev(v.kid_id, 'vaccine', 'removed', `${title} record removed`); setVax((all) => all.filter((x) => x.id !== v.id)); await supabase.from('kid_vaccinations').delete().eq('id', v.id) } },
      ]) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  function renameKid() {
    if (!kid) return
    const k = kid
    setTimeout(() => {
      Alert.prompt('Rename', 'Type the name you want to show.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Save', onPress: async (v?: string) => {
          const n = (v || '').trim()
          if (!n || n === k.name) return
          const { error } = await supabase.from('kids').update({ name: n }).eq('id', k.id)
          if (error) { Alert.alert('Could not rename', error.message); return }
          ev(k.id, 'child', 'renamed', `Renamed ${k.name} to ${n}`)
          setKids((all) => all.map((x) => (x.id === k.id ? { ...x, name: n } : x)))
        } },
      ], 'plain-text', k.name)
    }, 350)
  }
  function kidMenu() {
    if (!kid) return
    Alert.alert(kid.name, undefined, [
      { text: 'Rename', onPress: renameKid },
      { text: kid.photo_path ? 'Change photo' : 'Add a photo', onPress: photoMenu },
      { text: 'Download their data', onPress: downloadKidData },
      { text: 'Remove child and records', style: 'destructive', onPress: async () => {
        const r = await confirmIdentity('Confirm it is you to remove this profile')
        if (!r.ok) { if (r.message) Alert.alert('Not removed', r.message); return }
        ev(kid.id, 'child', 'removed', `Removed ${kid.name} and their records`)
        await supabase.from('kids').delete().eq('id', kid.id)
        setSel(null); setView('list'); load()
      } },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  async function addProof(source: 'camera' | 'library') {
    if (!kid || !userId || uploading) return
    try {
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) { Alert.alert('Permission needed', source === 'camera' ? 'Allow camera access in Settings to take a photo of the card.' : 'Allow photo access in Settings to pick a photo of the card.'); return }
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync({ quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
      if (r.canceled || !r.assets?.[0]) return
      setUploading(true)
      const path = `${userId}/kids/${kid.id}/${Date.now()}.jpg`
      const blob = await (await fetch(r.assets[0].uri)).blob()
      const up = await supabase.storage.from('medical-records').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) throw new Error(up.error.message)
      const { data, error } = await supabase.from('kid_proofs').insert({ kid_id: kid.id, parent_id: userId, path }).select().single()
      if (error) throw new Error(error.message)
      tick(); setProofs((all) => [...all, data as Proof])
      ev(kid.id, 'document', 'added', 'Vaccine card photo added')
    } catch (e: any) {
      Alert.alert('Could not add the photo', String(e?.message || '').includes('kid_proofs') ? 'Run the new SQL for vaccine card photos in Supabase first.' : 'Please try again in a moment.')
    } finally { setUploading(false) }
  }
  function proofPicker() {
    Alert.alert('Add a photo of the vaccine card', undefined, [
      { text: 'Take a photo', onPress: () => addProof('camera') },
      { text: 'Choose from photos', onPress: () => addProof('library') },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  function removeProof(p: Proof) {
    Alert.alert('Remove this photo?', 'The photo will be deleted from Bridgette.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { setViewer(null); ev(p.kid_id, 'document', 'removed', 'Vaccine card photo removed'); setProofs((all) => all.filter((x) => x.id !== p.id)); await supabase.from('kid_proofs').delete().eq('id', p.id); await supabase.storage.from('medical-records').remove([p.path]) } },
    ])
  }

  const myMeds = meds.filter((m) => m.kid_id === sel)
  const remindKey = JSON.stringify(meds.map((m) => [m.id, m.active, m.frequency, m.remind_times])) + kids.map((k) => k.name).join(',')
  useEffect(() => {
    if (loading) return
    syncReminders(meds.filter((m) => m.active && (m.remind_times || []).length).map((m) => ({
      id: m.id, kid: kids.find((k) => k.id === m.kid_id)?.name || 'your child', frequency: m.frequency, times: m.remind_times || [],
      weekday: (m.created_at ? new Date(m.created_at) : new Date()).getDay() + 1,
    })))
  }, [remindKey, loading])
  // What needs attention for a child: vaccines whose usual age has come, the next vaccine, and medicines due now.
  function summary(k: Kid) {
    const bd = parseISO(k.birth_date)
    const a = bd ? daysOld(bd) : 0
    const got = vax.filter((v) => v.kid_id === k.id)
    const missing = SCHEDULE.filter((d) => !got.some((v) => v.vaccine_name === d.vaccine && v.dose_label === d.dose))
    const dueVax = missing.filter((d) => a >= d.days)
    const nextD = missing.filter((d) => a < d.days).sort((x, y) => x.days - y.days)[0]
    const next = nextD && bd ? { dose: nextD, date: new Date(bd.getFullYear(), bd.getMonth(), bd.getDate() + nextD.days) } : null
    const dueMeds = meds.filter((m) => m.kid_id === k.id && dueSlots(m, logs).length > 0)
    return { dueVax, next, dueMeds }
  }
  function openMedForm(kind: 'medicine' | 'supplement', m?: Med) {
    if (lockedNow()) return
    setEditMed(m || null); setMKind(m ? (m.kind === 'supplement' ? 'supplement' : 'medicine') : kind)
    setMName(m?.name || ''); setMDose(m?.dosage || ''); setMFreq(m?.frequency || ''); setMReason(m?.reason || '')
    setMTimes(m?.remind_times || []); setShowTime(false)
    setMedOpen(true)
  }
  async function saveMed() {
    const n = mName.trim()
    const word = mKind === 'supplement' ? 'supplement' : 'medicine'
    if (!n || !kid || !userId) { Alert.alert('Add a name', `Type the name of the ${word} first.`); return }
    const times = mFreq && mFreq !== 'As needed' ? mTimes : []
    if (times.length) {
      const ok = await ensurePermission()
      if (!ok) Alert.alert('Notifications are off', 'The medicine is saved, but reminders will not show until you allow notifications for Bridgette in your phone Settings.')
    }
    const fields = { name: n, dosage: mDose.trim() || null, frequency: mFreq || null, reason: mReason.trim() || null, remind_times: times }
    if (editMed) {
      const { error } = await supabase.from('kid_meds').update(fields).eq('id', editMed.id)
      if (error) { Alert.alert('Could not save', error.message.includes('remind') ? 'Run the new SQL for reminders in Supabase first.' : error.message); return }
      tick(); setMeds((all) => all.map((x) => (x.id === editMed.id ? { ...x, ...fields } : x)))
      ev(editMed.kid_id, 'medicine', 'edited', `${n} updated`, [fields.dosage, fields.frequency].filter(Boolean).join(', '))
    } else {
      const { data, error } = await supabase.from('kid_meds').insert({ kid_id: kid.id, parent_id: userId, kind: mKind, ...fields }).select().single()
      if (error) { Alert.alert('Could not save', error.message.includes('kid_meds') || error.message.includes('remind') ? 'Run the new SQL for the Kids medicines in Supabase first.' : error.message); return }
      tick(); setMeds((all) => [...all, data as Med])
      ev(kid.id, 'medicine', 'added', `${n} added (${word})`, [fields.dosage, fields.frequency].filter(Boolean).join(', '))
    }
    setMedOpen(false); setEditMed(null); setMName(''); setMDose(''); setMFreq(''); setMReason('')
  }
  // Ticking a dose adds a log for today. Ticking it again removes it.
  async function toggleSlot(m: Med, key: string, day?: string) {
    if (!userId) return
    tick()
    const realToday = toISO(new Date())
    const today = day || realToday
    const slotLabel = slotsFor(m).find((x) => x.key === key)?.label
    const when = today === realToday ? undefined : `For ${prettyDate(parseISO(today) as Date)}, recorded later`
    const existing = logs.find((l) => l.med_id === m.id && logDay(l) === today && l.slot === key)
    if (existing && key !== 'prn') {
      setLogs((all) => all.filter((l) => l.id !== existing.id))
      await supabase.from('kid_med_logs').delete().eq('id', existing.id)
      ev(m.kid_id, 'dose', 'unmarked', `${m.name} unmarked${slotLabel && key !== 'prn' ? ' (' + slotLabel + ')' : ''}`, today === realToday ? undefined : `For ${prettyDate(parseISO(today) as Date)}`)
      return
    }
    const { data, error } = await supabase.from('kid_med_logs').insert({ kid_id: m.kid_id, med_id: m.id, parent_id: userId, med_name: m.name, kind: m.kind, slot: key, log_date: today }).select().single()
    if (error) { Alert.alert('Could not save', error.message.includes('slot') || error.message.includes('log_date') ? 'Run the new SQL for the Kids medicines in Supabase first.' : error.message); return }
    setLogs((all) => [data as Log, ...all])
    ev(m.kid_id, 'dose', 'given', `${m.name} given${slotLabel && key !== 'prn' ? ' (' + slotLabel + ')' : ''}`, when)
  }
  async function undoLast(m: Med) {
    const today = toISO(new Date())
    const last = logs.find((l) => l.med_id === m.id && logDay(l) === today)
    if (last) { ev(m.kid_id, 'dose', 'unmarked', `${m.name} unmarked`); setLogs((all) => all.filter((l) => l.id !== last.id)); await supabase.from('kid_med_logs').delete().eq('id', last.id) }
  }

  function medMenu(m: Med) {
    Alert.alert(m.name, undefined, [
      { text: 'Edit', onPress: () => openMedForm(m.kind === 'supplement' ? 'supplement' : 'medicine', m) },
      ...(logs.some((l) => l.med_id === m.id && logDay(l) === toISO(new Date())) ? [{ text: 'Undo last given', onPress: () => undoLast(m) }] : []),
      { text: m.active ? 'Mark as stopped' : 'Mark as taking again', onPress: async () => { ev(m.kid_id, 'medicine', m.active ? 'stopped' : 'resumed', `${m.name} ${m.active ? 'marked as stopped' : 'marked as taking again'}`); setMeds((all) => all.map((x) => (x.id === m.id ? { ...x, active: !m.active } : x))); await supabase.from('kid_meds').update({ active: !m.active }).eq('id', m.id) } },
      { text: 'Remove from list', style: 'destructive', onPress: () => Alert.alert('Remove from the list?', m.name, [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: async () => { ev(m.kid_id, 'medicine', 'removed', `${m.name} removed from the list`); setMeds((all) => all.filter((x) => x.id !== m.id)); await supabase.from('kid_meds').delete().eq('id', m.id) } },
      ]) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  // Activity log: a month calendar of what was taken or missed, and a day view where past days can still be logged.
  function renderActivity(kind: string, list: Med[]) {
    if (!kid || !birthDate) return null
    const realToday = toISO(new Date())
    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const plan = (iso: string) => {
      const day = parseISO(iso) as Date
      return list.filter((m) => {
        if (m.frequency === 'As needed') return logs.some((l) => l.med_id === m.id && logDay(l) === iso)
        const started = m.created_at ? toISO(new Date(m.created_at)) : iso
        if (iso < started) return logs.some((l) => l.med_id === m.id && logDay(l) === iso)
        if (!m.active) return logs.some((l) => l.med_id === m.id && logDay(l) === iso)
        return scheduledToday(m, day)
      })
    }
    const status = (iso: string): 'none' | 'done' | 'part' | 'missed' | 'open' => {
      let exp = 0, got = 0
      for (const m of plan(iso)) {
        const sl = slotsFor(m)
        const tk = takenKeys(logs, m.id, iso)
        exp += sl.length
        got += sl.filter((x) => tk.has(x.key)).length
      }
      if (!exp) return 'none'
      if (got >= exp) return 'done'
      if (got > 0) return 'part'
      return iso < realToday ? 'missed' : 'open'
    }
    const y = calMonth.getFullYear(), mo = calMonth.getMonth()
    const first = new Date(y, mo, 1).getDay()
    const total = new Date(y, mo + 1, 0).getDate()
    const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)]
    while (cells.length % 7) cells.push(null)
    const birthMonth = new Date(birthDate.getFullYear(), birthDate.getMonth(), 1)
    const canPrev = calMonth.getTime() > birthMonth.getTime()
    const nowMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    const canNext = calMonth.getTime() < nowMonth.getTime()
    const selDate = parseISO(calDay) as Date
    const dayMeds = plan(calDay)
    const isToday = calDay === realToday
    const colorFor = (st: string) => (st === 'done' ? GREEN : st === 'part' ? AMBER : st === 'missed' ? '#B8442E' : 'transparent')
    return (
      <>
        <Text style={s.ageHead}>Activity log</Text>
        <View style={s.block}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <TouchableOpacity disabled={!canPrev} onPress={() => { tick(); setCalMonth(new Date(y, mo - 1, 1)) }} style={[s.calNav, !canPrev && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Previous month"><Icon name="back" size={16} color={GREEN} /></TouchableOpacity>
            <Text style={s.calTitle}>{MONTHS[mo]} {y}</Text>
            <TouchableOpacity disabled={!canNext} onPress={() => { tick(); setCalMonth(new Date(y, mo + 1, 1)) }} style={[s.calNav, !canNext && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Next month"><Icon name="forward" size={16} color={GREEN} /></TouchableOpacity>
          </View>
          <View style={{ paddingHorizontal: 10, paddingBottom: 10 }}>
            <View style={s.calRow}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <Text key={i} style={s.calDow}>{d}</Text>)}</View>
            {Array.from({ length: cells.length / 7 }, (_, w) => (
              <View key={w} style={s.calRow}>
                {cells.slice(w * 7, w * 7 + 7).map((c, i) => {
                  if (!c) return <View key={i} style={s.calCell} />
                  const iso = toISO(new Date(y, mo, c))
                  const out = iso > realToday || iso < toISO(birthDate)
                  const st = out ? 'none' : status(iso)
                  const on = iso === calDay
                  return (
                    <TouchableOpacity key={i} disabled={out} style={[s.calCell, on && s.calSel]} onPress={() => { tick(); setCalDay(iso) }} accessibilityRole="button" accessibilityLabel={`${c} ${MONTHS[mo]}`}>
                      <Text style={[s.calNum, out && { color: '#B8B2A5' }, iso === realToday && { fontFamily: 'DMSans-Bold', color: GREEN }]}>{c}</Text>
                      <View style={[s.calDot, { backgroundColor: colorFor(st) }, st === 'open' && { borderWidth: 1.5, borderColor: '#B8AE9E' }]} />
                    </TouchableOpacity>
                  )
                })}
              </View>
            ))}
            <View style={s.legend}>
              <View style={s.legItem}><View style={[s.calDot, { backgroundColor: GREEN }]} /><Text style={s.legTxt}>All given</Text></View>
              <View style={s.legItem}><View style={[s.calDot, { backgroundColor: AMBER }]} /><Text style={s.legTxt}>Some given</Text></View>
              <View style={s.legItem}><View style={[s.calDot, { backgroundColor: '#B8442E' }]} /><Text style={s.legTxt}>Missed</Text></View>
            </View>
          </View>
        </View>
        <Text style={s.ageHead}>{isToday ? 'Today' : `${DOW[selDate.getDay()]}, ${prettyDate(selDate)}`}</Text>
        <View style={s.block}>
          {!dayMeds.length ? <Text style={s.calEmpty}>Nothing was scheduled this day. Add a {kind} above and it will show here.</Text> : dayMeds.map((m, i) => {
            const tk = takenKeys(logs, m.id, calDay)
            const prn = m.frequency === 'As needed'
            const cnt = logs.filter((l) => l.med_id === m.id && logDay(l) === calDay).length
            return (
              <View key={m.id} style={[s.row, i > 0 && s.divider, { alignItems: 'center' }]}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[s.vName, { flexShrink: 1 }]}>{m.name}</Text>
                  <View style={[s.slotRow, { marginTop: 0, justifyContent: 'flex-end' }]}>
                    {prn ? (
                      <>
                        <TouchableOpacity onPress={() => toggleSlot(m, 'prn', calDay)} accessibilityRole="button"><Text style={[s.slotTxt, { color: cnt > 0 ? GREEN : MUTED }]}>{cnt > 0 ? `Given ${cnt} ${cnt === 1 ? 'time' : 'times'}` : 'Mark as given'}</Text></TouchableOpacity>
                      </>
                    ) : slotsFor(m).map((sl) => {
                      const on = tk.has(sl.key)
                      return (
                        <TouchableOpacity key={sl.key} onPress={() => toggleSlot(m, sl.key, calDay)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${m.name} ${sl.label} on ${prettyDate(selDate)}`}>
                          <Text style={[s.slotTxt, { color: on ? GREEN : MUTED }]}>{sl.label}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                </View>
              </View>
            )
          })}
        </View>
        <Text style={s.calNote}>Missed a day? Tap it and tick what was given. Every change is also saved in the Activity log under Settings.</Text>
      </>
    )
  }

  function MedRow({ m, first }: { m: Med; first: boolean }) {
    const sub = [m.dosage, m.frequency].filter(Boolean).join('  |  ')
    const today = toISO(new Date())
    const taken = takenKeys(logs, m.id, today)
    const prn = m.frequency === 'As needed'
    const prnCount = logs.filter((l) => l.med_id === m.id && logDay(l) === today).length
    const slots = slotsFor(m)
    const single = m.active && !prn && slots.length === 1
    const on1 = single && taken.has(slots[0].key)
    return (
      <View style={[s.row, !first && s.divider, { alignItems: 'flex-start' }]}>
        {single && (
          <TouchableOpacity style={{ paddingTop: 1 }} onPress={() => toggleSlot(m, slots[0].key)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="checkbox" accessibilityState={{ checked: on1 }} accessibilityLabel={`${m.name} given`}>
            <View style={[s.slotBox, { width: 24, height: 24, borderRadius: 7 }, on1 && s.slotBoxOn]}>{on1 && <Icon name="ok" size={14} color="#FFFFFF" />}</View>
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }}>
          <TouchableOpacity onPress={() => openMedForm(m.kind === 'supplement' ? 'supplement' : 'medicine', m)} accessibilityRole="button" accessibilityLabel={`Edit ${m.name}`}>
            <Text style={[s.vName, on1 && s.struck]}>{m.name}</Text>
            {sub || (single && slots[0].time) ? <Text style={[s.vSub, on1 && s.struck]}>{[sub, single && slots[0].time ? slots[0].label : ''].filter(Boolean).join('  |  ')}</Text> : null}
          </TouchableOpacity>
          {m.reason ? <Text style={s.vSub}>For: {m.reason}</Text> : null}
          {m.active && !prn && slots.length > 1 && (
            <View style={s.slotRow}>
              {slots.map((sl) => {
                const on = taken.has(sl.key)
                return (
                  <TouchableOpacity key={sl.key} style={[s.slotBtn, on && s.slotOn]} onPress={() => toggleSlot(m, sl.key)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${m.name} ${sl.label}`}>
                    <View style={[s.slotBox, on && s.slotBoxOn]}>{on && <Icon name="ok" size={12} color="#FFFFFF" />}</View>
                    <Text style={[s.slotTxt, on && { color: GREEN }]}>{sl.label}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>
          )}
          {m.active && prn && (
            <View style={s.slotRow}>
              <TouchableOpacity style={s.slotBtn} onPress={() => toggleSlot(m, 'prn')} accessibilityRole="button"><View style={s.slotBox} /><Text style={s.slotTxt}>Mark as given</Text></TouchableOpacity>
              {prnCount > 0 && <Text style={s.takenTxt}>Given {prnCount} {prnCount === 1 ? 'time' : 'times'} today</Text>}
            </View>
          )}
        </View>
        <TouchableOpacity style={s.dots} onPress={() => medMenu(m)} accessibilityRole="button" accessibilityLabel={`More options for ${m.name}`}><View style={s.dot} /><View style={s.dot} /><View style={s.dot} /></TouchableOpacity>
      </View>
    )
  }

  const myDocs = docs.filter((d) => d.kid_id === sel)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const next: Record<string, string> = {}
      for (const f of nfiles) { if ((f.mime || '').startsWith('image') && !nfUrls[f.path]) { const u = await signedUrl(f.path); if (u) next[f.path] = u } }
      if (alive && Object.keys(next).length) setNfUrls((cur) => ({ ...cur, ...next }))
    })()
    return () => { alive = false }
  }, [nfiles])
  async function uploadNoteFile(noteId: string, kidId: string, it: { uri: string; mime: string; name: string }) {
    if (!userId) return false
    const ext = it.mime.includes('pdf') ? 'pdf' : 'jpg'
    const path = `${userId}/kids/${kidId}/notes/${noteId}/${Date.now()}-${Math.floor(Math.random() * 1000)}.${ext}`
    const blob = await (await fetch(it.uri)).blob()
    const up = await supabase.storage.from('medical-records').upload(path, blob, { contentType: it.mime })
    if (up.error) throw new Error(up.error.message)
    const { data, error } = await supabase.from('kid_note_files').insert({ note_id: noteId, kid_id: kidId, parent_id: userId, path, name: it.name, mime: it.mime }).select().single()
    if (error) throw new Error(error.message)
    setNfiles((all) => [...all, data as NFile])
    ev(kidId, 'document', 'added', 'Proof added to a care team visit', it.name)
    return true
  }
  async function chooseNoteFile(source: 'camera' | 'library' | 'file'): Promise<{ uri: string; mime: string; name: string } | null> {
    try {
      if (source === 'file') {
        const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true })
        if (r.canceled || !r.assets?.[0]) return null
        const a = r.assets[0]
        return { uri: a.uri, mime: a.mimeType || 'application/pdf', name: a.name || 'File' }
      }
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) { Alert.alert('Permission needed', source === 'camera' ? 'Allow camera access in Settings to take a photo.' : 'Allow photo access in Settings to pick a photo.'); return null }
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync({ quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
      if (r.canceled || !r.assets?.[0]) return null
      return { uri: r.assets[0].uri, mime: 'image/jpeg', name: 'Photo.jpg' }
    } catch { Alert.alert('Could not open that', 'Please try again in a moment.'); return null }
  }
  // forNote: attach right away to a saved visit. Otherwise keep it in the form until the visit is saved.
  function noteFilePicker(forNote?: Note) {
    const run = async (src: 'camera' | 'library' | 'file') => {
      const it = await chooseNoteFile(src)
      if (!it) return
      if (!forNote) { setFormFiles((all) => [...all, it]); return }
      setNfBusy(true)
      try { await uploadNoteFile(forNote.id, forNote.kid_id, it); tick() }
      catch (e: any) { Alert.alert('Could not add the file', String(e?.message || '').includes('kid_note_files') ? 'Run the updated SQL for visit proof in Supabase first.' : 'Please try again in a moment.') }
      finally { setNfBusy(false) }
    }
    Alert.alert('Add proof', 'A photo or file of the doctor\'s note, prescription or result.', [
      { text: 'Take a photo', onPress: () => run('camera') },
      { text: 'Choose from photos', onPress: () => run('library') },
      { text: 'Choose a PDF or file', onPress: () => run('file') },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  async function openNoteFile(f: NFile) {
    const u = nfUrls[f.path] || (await signedUrl(f.path))
    if (u) Linking.openURL(u).catch(() => Alert.alert('Could not open the file'))
  }
  function removeNoteFile(f: NFile) {
    Alert.alert('Remove this file?', f.name || undefined, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { ev(f.kid_id, 'document', 'removed', 'Proof removed from a care team visit', f.name || undefined); setNfiles((all) => all.filter((x) => x.id !== f.id)); await supabase.from('kid_note_files').delete().eq('id', f.id); supabase.storage.from('medical-records').remove([f.path]) } },
    ])
  }

  function openNoteForm(n?: Note, pre?: Partial<Note>) {
    if (lockedNow()) return
    setFormFiles([])
    setEditNote(n || null); setNDoctor(n?.doctor || pre?.doctor || ''); setNSpec(n?.specialty || pre?.specialty || ''); setNFacility(n?.facility || pre?.facility || '')
    setNComplaint(n?.complaint || ''); setNDiag(n?.diagnosis || ''); setNMeds(n?.medications || ''); setNNext(n?.next_steps || ''); setNText(n?.note || '')
    setNDate(n ? (parseISO(n.visit_date) || new Date()) : new Date())
    setNoteOpen(true)
  }
  async function saveNote() {
    if (!kid || !userId) return
    const complaint = nComplaint.trim()
    if (!complaint) { Alert.alert('Add what it was for', 'Type the reason for the visit, like fever or check-up.'); return }
    if (nDate.getTime() > Date.now()) { Alert.alert('Check the date', 'The visit date cannot be in the future.'); return }
    if (birthDate && nDate.getTime() < birthDate.getTime()) { Alert.alert('Check the date', `${kid.name} was born on ${prettyDate(birthDate)}, so a visit cannot be before that.`); return }
    const v = (x: string) => x.trim() || null
    const fields = { visit_date: toISO(nDate), complaint, diagnosis: v(nDiag), doctor: v(nDoctor), specialty: v(nSpec), facility: v(nFacility), medications: v(nMeds), next_steps: v(nNext), note: v(nText) }
    if (editNote) {
      const { error } = await supabase.from('kid_notes').update(fields).eq('id', editNote.id)
      if (error) { Alert.alert('Could not save', error.message.includes('column') ? 'Run the updated SQL for the doctor notes in Supabase first.' : error.message); return }
      setNotes((all) => all.map((x) => (x.id === editNote.id ? { ...x, ...fields } : x)))
      for (const it of formFiles) { try { await uploadNoteFile(editNote.id, kid.id, it) } catch {} }
      ev(kid.id, 'note', 'edited', `Care team visit updated: ${complaint}`, prettyDate(nDate))
    } else {
      const { data, error } = await supabase.from('kid_notes').insert({ kid_id: kid.id, parent_id: userId, ...fields }).select().single()
      if (error) { Alert.alert('Could not save', error.message.includes('kid_notes') || error.message.includes('column') ? 'Run the updated SQL for the doctor notes in Supabase first.' : error.message); return }
      setNotes((all) => [data as Note, ...all])
      let failed = 0
      for (const it of formFiles) { try { await uploadNoteFile((data as Note).id, kid.id, it) } catch { failed++ } }
      if (failed) Alert.alert('Visit saved', 'Some files could not be added. Open the visit and add them again.')
      ev(kid.id, 'note', 'added', `Care team visit added: ${complaint}`, [fields.doctor, prettyDate(nDate)].filter(Boolean).join(', '))
    }
    tick(); setNoteOpen(false); setEditNote(null)
  }
  const [docEdit, setDocEdit] = useState<{ ids: string[]; name: string; spec: string; fac: string } | null>(null)
  const [docEditBusy, setDocEditBusy] = useState(false)
  async function saveDocEdit() {
    if (!docEdit || !kid) return
    setDocEditBusy(true)
    const v = (x: string) => x.trim() || null
    const fields = { doctor: v(docEdit.name), specialty: v(docEdit.spec), facility: v(docEdit.fac) }
    const { error } = await supabase.from('kid_notes').update(fields).in('id', docEdit.ids)
    setDocEditBusy(false)
    if (error) { Alert.alert('Could not save', error.message); return }
    setNotes((all) => all.map((x) => (docEdit.ids.includes(x.id) ? { ...x, ...fields } : x)))
    ev(kid.id, 'note', 'edited', `Care team doctor updated: ${fields.doctor || 'Doctor not named'}`, '')
    setDocEdit(null)
  }
  function noteMenu(n: Note) {
    Alert.alert(n.complaint || 'Visit', prettyDate(parseISO(n.visit_date) || new Date()), [
      { text: 'Edit', onPress: () => openNoteForm(n) },
      { text: 'Remove visit', style: 'destructive', onPress: () => Alert.alert('Remove this visit?', undefined, [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: async () => { ev(n.kid_id, 'note', 'removed', 'Care team visit removed', prettyDate(parseISO(n.visit_date) || new Date())); setNotes((all) => all.filter((x) => x.id !== n.id)); await supabase.from('kid_notes').delete().eq('id', n.id) } },
      ]) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  // A plain-text copy of everything saved for a child, for when they turn 18 or want their own copy.
  function inviteKid() {
    if (!kid) return
    ev(kid.id, 'share', 'invited', `Invited ${kid.name} to sign up`)
    Share.share({ message: `Hi ${kid.name}, you are 18 now, so you can have your own Bridgette account. Sign up at bridgette.com.ph so your health story is yours. I will keep a copy of your records for you.` }).catch(() => {})
  }
  function downloadKidData() {
    if (!kid || !birthDate) return
    const k = kid
    const vs = vax.filter((v) => v.kid_id === k.id).map((v) => `- ${v.vaccine_name}${v.dose_label ? ', ' + v.dose_label : ''}: ${givenText(v)}`)
    const ms = meds.filter((m) => m.kid_id === k.id).map((m) => `- ${m.name} (${m.kind})${[m.dosage, m.frequency].filter(Boolean).length ? ': ' + [m.dosage, m.frequency].filter(Boolean).join(', ') : ''}${m.reason ? '. For: ' + m.reason : ''}${m.active ? '' : ' [stopped]'}`)
    const ns = notes.filter((n) => n.kid_id === k.id).map((n) => `- ${prettyDate(parseISO(n.visit_date) || new Date())}${n.doctor ? ', ' + n.doctor : ''}${n.facility ? ' (' + n.facility + ')' : ''}: ${[n.complaint, n.diagnosis && 'Diagnosis: ' + n.diagnosis, n.medications && 'Medicines: ' + n.medications, n.next_steps && 'Next steps: ' + n.next_steps, n.note].filter(Boolean).join('. ')}`)
    const ds = docs.filter((d) => d.kid_id === k.id).map((d) => `- ${d.title} (${d.category})`)
    const msg = `Health records for ${k.name}\nBorn ${prettyDate(birthDate)}\n\nVaccines:\n${vs.join('\n') || '- None'}\n\nMedicines and supplements:\n${ms.join('\n') || '- None'}\n\nCare team visits:\n${ns.join('\n') || '- None'}\n\nDocuments in the vault (files stay in Bridgette):\n${ds.join('\n') || '- None'}\n\nFrom Bridgette for Kids.`
    ev(k.id, 'share', 'downloaded', `Downloaded ${k.name}'s data`)
    Share.share({ message: msg }).catch(() => {})
  }
  useEffect(() => {
    if (view !== 'detail' || !kid || !birthDate) return
    const n = daysTo18(birthDate)
    if (n === null || n > 30 || warned.current.has(kid.id)) return
    warned.current.add(kid.id)
    Alert.alert(`${kid.name} ${n <= 0 ? 'has turned 18' : n === 1 ? 'turns 18 tomorrow' : `turns 18 in ${n} days`}`, n <= 0 ? `${kid.name} is 18, so you can no longer add or change their records. They need their own Bridgette account.\n\nInvite them to sign up, and download a copy of their data for them.` : `When ${kid.name} turns 18, you will no longer have access to their records. They need to create their own Bridgette account, and what you saved here (vaccines, medicines, supplements, care team visits and vault documents) will be transferred to them.\n\nYou can download a copy of their data now, or invite them to sign up.`, [
      { text: 'Invite to sign up', onPress: inviteKid },
      { text: 'Download their data', onPress: downloadKidData },
      { text: 'Later', style: 'cancel' },
    ])
  }, [view, sel])
  useEffect(() => { syncTurning18(kids.map((k) => ({ id: k.id, name: k.name, birth: k.birth_date }))) }, [kids])

  async function pickDoc(source: 'camera' | 'library' | 'file') {
    try {
      if (source === 'file') {
        const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true })
        if (r.canceled || !r.assets?.[0]) return
        const a = r.assets[0]
        setPending({ uri: a.uri, mime: a.mimeType || 'application/pdf', name: a.name || 'Document' }); setDTitle((a.name || '').replace(/\.[^.]+$/, '')); setDCat('Other'); setTimeout(() => setDocOpen(true), 350)
        return
      }
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!perm.granted) { Alert.alert('Permission needed', source === 'camera' ? 'Allow camera access in Settings to take a photo.' : 'Allow photo access in Settings to pick a photo.'); return }
      const r = source === 'camera' ? await ImagePicker.launchCameraAsync({ quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
      if (r.canceled || !r.assets?.[0]) return
      setPending({ uri: r.assets[0].uri, mime: 'image/jpeg', name: 'Photo.jpg' }); setDTitle(''); setDCat('Other'); setTimeout(() => setDocOpen(true), 350)
    } catch { Alert.alert('Could not open that', 'Please try again in a moment.') }
  }
  function docPicker() {
    if (lockedNow()) return
    Alert.alert('Add to the vault', undefined, [
      { text: 'Take a photo', onPress: () => pickDoc('camera') },
      { text: 'Choose from photos', onPress: () => pickDoc('library') },
      { text: 'Choose a PDF or file', onPress: () => pickDoc('file') },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  async function saveDoc() {
    if (!pending || !kid || !userId || docBusy) return
    const title = dTitle.trim() || dCat
    setDocBusy(true)
    try {
      const ext = pending.mime.includes('pdf') ? 'pdf' : 'jpg'
      const path = `${userId}/kids/${kid.id}/docs/${Date.now()}.${ext}`
      const blob = await (await fetch(pending.uri)).blob()
      const up = await supabase.storage.from('medical-records').upload(path, blob, { contentType: pending.mime })
      if (up.error) throw new Error(up.error.message)
      const { data, error } = await supabase.from('kid_docs').insert({ kid_id: kid.id, parent_id: userId, path, title, category: dCat, mime: pending.mime }).select().single()
      if (error) throw new Error(error.message)
      tick(); setDocs((all) => [data as Doc, ...all]); setDocOpen(false); setPending(null)
      ev(kid.id, 'document', 'added', `${title} added to the vault`, dCat)
    } catch (e: any) {
      Alert.alert('Could not save', String(e?.message || '').includes('kid_docs') ? 'Run the new SQL for the vault in Supabase first.' : 'Please try again in a moment.')
    } finally { setDocBusy(false) }
  }
  async function openDoc(d: Doc) {
    if ((d.mime || '').startsWith('image')) { setViewer({ path: d.path, remove: () => removeDoc(d) }); return }
    const u = await signedUrl(d.path)
    if (u) Linking.openURL(u).catch(() => Alert.alert('Could not open the file'))
  }
  function removeDoc(d: Doc) {
    Alert.alert('Remove from the vault?', d.title, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => { setViewer(null); ev(d.kid_id, 'document', 'removed', `${d.title} removed from the vault`); setDocs((all) => all.filter((x) => x.id !== d.id)); await supabase.from('kid_docs').delete().eq('id', d.id); await supabase.storage.from('medical-records').remove([d.path]) } },
    ])
  }
  function docMenu(d: Doc) {
    Alert.alert(d.title, d.category, [
      { text: 'Open', onPress: () => openDoc(d) },
      { text: 'Remove from the vault', style: 'destructive', onPress: () => removeDoc(d) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  function shareWithDoctor() {
    if (!kid || !birthDate) return
    ev(kid.id, 'share', 'shared', 'Opened Share with the doctor')
    Alert.alert('Share with the doctor', `This sends ${kid.name}'s vaccine, medicine, supplement and care team list as a message, outside Bridgette. Pick your child's doctor in the next step, and only send it to them.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: () => {
        const lines: string[] = []
        for (const d of SCHEDULE) { const r = find(d.vaccine, d.dose); if (r) lines.push(`- ${d.vaccine}, ${d.dose}: ${givenText(r)}`) }
        for (const o of others) lines.push(`- ${o.vaccine_name}: ${givenText(o)}`)
        const missing = SCHEDULE.length - givenCount
        const taking = myMeds.filter((m) => m.active).map((m) => `- ${m.name}${[m.dosage, m.frequency].filter(Boolean).length ? ' (' + [m.dosage, m.frequency].filter(Boolean).join(', ') + ')' : ''}`)
        const msg = `Immunization record for ${kid.name}\nBorn ${prettyDate(birthDate)} (${ageText(age)})\n\nGiven:\n${lines.length ? lines.join('\n') : '- None recorded yet'}\n\nNot yet recorded: ${missing} of ${SCHEDULE.length} usual doses\n\nMedicines and supplements now:\n${taking.length ? taking.join('\n') : '- None listed'}${myNotes.length ? `\n\nCare team visits (typed by the parent):\n${myNotes.slice(0, 5).map((x) => `- ${prettyDate(parseISO(x.visit_date) || new Date())}${x.doctor ? ', ' + x.doctor : ''}: ${[x.complaint, x.diagnosis && 'Diagnosis: ' + x.diagnosis, x.next_steps && 'Next steps: ' + x.next_steps].filter(Boolean).join('. ') || x.note || ''}`).join('\n')}` : ''}\n\nShared from Bridgette.`
        Share.share({ message: msg }).catch(() => {})
      } },
    ])
  }

  function Row({ vaccine, dose, days }: { vaccine: string; dose: string; days: number }) {
    const rec = find(vaccine, dose)
    const due = birthDate ? new Date(birthDate.getFullYear(), birthDate.getMonth(), birthDate.getDate() + days) : null
    const ready = age >= days
    return (
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.vName}>{vaccine}</Text>
          <Text style={s.vSub}>{dose}</Text>
        </View>
        {rec ? (
          <TouchableOpacity style={s.givenWrap} onPress={() => recordMenu(rec)} accessibilityRole="button" accessibilityLabel={`${vaccine} ${dose} given. Options`}>
            <View style={s.tick}><Icon name="ok" size={14} color="#FFFFFF" /></View>
            <Text style={s.givenTxt}>{givenText(rec)}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={[s.markBtn, ready && s.markDue, is18 && { opacity: 0.45 }]} onPress={() => askDate({ title: `${vaccine}, ${dose}`, initial: new Date(), min: birthDate || undefined, onSave: (r) => markGiven(vaccine, dose, r) })} accessibilityRole="button">
            <Text style={[s.markTxt, ready && { color: AMBER }]}>{ready ? 'Due now' : due ? `Around ${prettyDate(due)}` : 'Mark given'}</Text>
          </TouchableOpacity>
        )}
      </View>
    )
  }

  const backRef = useRef<() => boolean>(() => false)
  backRef.current = () => {
    if (visitId) { setVisitId(null); return true }
    if (tab) { setTab(null); return true }
    return false
  }
  useEffect(() => {
    subBack.current = () => backRef.current()
    return () => { subBack.current = null }
  }, [])

  function renderVisit() {
        const vn = notes.find((x) => x.id === visitId) || null
        const vd = vn ? (parseISO(vn.visit_date) || new Date()) : new Date()
        const splitList = (v?: string | null) => (v || '').split(/\n|;/).map((x) => x.trim()).filter(Boolean)
        const dx = splitList(vn?.diagnosis)
        const meds = splitList(vn?.medications)
        const steps = splitList(vn?.next_steps)
        const files = vn ? nfiles.filter((f) => f.note_id === vn.id) : []
        const initialsOf = (nm: string) => nm.replace(/^(Dr\.|Dra\.|Coach)\s+/i, '').replace(/,.*$/, '').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?'
        const Head = ({ icon, label, count }: { icon: string; label: string; count?: number }) => (
          <View style={s.vsHead}><Icon name={icon as any} size={14} color="#5C7340" /><Text style={s.vsHeadTxt}>{label}</Text>{count !== undefined && <View style={s.vsCount}><Text style={s.vsCountTxt}>{count}</Text></View>}</View>
        )
    if (!vn) return null
    return (
      <>
                  <View style={s.vsCard}>
                    <View style={s.vsDoctor}>
                      <View style={[s.cAvatar, { width: 56, height: 56, borderRadius: 28 }]}><Text style={[s.cAvatarTxt, { fontSize: 18 }]}>{vn.doctor ? initialsOf(vn.doctor) : '?'}</Text></View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.cName}>{vn.doctor || 'Doctor not named'}</Text>
                        {vn.specialty ? <Text style={s.cRole}>{vn.specialty.toUpperCase()}</Text> : null}
                        <View style={s.metaRow}>{vn.facility ? <Text style={s.noteFacility}>{vn.facility}</Text> : null}<View style={[s.selfBadge, vn.source === 'verified' && s.verBadge]}><Text style={[s.selfBadgeTxt, vn.source === 'verified' && s.verBadgeTxt]}>{vn.source === 'verified' ? 'Verified' : vn.source === 'share_link' ? 'Doctor added via share link' : 'Self-added'}</Text></View></View>
                      </View>
                    </View>

                    <View style={s.vsTop}>
                      <Text style={s.vsTitle}>{vn.complaint || 'Visit'}</Text>
                      <Text style={[s.noteDate, { fontSize: 12.5 }]}>{prettyDate(vd)}  ·  {relTime(vd)}</Text>
                    </View>

                    {dx.length > 0 && (
                      <View style={s.vsSection}>
                        <Head icon="diagnosis" label="Diagnosis" />
                        <View style={s.dxWrap}>{dx.map((d, i) => <View key={i} style={s.dxChip}><Text style={s.dxTxt}>{d}</Text></View>)}</View>
                      </View>
                    )}

                    {!!vn.note && (
                      <View style={s.vsSection}>
                        <Head icon="record" label="Note" />
                        <Text style={s.vsBody}>{vn.note}</Text>
                      </View>
                    )}

                    {meds.length > 0 && (
                      <View style={s.vsSection}>
                        <Head icon="medication" label="Prescribed Meds" count={meds.length} />
                        {meds.map((m, i) => <Text key={i} style={s.vsMed}>{m}</Text>)}
                      </View>
                    )}

                    <View style={s.vsSection}>
                      <Head icon="record" label="Attached files" count={files.length} />
                      {files.length === 0 && <Text style={[s.vsBody, { color: '#8A8C82' }]}>No photo or file added yet. Add a picture of the doctor's note, prescription or result as proof.</Text>}
                      {files.map((f) => {
                        const img = (f.mime || '').startsWith('image') && nfUrls[f.path]
                        return (
                          <TouchableOpacity key={f.id} style={s.vsFile} onPress={() => openNoteFile(f)} onLongPress={() => removeNoteFile(f)} accessibilityRole="button" accessibilityLabel={`Open ${f.name || 'file'}`}>
                            <View style={s.vsFileIcon}>{img ? <Image source={{ uri: nfUrls[f.path] }} style={{ width: 44, height: 44 }} resizeMode="cover" /> : <Icon name="record" size={22} color={GREEN} />}</View>
                            <View style={{ flex: 1 }}>
                              <Text style={s.vsFileName} numberOfLines={2}>{f.name || 'File'}</Text>
                              <Text style={s.vSub}>{(f.mime || '').includes('pdf') ? 'PDF' : 'Photo'}  ·  Added by you</Text>
                            </View>
                            <TouchableOpacity onPress={() => removeNoteFile(f)} accessibilityRole="button" accessibilityLabel="Remove file" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><Icon name="close" size={16} color={MUTED} /></TouchableOpacity>
                            <Icon name="forward" size={16} color={MUTED} />
                          </TouchableOpacity>
                        )
                      })}
                      <TouchableOpacity style={s.proofAdd} onPress={() => noteFilePicker(vn)} disabled={nfBusy} accessibilityRole="button">{nfBusy ? <ActivityIndicator color={GREEN} /> : <Text style={s.cAddTxt}>+ Add a photo or file</Text>}</TouchableOpacity>
                      <Text style={s.vsHint}>Added by you, so it counts as your own record. Long press a file to remove it.</Text>
                    </View>

                    {steps.length > 0 && (
                      <View style={[s.vsSection, { borderBottomWidth: 0 }]}>
                        <Head icon="notes" label="Next steps" />
                        {steps.map((st, i) => <View key={i} style={s.bulletRow}><Text style={s.bulletDot}>{'\u2022'}</Text><Text style={s.bulletTxt}>{st}</Text></View>)}
                      </View>
                    )}
                  </View>

                  <TouchableOpacity style={[s.addFill, is18 && { backgroundColor: '#C9C6BC' }]} onPress={() => { const n = vn; setVisitId(null); setTimeout(() => openNoteForm(n), 350) }} accessibilityRole="button"><Text style={s.addFillTxt}>Edit visit</Text></TouchableOpacity>
                  <TouchableOpacity style={s.cancel} onPress={() => { const n = vn; Alert.alert('Remove this visit?', n.complaint || undefined, [{ text: 'Keep it', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { ev(n.kid_id, 'note', 'removed', 'Care team visit removed', prettyDate(parseISO(n.visit_date) || new Date())); setVisitId(null); setNotes((all) => all.filter((x) => x.id !== n.id)); await supabase.from('kid_notes').delete().eq('id', n.id) } }]) }} accessibilityRole="button"><Text style={[s.cancelTxt, { color: '#B8442E' }]}>Remove visit</Text></TouchableOpacity>
      </>
    )
  }

  const medSection = (kind: 'medicine' | 'supplement') => {
    const word = kind
    const list = myMeds.filter((m) => (m.kind === 'supplement' ? 'supplement' : 'medicine') === kind)
    return (
      <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 4 }}>
                          {kind === 'supplement' ? <SupplementBottle size={24} color={GREEN} /> : <Text style={{ fontFamily: 'DMSerifDisplay-Regular', fontSize: 22, color: GREEN, lineHeight: 24 }}>Rx</Text>}
                          <Text style={[s.ageHead, { marginTop: 0, marginBottom: 0, marginLeft: 8 }]}>{kind === 'supplement' ? 'Supplements' : 'Medicines'}</Text>
                        </View>
                        <TouchableOpacity style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: is18 ? '#C9C6BC' : GREEN, alignItems: 'center', justifyContent: 'center' }} onPress={() => openMedForm(kind)} accessibilityRole="button" accessibilityLabel={`Add a ${word}`}><Text style={{ color: '#FFFFFF', fontSize: 20, lineHeight: 22, fontFamily: 'DMSans-Medium' }}>+</Text></TouchableOpacity>
                      </View>
                      {list.some((m) => m.active) && <View style={s.block}>{list.filter((m) => m.active).map((m, i) => <MedRow key={m.id} m={m} first={i === 0} />)}</View>}
                      {list.some((m) => !m.active) && (
                        <>
                          <Text style={s.ageHead}>Stopped</Text>
                          <View style={s.block}>{list.filter((m) => !m.active).map((m, i) => <MedRow key={m.id} m={m} first={i === 0} />)}</View>
                        </>
                      )}
      </>
    )
  }
  const myNotes = notes.filter((n) => n.kid_id === sel)

  const tiles: { k: 'vaccines' | 'meds' | 'notes' | 'vault'; icon: string; title: string; sub: string; alert?: boolean }[] = (() => {
    if (!kid) return []
    const dueNow = myMeds.reduce((n, m) => n + dueSlots(m, logs).length, 0)
    const activeN = myMeds.filter((m) => m.active).length
    return [
      { k: 'vaccines', icon: 'vaccine', title: 'Vaccines', sub: `${givenCount} of ${SCHEDULE.length} given` },
      { k: 'meds', icon: 'medication', title: 'Medicines and supplements', sub: dueNow > 0 ? `${dueNow} due now` : activeN ? `${activeN} taking` : 'Nothing added yet', alert: dueNow > 0 },
      { k: 'notes', icon: 'careteam', title: 'Care team', sub: myNotes.length ? `${new Set(myNotes.map((n) => (n.doctor || '').trim().toLowerCase())).size} ${new Set(myNotes.map((n) => (n.doctor || '').trim().toLowerCase())).size === 1 ? 'doctor' : 'doctors'}, ${myNotes.length} ${myNotes.length === 1 ? 'visit' : 'visits'}` : 'Nothing added yet' },
      { k: 'vault', icon: 'vault', title: 'Vault', sub: myDocs.length ? `${myDocs.length} ${myDocs.length === 1 ? 'document' : 'documents'}` : 'Nothing added yet' },
    ]
  })()
  const sectionTitle = tab === 'vaccines' ? 'Vaccines' : tab === 'meds' ? 'Medicines and supplements' : tab === 'notes' ? 'Care team' : 'Vault'
  useEffect(() => { onTitle?.(view === 'detail' && tab ? sectionTitle : 'Bridgette for Kids') }, [view, tab, sel])
  useEffect(() => () => { onTitle?.('Bridgette for Kids') }, [])

  return (
    <View style={s.root}>
      {!(view === 'detail' && tab) && <ScreenBackground />}
      <View style={[s.header, embedded && { display: 'none' }]}>
        <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
        <Text style={s.title}>Bridgette for Kids</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {view === 'list' && (
          <>
        <View style={s.banner}>
          <Image source={require('../../assets/kids-banner.jpg')} style={s.bannerImg} resizeMode="cover" accessibilityElementsHidden />
          <View style={s.bannerText}>
            <Text style={s.bannerTitle}>Start tracking their records early</Text>
          </View>
        </View>
        <Text style={s.heroBody}>From the day they are born, keep your child's vaccines, medicines, supplements and documents in one place, so every clinic visit has the full picture.</Text>
          </>
        )}

        {loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} /> : missing ? (
          <View style={s.card}><Text style={s.cardTitle}>One setup step left</Text><Text style={s.cardBody}>Run supabase/kids.sql in the Supabase SQL editor, then reopen this page.</Text></View>
        ) : (
          <>
            {view === 'list' ? (
              <>
                {kids.length === 0 ? (
                  <View style={s.empty}>
                    <Text style={s.emptyTitle}>Add your first child</Text>
                    <Text style={s.emptyBody}>Newborns count too. Add their birthday and Bridgette lists the usual shots from birth.</Text>
                  </View>
                ) : (
                  <View style={{ marginTop: 16 }}>
                    {kids.map((k) => {
                      const bd = parseISO(k.birth_date)
                      const sm = summary(k)
                      return (
                        <TouchableOpacity key={k.id} style={s.listCard} activeOpacity={0.8} onPress={() => { tick(); setSel(k.id); setTab(null); setView('detail') }} accessibilityRole="button" accessibilityLabel={`Open ${k.name}`}>
                          <Avatar k={k} size={52} />
                          <View style={{ flex: 1 }}>
                            <Text style={s.kidName}>{k.name}</Text>
                            <Text style={s.kidSub}>{bd ? ageText(daysOld(bd)) : ''}</Text>
                            {bd && (() => { const n18 = daysTo18(bd); return n18 !== null && n18 <= 60 ? <View style={s.turnPill}><Text style={s.turnTxt}>{turnsText(n18)}</Text></View> : null })()}
                            {sm.dueVax.length > 0 && (() => {
                              const names = Array.from(new Set(sm.dueVax.map((d) => d.vaccine)))
                              return <Text style={s.dueLine}>Vaccines due now: {names.slice(0, 3).join(', ')}{names.length > 3 ? ` +${names.length - 3} more` : ''}</Text>
                            })()}
                            {sm.dueVax.length === 0 && sm.next && <Text style={s.nextLine}>Next vaccine: {sm.next.dose.vaccine}, {sm.next.dose.dose}, around {prettyDate(sm.next.date)}</Text>}
                            {sm.dueMeds.length > 0 && <Text style={s.dueLine}>Due now: {sm.dueMeds.map((m) => m.name).join(', ')}</Text>}
                            {sm.dueVax.length === 0 && sm.dueMeds.length === 0 && !sm.next && <Text style={s.okLine}>All caught up</Text>}
                          </View>
                          <Icon name="forward" size={20} color={MUTED} />
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                )}
                <TouchableOpacity style={s.addChild} onPress={() => setAdding(true)} accessibilityRole="button"><Text style={s.addChildTxt}>+ Add a child</Text></TouchableOpacity>
              </>
            ) : kid ? (
              <>
                {tab === null && <TouchableOpacity style={s.backRow} onPress={() => { tick(); setView('list') }} accessibilityRole="button"><Icon name="back" size={18} color={GREEN} /><Text style={s.backTxt}>All children</Text></TouchableOpacity>}
                {tab === null && (
                  <>
                <View style={s.kidCard}>
                  <TouchableOpacity onPress={photoMenu} style={{ marginRight: 12 }} accessibilityRole="button" accessibilityLabel="Change photo"><Avatar k={kid} size={56} /></TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text style={s.kidName}>{kid.name}</Text>
                    <Text style={s.kidSub}>{ageText(age)}  |  Born {birthDate ? prettyDate(birthDate) : ''}</Text>
                  </View>
                  <TouchableOpacity style={s.dots} onPress={kidMenu} accessibilityRole="button" accessibilityLabel="More options"><View style={s.dot} /><View style={s.dot} /><View style={s.dot} /></TouchableOpacity>
                </View>

                    {(() => { const n18 = daysTo18(birthDate); return n18 !== null && n18 <= 60 ? (
                      <View style={s.turnBanner}>
                        <Text style={s.turnBannerTitle}>{turnsText(n18)}</Text>
                        <Text style={s.turnBannerSub}>They will need their own account. Keep a copy of their records.</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                          <TouchableOpacity style={s.turnBtn} onPress={downloadKidData} accessibilityRole="button"><Text style={s.turnBtnTxt}>Download their data</Text></TouchableOpacity>
                          <TouchableOpacity style={s.turnBtn} onPress={inviteKid} accessibilityRole="button"><Text style={s.turnBtnTxt}>Invite to sign up</Text></TouchableOpacity>
                        </View>
                      </View>
                    ) : null })()}
                <TouchableOpacity style={[s.shareBtn, is18 && { backgroundColor: '#C9C6BC' }]} onPress={() => { if (is18) { lockedNow(); return } shareWithDoctor() }} accessibilityRole="button"><Icon name="share" size={18} color="#FFFFFF" /><Text style={s.shareTxt}>Share with the doctor</Text></TouchableOpacity>

                  </>
                )}
                {tab === null ? (
                  <View style={s.tileGrid}>
                    {tiles.map((tl) => (
                      <TouchableOpacity key={tl.k} style={s.tile} activeOpacity={0.8} onPress={() => { tick(); setTab(tl.k) }} accessibilityRole="button" accessibilityLabel={`${tl.title}. ${tl.sub}`}>
                        <View style={s.tileIcon}><Icon name={tl.icon as any} size={22} color={GREEN} /></View>
                        <Text style={s.tileTitle}>{tl.title}</Text>
                        <Text style={[s.tileSub, tl.alert && { color: '#B8442E', fontFamily: 'DMSans-Medium' }]}>{tl.sub}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (
                  null
                )}

                {tab === 'vaccines' && (
                <>
                <View style={s.progressRow}>
                  <Text style={s.section}>Immunization</Text>
                  <Text style={s.progress}>{givenCount} of {SCHEDULE.length} given</Text>
                </View>
                <View style={s.track}><View style={[s.fill, { width: `${(givenCount / SCHEDULE.length) * 100}%` }]} /></View>

                {groups().map((g) => (
                  <View key={g.label}>
                    <Text style={s.ageHead}>{g.label}</Text>
                    <View style={s.block}>
                      {g.doses.map((d, i) => (
                        <View key={d.vaccine + d.dose} style={i > 0 && s.divider}><Row vaccine={d.vaccine} dose={d.dose} days={d.days} /></View>
                      ))}
                    </View>
                  </View>
                ))}

                <Text style={s.ageHead}>Other vaccines</Text>
                <View style={s.block}>
                  {others.map((v, i) => (
                    <View key={v.id} style={i > 0 && s.divider}>
                      <View style={s.row}>
                        <View style={{ flex: 1 }}><Text style={s.vName}>{v.vaccine_name}</Text></View>
                        <TouchableOpacity style={s.givenWrap} onPress={() => recordMenu(v)}><View style={s.tick}><Icon name="ok" size={14} color="#FFFFFF" /></View><Text style={s.givenTxt}>{givenText(v)}</Text></TouchableOpacity>
                      </View>
                    </View>
                  ))}
                  <TouchableOpacity style={[s.row, others.length > 0 && s.divider]} onPress={() => { if (!lockedNow()) setOtherOpen(true) }} accessibilityRole="button"><Text style={[s.addOther, is18 && { color: '#B5B2A8' }]}>+ Add another vaccine</Text></TouchableOpacity>
                </View>

                <Text style={s.ageHead}>Vaccine card photos</Text>
                <View style={s.block}>
                  <View style={s.proofWrap}>
                    {myProofs.map((p) => (
                      <TouchableOpacity key={p.id} style={s.thumb} onPress={() => setViewer({ path: p.path, remove: () => removeProof(p) })} accessibilityRole="button" accessibilityLabel="Open vaccine card photo">
                        {urls[p.path] ? <Image source={{ uri: urls[p.path] }} style={s.thumbImg} resizeMode="cover" /> : <ActivityIndicator color={GREEN} />}
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity style={[s.thumb, s.thumbAdd]} onPress={proofPicker} disabled={uploading} accessibilityRole="button">
                      {uploading ? <ActivityIndicator color={GREEN} /> : (<><Icon name="camera" size={22} color={GREEN} /><Text style={s.thumbAddTxt}>Add photo</Text></>)}
                    </TouchableOpacity>
                  </View>
                  <Text style={s.proofHint}>Keep a photo of the printed vaccine card, such as the one from the health center, as your proof.</Text>
                </View>

                </>
                )}

                {tab === 'meds' && (
                  <>
                    {medSection('medicine')}
                    {medSection('supplement')}
                    {renderActivity('medicine or supplement', myMeds)}
                  </>
                )}

                {tab === 'notes' && visitId && notes.some((x) => x.id === visitId) && (
                  <>
                    <View style={{ height: 12 }} />
                    {renderVisit()}
                  </>
                )}
                {tab === 'notes' && !(visitId && notes.some((x) => x.id === visitId)) && (() => {
                  const initialsOf = (nm: string) => nm.replace(/^(Dr\.|Dra\.|Coach)\s+/i, '').replace(/,.*$/, '').split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?'
                  const NONMD = /(nurse|therap|coach|nutrition|dietitian|psycholog|speech|occupational|trainer|counsel|lactation|midwife|\bPT\b|\bRN\b|\bRND\b|\bOT\b)/i
                  const map = new Map<string, Note[]>()
                  for (const n of myNotes) { const key = (n.doctor || '').trim().toLowerCase() || `__none:${(n.specialty || '').trim().toLowerCase()}|${(n.facility || '').trim().toLowerCase()}`; map.set(key, [...(map.get(key) || []), n]) }
                  type Lane = { key: string; visits: Note[]; name: string; role: string; isMD: boolean }
                  let all: Lane[] = Array.from(map.entries()).map(([key, visits]) => {
                    const role = visits.find((v) => v.specialty)?.specialty || ''
                    const name = visits[0].doctor || 'Doctor not named'
                    return { key, visits, name, role, isMD: !NONMD.test(`${role} ${visits[0].doctor || ''}`) }
                  })
                  const q = careQuery.trim().toLowerCase()
                  const mds = all.filter((l) => l.isMD), nonMds = all.filter((l) => !l.isMD)
                  const specialties = Array.from(new Set(mds.map((l) => l.role).filter(Boolean)))
                  let lanes = all.filter((l) => (careFilter === 'all' ? true : careFilter === 'md' ? l.isMD : !l.isMD))
                  if (careFilter === 'md' && careSpec !== 'all') lanes = lanes.filter((l) => l.role === careSpec)
                  if (q) lanes = lanes.filter((l) => [l.name, l.role, ...l.visits.flatMap((v) => [v.complaint, v.diagnosis, v.facility, v.medications, v.next_steps, v.note])].filter(Boolean).join(' ').toLowerCase().includes(q))
                  if (careSort === 'name') lanes = [...lanes].sort((x, y) => x.name.localeCompare(y.name))
                  else if (careSort === 'specialty') lanes = [...lanes].sort((x, y) => (x.role || 'zzz').localeCompare(y.role || 'zzz'))
                  const sortWord = careSort === 'recent' ? 'newest first' : careSort === 'name' ? 'by name' : 'by specialty'
                  return (
                    <>
                      <Text style={s.medLead}>The doctors who see {kid.name}, and what each visit found. Type it in your own words.</Text>
                      <TouchableOpacity style={[s.addFill, is18 && { backgroundColor: '#C9C6BC' }]} onPress={() => openNoteForm()} accessibilityRole="button"><Text style={s.addFillTxt}>+ Add a visit</Text></TouchableOpacity>

                      {careSearch ? (
                        <View style={s.cSearch}>
                          <Icon name="search" size={18} color={MUTED} />
                          <TextInput style={s.cSearchInput} value={careQuery} onChangeText={setCareQuery} autoFocus placeholder="Search doctors, diagnoses, notes, meds" placeholderTextColor="#8A8B83" returnKeyType="search" autoCorrect={false} />
                          <TouchableOpacity onPress={() => { setCareQuery(''); setCareSearch(false) }} accessibilityRole="button" accessibilityLabel="Close search" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><Icon name="close" size={18} color={MUTED} /></TouchableOpacity>
                        </View>
                      ) : (
                        <View style={s.cFilterRow}>
                          <View style={s.cSegment}>
                            {([['all', 'All', all.length], ['md', 'MD', mds.length], ['nonmd', 'Non-MD', nonMds.length]] as ['all' | 'md' | 'nonmd', string, number][]).map(([val, label, n]) => {
                              const on = careFilter === val
                              return (
                                <TouchableOpacity key={val} style={[s.cSegBtn, on && s.cSegOn]} onPress={() => { tick(); setCareFilter(val); setCareSpec('all') }} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                                  <Text style={[s.cSegTxt, on && { color: '#FFFFFF' }]}>{label}</Text>
                                  <View style={[s.cSegCount, on && { backgroundColor: 'rgba(255,255,255,0.25)' }]}><Text style={[s.cSegCountTxt, on && { color: '#FFFFFF' }]}>{n}</Text></View>
                                </TouchableOpacity>
                              )
                            })}
                          </View>
                          <View style={{ flex: 1 }} />
                          <TouchableOpacity style={s.cIconBtn} onPress={() => setCareSearch(true)} accessibilityRole="button" accessibilityLabel="Search"><Icon name="search" size={18} color={INK} /></TouchableOpacity>
                          <TouchableOpacity style={s.cIconBtn} onPress={() => Alert.alert('Sort doctors', undefined, [
                            { text: 'Newest visit first', onPress: () => setCareSort('recent') },
                            { text: 'By name', onPress: () => setCareSort('name') },
                            { text: 'By specialty', onPress: () => setCareSort('specialty') },
                            { text: 'Cancel', style: 'cancel' },
                          ])} accessibilityRole="button" accessibilityLabel="Sort"><Icon name="settings" size={18} color={INK} /></TouchableOpacity>
                        </View>
                      )}
                      <Text style={s.calNote}>{q ? `${lanes.length} doctor${lanes.length === 1 ? '' : 's'} match "${careQuery.trim()}"` : `Grouped by doctor, ${sortWord}.`}</Text>

                      {careFilter === 'md' && specialties.length > 0 && (
                        <View style={s.cSpecRow}>
                          <Text style={s.cSpecLabel}>Specialty</Text>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                            {['all', ...specialties].map((sp) => {
                              const on = careSpec === sp
                              return (
                                <TouchableOpacity key={sp} style={[s.cSpecChip, on && s.cSpecChipOn]} onPress={() => { tick(); setCareSpec(sp) }}>
                                  <Text style={[s.cSpecChipTxt, on && { color: '#3F5229' }]}>{sp === 'all' ? 'All specialties' : sp}</Text>
                                </TouchableOpacity>
                              )
                            })}
                          </ScrollView>
                        </View>
                      )}

                      {all.length === 0 ? (
                        <Text style={s.calNote}>Add the doctor and what happened at the visit. Visits are grouped by doctor. A paper note or photo goes in the Vault.</Text>
                      ) : lanes.length === 0 ? (
                        <Text style={s.calNote}>{q ? 'Nothing matches your search.' : 'No doctors in this group yet.'}</Text>
                      ) : null}

                      {lanes.map(({ key, visits, name, role }) => {
                        const head = visits[0]
                        const closed = !!collapsedLanes[key]
                        return (
                          <View key={key} style={s.cLane}>
                            <TouchableOpacity style={s.cHead} onPress={() => { tick(); setCollapsedLanes((c) => ({ ...c, [key]: !closed })) }} activeOpacity={0.7} accessibilityRole="button" accessibilityState={{ expanded: !closed }}>
                              <View style={s.cAvatar}><Text style={s.cAvatarTxt}>{head.doctor ? initialsOf(head.doctor) : '?'}</Text></View>
                              <View style={{ flex: 1 }}>
                                <Text style={s.cName}>{name}</Text>
                                {role ? <Text style={s.cRole}>{role.toUpperCase()}</Text> : null}
                                <View style={s.metaRow}>{head.facility ? <Text style={s.noteFacility}>{head.facility}</Text> : null}<View style={[s.selfBadge, head.source === 'verified' && s.verBadge]}><Text style={[s.selfBadgeTxt, head.source === 'verified' && s.verBadgeTxt]}>{head.source === 'verified' ? 'Verified' : head.source === 'share_link' ? 'Doctor added via share link' : 'Self-added'}</Text></View></View>
                              </View>
                              <Text style={s.cCount}>{visits.length} visit{visits.length > 1 ? 's' : ''}</Text>
                              <View style={{ transform: [{ rotate: closed ? '0deg' : '90deg' }] }}><Icon name="forward" size={16} color={MUTED} /></View>
                            </TouchableOpacity>
                            {!closed && (
                              <View style={s.cBody}>
                                {visits.map((n, i) => {
                                  const vd = parseISO(n.visit_date) || new Date()
                                  return (
                                    <View key={n.id} style={[s.cVisit, i > 0 && s.cDiv]}>
                                      <View style={[s.cDot, i > 0 && { backgroundColor: '#B9B4A8' }]} pointerEvents="none" />
                                      <TouchableOpacity style={s.cVisitHead} onPress={() => { tick(); setVisitId(n.id) }} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Open visit: ${n.complaint || 'Visit'}`}>
                                        <View style={{ flex: 1 }}>
                                          <Text style={s.cVisitTitle} numberOfLines={1}>{n.complaint || (n.note || '').slice(0, 60) || 'Visit'}</Text>
                                          <Text style={s.noteDate}>{prettyDate(vd)}  ·  {relTime(vd)}</Text>
                                        </View>
                                        
                                        <Icon name="forward" size={16} color={MUTED} />
                                      </TouchableOpacity>
                                    </View>
                                  )
                                })}
                                {head.source !== 'share_link' && head.source !== 'verified' && (
                                  <TouchableOpacity style={s.cEditRow} onPress={() => { tick(); setDocEdit({ ids: visits.map((x) => x.id), name: head.doctor || '', spec: role || '', fac: head.facility || '' }) }} accessibilityRole="button" accessibilityLabel={`Edit ${name}`}>
                                    <Text style={s.cAddTxt}>Edit doctor details</Text>
                                  </TouchableOpacity>
                                )}
                                {(() => {
                                  const live = head.source === 'verified' || (!!head.doctor && providers.some((p) => normName(p.provider_name) === normName(head.doctor as string)))
                                  const who = head.doctor || 'this doctor'
                                  return (
                                    <View style={s.cActions}>
                                      <TouchableOpacity style={[s.shareBtn2, !live && s.actOff]} disabled={!live} onPress={() => { tick(); Alert.alert('Share', `Sharing ${kid?.name}'s record with ${who} is coming soon.`) }} accessibilityRole="button" accessibilityState={{ disabled: !live }} accessibilityLabel={`Share with ${who}`}>
                                        <Icon name="share" size={14} color="#ffffff" /><Text style={s.shareBtn2Txt} numberOfLines={1}>Share</Text>
                                      </TouchableOpacity>
                                      <TouchableOpacity style={[s.iconBtn2, !live && s.actOff]} disabled={!live} onPress={() => messageDoctor(head.doctor, role)} accessibilityRole="button" accessibilityState={{ disabled: !live }} accessibilityLabel={`Message ${who}`}>
                                        <Icon name="message" size={16} color={live ? GREEN : '#9B9C94'} />
                                      </TouchableOpacity>
                                      <TouchableOpacity style={[s.iconBtn2, !live && s.actOff]} disabled={!live} onPress={() => { tick(); Alert.alert('Book appointment', `Booking with ${who} is coming soon.`) }} accessibilityRole="button" accessibilityState={{ disabled: !live }} accessibilityLabel={`Book an appointment with ${who}`}>
                                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={live ? GREEN : '#9B9C94'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                          <Rect x={3} y={4} width={18} height={18} rx={2} />
                                          <Path d="M16 2v4M8 2v4M3 10h18" />
                                          <Path d="m9 16 2 2 4-4" />
                                        </Svg>
                                      </TouchableOpacity>
                                    </View>
                                  )
                                })()}
                              </View>
                            )}
                          </View>
                        )
                      })}
                    </>
                  )
                })()}

                {tab === 'vault' && (
                  <>
                    <Text style={s.medLead}>Keep {kid.name}'s documents in one safe place: lab results, prescriptions, doctor's notes and birth records.</Text>
                    <Text style={s.ageHead}>{myDocs.length ? `${myDocs.length} ${myDocs.length === 1 ? 'document' : 'documents'}` : 'Documents'}</Text>
                    <View style={s.block}>
                      {myDocs.map((d, i) => {
                        const img = (d.mime || '').startsWith('image')
                        return (
                          <View key={d.id} style={[s.row, i > 0 && s.divider]}>
                            <TouchableOpacity style={s.docIcon} onPress={() => openDoc(d)} accessibilityRole="button" accessibilityLabel={`Open ${d.title}`}>
                              {img && urls[d.path] ? <Image source={{ uri: urls[d.path] }} style={s.docThumb} resizeMode="cover" /> : <Icon name="record" size={22} color={GREEN} />}
                            </TouchableOpacity>
                            <TouchableOpacity style={{ flex: 1 }} onPress={() => openDoc(d)}>
                              <Text style={s.vName} numberOfLines={2}>{d.title}</Text>
                              <Text style={s.vSub}>{d.category}  |  Added {prettyDate(new Date(d.created_at))}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={s.dots} onPress={() => docMenu(d)} accessibilityRole="button" accessibilityLabel={`More options for ${d.title}`}><View style={s.dot} /><View style={s.dot} /><View style={s.dot} /></TouchableOpacity>
                          </View>
                        )
                      })}
                      <TouchableOpacity style={[s.row, myDocs.length > 0 && s.divider]} onPress={docPicker} accessibilityRole="button"><Text style={[s.addOther, is18 && { color: '#B5B2A8' }]}>+ Add to the vault</Text></TouchableOpacity>
                    </View>
                  </>
                )}

                {tab === 'vaccines' && <Text style={s.small}>The usual ages come from the Philippine National Immunization Schedule 2025 (PIDSP and DOH). This is a reference only. Your child's doctor or health center decides which vaccines they need and when.</Text>}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={s.viewerWrap}>
          {viewer && urls[viewer.path] ? <Image source={{ uri: urls[viewer.path] }} style={s.viewerImg} resizeMode="contain" /> : null}
          <View style={s.viewerBar}>
            <TouchableOpacity style={s.viewerBtn} onPress={() => setViewer(null)}><Text style={s.viewerTxt}>Close</Text></TouchableOpacity>
            {viewer && <TouchableOpacity style={[s.viewerBtn, { backgroundColor: '#8E2F27' }]} onPress={() => viewer.remove()}><Text style={s.viewerTxt}>Remove photo</Text></TouchableOpacity>}
          </View>
        </View>
      </Modal>

      <Modal visible={medOpen} transparent animationType="slide" onRequestClose={() => { setMedOpen(false); setEditMed(null) }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle}>{editMed ? 'Edit' : 'Add'} {mKind === 'supplement' ? 'supplement' : 'medicine'}</Text>
            <Text style={s.label}>Name</Text>
            <TextInput style={s.input} value={mName} onChangeText={setMName} placeholder={mKind === 'medicine' ? 'For example: paracetamol' : 'For example: vitamin D drops'} placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Amount each time (optional)</Text>
            <TextInput style={s.input} value={mDose} onChangeText={setMDose} placeholder="For example: 5 ml" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>How often (optional)</Text>
            <View style={s.chips}>
              {FREQS.map((f) => (<TouchableOpacity key={f} style={[s.chip, mFreq === f && s.precOn]} onPress={() => { tick(); const next = mFreq === f ? '' : f; setMFreq(next); if (next && mTimes.length === 0) setMTimes(defaultTimes(next)) }}><Text style={[s.chipTxt, mFreq === f && { color: '#FFFFFF' }]}>{f}</Text></TouchableOpacity>))}
            </View>
            {mFreq !== '' && mFreq !== 'As needed' && (
              <>
                <Text style={s.label}>Remind me at</Text>
                <View style={s.chips}>
                  {[...mTimes].sort().map((t) => (<TouchableOpacity key={t} style={[s.chip, s.precOn]} onPress={() => { tick(); setMTimes((all) => all.filter((x) => x !== t)) }} accessibilityLabel={`Remove ${to12(t)}`}><Text style={[s.chipTxt, { color: '#FFFFFF' }]}>{to12(t)}  x</Text></TouchableOpacity>))}
                  <TouchableOpacity style={s.chip} onPress={() => { setTimeVal(new Date(2000, 0, 1, 8, 0)); setShowTime((v) => !v) }}><Text style={s.chipTxt}>+ Add a time</Text></TouchableOpacity>
                </View>
                {showTime && (Platform.OS === 'android' ? (
                  <DateTimePicker value={timeVal} mode="time" onChange={(e, d) => { setShowTime(false); if (e.type === 'set' && d) { const t = toHHMM(d); setMTimes((all) => (all.includes(t) ? all : [...all, t])) } }} />
                ) : (
                  <View>
                    <DateTimePicker value={timeVal} mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { if (d) setTimeVal(d) }} />
                    <TouchableOpacity style={s.addChild} onPress={() => { const t = toHHMM(timeVal); setMTimes((all) => (all.includes(t) ? all : [...all, t])); setShowTime(false) }}><Text style={s.addChildTxt}>Add this time</Text></TouchableOpacity>
                  </View>
                ))}
                <Text style={s.proofHint}>You get a phone reminder at each time. It says "Time for {kid?.name || 'your child'}'s dose" and does not name the {mKind}.</Text>
              </>
            )}
            <Text style={s.label}>What it is for (optional)</Text>
            <TextInput style={s.input} value={mReason} onChangeText={setMReason} placeholder="For example: fever" placeholderTextColor="#8A8C82" />
            <TouchableOpacity style={s.primary} onPress={saveMed}><Text style={s.primaryTxt}>Save</Text></TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => { setMedOpen(false); setEditMed(null) }}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!chat} animationType="slide" onRequestClose={() => setChat(null)}>
        <View style={{ flex: 1, backgroundColor: '#F5F2EC', paddingTop: Platform.OS === 'ios' ? 54 : 24 }}>
          <ChromeInsetCtx.Provider value={{ top: 0, bottom: 0 }}>
            {chat && userId ? (
              <SampleThread
                key={`${chat.providerId}|${chat.kidId}`}
                convo={{ id: `${chat.providerId}|${chat.kidId}`, name: chat.name, role: chat.role, when: '', unread: false, messages: [] }}
                accent={GREEN}
                onBack={() => setChat(null)}
                live={{ patientId: userId, providerId: chat.providerId, myId: userId, myRole: 'patient', myName, others: [], kidId: chat.kidId, kidName: chat.kidName }}
              />
            ) : null}
          </ChromeInsetCtx.Provider>
        </View>
      </Modal>

      <Modal visible={noteOpen} transparent animationType="slide" onRequestClose={() => { setNoteOpen(false); setEditNote(null) }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle}>{editNote ? 'Edit' : 'Add'} care team visit</Text>
            <Text style={s.label}>Date of the visit</Text>
            <TouchableOpacity style={s.input} onPress={() => { setNoteOpen(false); setTimeout(() => askDate({ title: 'Date of the visit', initial: nDate, min: birthDate || undefined, onSave: (r) => { if (r.d) setNDate(r.d); setNoteOpen(true) } }), 350) }} accessibilityRole="button"><Text style={{ fontSize: 15, color: INK }}>{prettyDate(nDate)}</Text></TouchableOpacity>
            <Text style={s.label}>What was it for</Text>
            <TextInput style={s.input} value={nComplaint} onChangeText={setNComplaint} placeholder="e.g. Fever and cough, check-up" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Diagnosis (optional)</Text>
            <TextInput style={s.input} value={nDiag} onChangeText={setNDiag} placeholder="e.g. Viral infection" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Doctor (optional)</Text>
            <TextInput style={s.input} value={nDoctor} onChangeText={setNDoctor} placeholder="e.g. Dr. Santos" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Specialty (optional)</Text>
            <TextInput style={s.input} value={nSpec} onChangeText={setNSpec} placeholder="e.g. Pediatrician" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Clinic or hospital (optional)</Text>
            <TextInput style={s.input} value={nFacility} onChangeText={setNFacility} placeholder="e.g. Makati Medical Center" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Medicines prescribed (optional)</Text>
            <TextInput style={s.input} value={nMeds} onChangeText={setNMeds} placeholder="As written on the prescription" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Next steps (optional)</Text>
            <TextInput style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} value={nNext} onChangeText={setNNext} multiline placeholder="e.g. Come back in 1 week, rest, drink fluids" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Other notes (optional)</Text>
            <TextInput style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} value={nText} onChangeText={setNText} multiline placeholder="Anything else the doctor said" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Proof (optional)</Text>
            {formFiles.map((f, i) => (
              <View key={i} style={s.formFile}><Icon name="record" size={16} color={GREEN} /><Text style={[s.noteSecTxt, { flex: 1 }]} numberOfLines={1}>{f.name}</Text><TouchableOpacity onPress={() => setFormFiles((all) => all.filter((_, j) => j !== i))} accessibilityLabel="Remove file" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><Icon name="close" size={16} color={MUTED} /></TouchableOpacity></View>
            ))}
            <TouchableOpacity style={s.proofAdd} onPress={() => noteFilePicker()} accessibilityRole="button"><Text style={s.cAddTxt}>+ Add a photo or file</Text></TouchableOpacity>
            <TouchableOpacity style={s.primary} onPress={saveNote}><Text style={s.primaryTxt}>Save</Text></TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => { setNoteOpen(false); setEditNote(null) }}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={!!docEdit} transparent animationType="slide" onRequestClose={() => setDocEdit(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle}>Edit doctor details</Text>
            <Text style={s.label}>Doctor</Text>
            <TextInput style={s.input} value={docEdit?.name || ''} onChangeText={(x) => setDocEdit((d) => (d ? { ...d, name: x } : d))} placeholder="Dr. Santos" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Specialty</Text>
            <TextInput style={s.input} value={docEdit?.spec || ''} onChangeText={(x) => setDocEdit((d) => (d ? { ...d, spec: x } : d))} placeholder="Pediatrician" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Clinic or hospital</Text>
            <TextInput style={s.input} value={docEdit?.fac || ''} onChangeText={(x) => setDocEdit((d) => (d ? { ...d, fac: x } : d))} placeholder="Makati Medical Center" placeholderTextColor="#8A8C82" />
            <Text style={s.vsHint}>This updates every visit under this doctor.</Text>
            <TouchableOpacity style={[s.primary, docEditBusy && { opacity: 0.6 }]} onPress={saveDocEdit} disabled={docEditBusy}>{docEditBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.primaryTxt}>Save</Text>}</TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => setDocEdit(null)}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={docOpen} transparent animationType="slide" onRequestClose={() => setDocOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <Text style={s.sheetTitle}>Save to the vault</Text>
            <Text style={s.label}>What is it?</Text>
            <View style={s.chips}>
              {DOC_CATS.map((c) => (<TouchableOpacity key={c} style={[s.chip, dCat === c && s.precOn]} onPress={() => { tick(); setDCat(c) }}><Text style={[s.chipTxt, dCat === c && { color: '#FFFFFF' }]}>{c}</Text></TouchableOpacity>))}
            </View>
            <Text style={s.label}>Name (optional)</Text>
            <TextInput style={s.input} value={dTitle} onChangeText={setDTitle} placeholder="For example: CBC, March 2026" placeholderTextColor="#8A8C82" />
            <TouchableOpacity style={[s.primary, docBusy && { opacity: 0.6 }]} onPress={saveDoc} disabled={docBusy}>{docBusy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.primaryTxt}>Save</Text>}</TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => { setDocOpen(false); setPending(null) }}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={adding} transparent animationType="slide" onRequestClose={() => setAdding(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>Add a child</Text>
            <Text style={s.label}>Name</Text>
            <TextInput style={s.input} value={name} onChangeText={setName} placeholder="Nickname is fine" placeholderTextColor="#8A8C82" />
            <Text style={s.label}>Birthday</Text>
            <TouchableOpacity style={s.input} onPress={() => setShowBirth((v) => !v)} accessibilityRole="button"><Text style={{ fontSize: 15, color: INK }}>{prettyDate(birth)}</Text></TouchableOpacity>
            {showBirth && (
              <DateTimePicker value={birth} mode="date" minimumDate={oldestBirthday()} maximumDate={new Date()} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { if (Platform.OS === 'android') setShowBirth(false); if (d) setBirth(d) }} />
            )}
            <TouchableOpacity style={s.primary} onPress={saveKid}><Text style={s.primaryTxt}>Save</Text></TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => setAdding(false)}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={otherOpen} transparent animationType="slide" onRequestClose={() => setOtherOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>Add another vaccine</Text>
            <TextInput style={s.input} value={otherName} onChangeText={setOtherName} placeholder="Vaccine name" placeholderTextColor="#8A8C82" />
            <View style={s.chips}>
              {OTHER_COMMON.map((c) => (<TouchableOpacity key={c} style={s.chip} onPress={() => setOtherName(c)}><Text style={s.chipTxt}>{c}</Text></TouchableOpacity>))}
            </View>
            <TouchableOpacity style={s.primary} onPress={() => {
              const n = otherName.trim()
              if (!n) return
              setOtherOpen(false); setOtherName('')
              setTimeout(() => askDate({ title: `${n}, date given`, initial: new Date(), min: birthDate || undefined, onSave: (r) => markGiven(n, null, r) }), 450)
            }}><Text style={s.primaryTxt}>Next: pick the date</Text></TouchableOpacity>
            <TouchableOpacity style={s.cancel} onPress={() => setOtherOpen(false)}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {dp && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDp(null)}>
          <View style={s.sheetWrap}>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{dp.title}</Text>
              <View style={s.precRow}>
                {PRECS.map((o) => (
                  <TouchableOpacity key={o.k} style={[s.precChip, prec === o.k && s.precOn]} onPress={() => { tick(); setPrec(o.k) }} accessibilityRole="button" accessibilityState={{ selected: prec === o.k }}>
                    <Text style={[s.precTxt, prec === o.k && { color: '#FFFFFF' }]}>{o.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {prec === 'day' && (Platform.OS === 'android' ? (
                <>
                  <TouchableOpacity style={[s.input, { marginTop: 14 }]} onPress={() => setShowAnd(true)}><Text style={{ fontSize: 15, color: INK }}>{prettyDate(dpVal)}</Text></TouchableOpacity>
                  {showAnd && <DateTimePicker value={dpVal} mode="date" minimumDate={dp.min} maximumDate={new Date()} onChange={(e, d) => { setShowAnd(false); if (e.type === 'set' && d) setDpVal(d) }} />}
                </>
              ) : (
                <DateTimePicker value={dpVal} mode="date" minimumDate={dp.min} maximumDate={new Date()} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { if (d) setDpVal(d) }} />
              ))}

              {(prec === 'month' || prec === 'year') && (() => {
                const by = birthDate ? birthDate.getFullYear() : 1990
                const bm = birthDate ? birthDate.getMonth() : 0
                const cy = new Date().getFullYear(), cm = new Date().getMonth()
                const years: number[] = []
                for (let y = cy; y >= by; y--) years.push(y)
                return (
                  <>
                    <Text style={s.label}>Year</Text>
                    <View style={s.chips}>
                      {years.map((y) => (<TouchableOpacity key={y} style={[s.chip, yr === y && s.precOn]} onPress={() => { tick(); setYr(y); setMon(null) }}><Text style={[s.chipTxt, yr === y && { color: '#FFFFFF' }]}>{y}</Text></TouchableOpacity>))}
                    </View>
                    {prec === 'month' && (
                      <>
                        <Text style={s.label}>Month</Text>
                        <View style={s.chips}>
                          {MONTHS.map((m, i) => {
                            const off = (yr === by && i < bm) || (yr === cy && i > cm)
                            return (<TouchableOpacity key={m} disabled={off} style={[s.chip, mon === i && s.precOn, off && { opacity: 0.35 }]} onPress={() => { tick(); setMon(i) }}><Text style={[s.chipTxt, mon === i && { color: '#FFFFFF' }]}>{m}</Text></TouchableOpacity>)
                          })}
                        </View>
                      </>
                    )}
                  </>
                )
              })()}

              {prec === 'unknown' && <Text style={s.proofHint}>Saved as given, with the date unknown. You can add an estimate later.</Text>}

              <TouchableOpacity style={s.primary} onPress={finishDate}><Text style={s.primaryTxt}>{prec === 'day' ? 'Save date' : prec === 'unknown' ? 'Save without a date' : 'Save estimate'}</Text></TouchableOpacity>
              <TouchableOpacity style={s.cancel} onPress={() => setDp(null)}><Text style={s.cancelTxt}>Cancel</Text></TouchableOpacity>
            </ScrollView>
          </View>
        </Modal>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  banner: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#33502A', aspectRatio: 2576 / 1093 },
  bannerImg: { width: '100%', height: '100%' },
  bannerText: { position: 'absolute', left: 16, top: 0, bottom: 0, width: '46%', justifyContent: 'center' },
  bannerTitle: { fontSize: 21, fontFamily: 'Georgia', fontWeight: '700', color: '#FFFFFF', lineHeight: 27 },
  hero: { backgroundColor: '#EEF3E6', borderRadius: 20, padding: 18 },
  heroIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  heroTitle: { fontSize: 24, fontFamily: 'Georgia', fontWeight: '700', color: GREEN, lineHeight: 30 },
  heroBody: { fontSize: 15, color: INK, lineHeight: 22, marginTop: 12, marginHorizontal: 4 },
  kidRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  listCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16, marginBottom: 10 },
  dueLine: { fontSize: 13, fontFamily: 'DMSans-Medium', color: '#B7791F', marginTop: 8 },
  nextLine: { fontSize: 13, color: MUTED, marginTop: 8 },
  okLine: { fontSize: 13, fontFamily: 'DMSans-Medium', color: GREEN, marginTop: 8 },
  slotRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 },
  slotBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#F3EFE6' },
  slotOn: { backgroundColor: '#EEF3E6' },
  slotBox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: '#B8AE9E', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  slotBoxOn: { backgroundColor: GREEN, borderColor: GREEN },
  slotTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  takeBtn: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: '#FBF1DC' },
  takeTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: '#B7791F' },
  takenTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: GREEN, marginTop: 6 },
  listProg: { fontSize: 13, color: GREEN, fontFamily: 'DMSans-Medium', marginTop: 6 },
  addChild: { height: 50, borderRadius: 14, backgroundColor: '#DCE6D3', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  addChildTxt: { fontSize: 15, fontFamily: 'DMSans-Bold', color: GREEN },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  backTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  shareBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 50, borderRadius: 14, backgroundColor: GREEN, marginTop: 12 },
  shareTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  proofWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 14 },
  thumb: { width: 92, height: 92, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F3EFE6', alignItems: 'center', justifyContent: 'center' },
  thumbImg: { width: 92, height: 92 },
  thumbAdd: { borderWidth: 1.5, borderColor: '#B8C9A6', borderStyle: 'dashed', backgroundColor: '#F7FAF2', gap: 4 },
  thumbAddTxt: { fontSize: 12, fontFamily: 'DMSans-Medium', color: GREEN },
  proofHint: { fontSize: 13, color: MUTED, lineHeight: 19, paddingHorizontal: 14, paddingBottom: 14 },
  viewerWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
  viewerImg: { width: '100%', height: '75%' },
  viewerBar: { position: 'absolute', bottom: 40, left: 16, right: 16, flexDirection: 'row', gap: 10 },
  viewerBtn: { flex: 1, height: 48, borderRadius: 14, backgroundColor: '#3A3C35', alignItems: 'center', justifyContent: 'center' },
  viewerTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  precRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  precChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE },
  precOn: { backgroundColor: GREEN, borderColor: GREEN },
  precTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  turnPill: { alignSelf: 'flex-start', backgroundColor: '#F6EDDA', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginTop: 6 },
  turnTxt: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#9A6A12' },
  turnBanner: { backgroundColor: '#F6EDDA', borderRadius: 16, padding: 14, marginTop: 12 },
  turnBannerTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#7A520C' },
  turnBannerSub: { fontSize: 13, color: INK, marginTop: 2, lineHeight: 18 },
  turnBtn: { alignSelf: 'flex-start', marginTop: 10, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#D9C38F', paddingHorizontal: 14, paddingVertical: 9 },
  turnBtnTxt: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#7A520C' },
  cLane: { marginTop: 12, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: LINE, backgroundColor: '#FFFFFF' },
  cHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  cAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  cAvatarTxt: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#3F5229' },
  cName: { fontSize: 17, fontFamily: 'DMSans-Medium', color: INK, lineHeight: 22 },
  cRole: { fontSize: 11, fontFamily: 'DMSans-Bold', letterSpacing: 0.8, color: '#5C7340', marginTop: 1 },
  cCount: { fontSize: 12, color: MUTED },
  cBody: { borderTopWidth: 2, borderTopColor: '#DDD7CB' },
  cVisit: { position: 'relative' },
  cDiv: { borderTopWidth: 1, borderTopColor: '#ECE8DE' },
  cDot: { position: 'absolute', left: 25, top: 24, width: 10, height: 10, borderRadius: 5, backgroundColor: '#5C7340' },
  cVisitHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingLeft: 44, paddingRight: 10 },
  cVisitTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  cDetail: { paddingLeft: 44, paddingRight: 14, paddingBottom: 14, gap: 12 },
  cSearch: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: LINE, marginTop: 14 },
  cSearchInput: { flex: 1, fontSize: 15, fontFamily: 'DMSans-Medium', color: INK, paddingVertical: 0 },
  cFilterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  cSegment: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 999, borderWidth: 1, borderColor: LINE, padding: 3 },
  cSegBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999 },
  cSegOn: { backgroundColor: '#5C7340' },
  cSegTxt: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  cSegCount: { backgroundColor: 'rgba(0,0,0,0.07)', borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1 },
  cSegCountTxt: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  cIconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  cSpecRow: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 14, padding: 10, marginTop: 6, gap: 8 },
  cSpecLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED },
  cSpecChip: { borderWidth: 1, borderColor: LINE, backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  cSpecChipOn: { borderColor: '#5C7340', backgroundColor: '#EEF3E6' },
  cSpecChipTxt: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#3C3D38' },
  vHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  vCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 16 },
  vTitle: { fontSize: 20, fontFamily: 'DMSans-Medium', color: INK, marginBottom: 4 },
  vsCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  vsDoctor: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 2, borderBottomColor: '#DDD7CB' },
  vsTop: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  vsTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK, marginBottom: 2 },
  vsSection: { paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#ECE8DE' },
  vsHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  vsHeadTxt: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  vsCount: { backgroundColor: '#EFEBE2', borderRadius: 99, paddingHorizontal: 7 },
  vsCountTxt: { fontSize: 11, fontFamily: 'DMSans-Bold', color: MUTED },
  vsBody: { fontSize: 14, color: '#2A2B27', lineHeight: 21 },
  vsMed: { fontSize: 14, fontFamily: 'DMSans-Bold', color: INK, marginBottom: 2 },
  dxWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dxChip: { backgroundColor: '#EEF3E6', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  dxTxt: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#3F5229' },
  vsFile: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: LINE, borderRadius: 12, padding: 10, marginBottom: 8, backgroundColor: 'rgba(255,255,255,0.8)' },
  vsFileIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  vsFileName: { fontSize: 13.5, fontFamily: 'DMSans-Bold', color: INK },
  vsHint: { fontSize: 12, fontFamily: 'DMSans-Medium', color: MUTED, marginTop: 8, lineHeight: 17 },
  bulletRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  bulletDot: { fontSize: 12.5, color: '#5B5C55', lineHeight: 18 },
  bulletTxt: { flex: 1, fontSize: 12.5, color: '#5B5C55', lineHeight: 18 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  selfBadge: { backgroundColor: '#F6EDDA', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  verBadge: { backgroundColor: '#EEF3E6' },
  verBadgeTxt: { color: '#3F5229' },
  selfBadgeTxt: { fontSize: 10, fontFamily: 'DMSans-Bold', color: '#9A6A12' },
  nfWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  proofItem: { width: 96, height: 96, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: LINE, backgroundColor: '#F3EFE6' },
  proofImg: { width: 96, height: 96 },
  proofFile: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 6, gap: 4 },
  proofFileTxt: { fontSize: 11, color: INK, textAlign: 'center' },
  proofX: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  proofAdd: { borderWidth: 1, borderColor: '#C9D6B5', borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAF2', marginTop: 4 },
  formFile: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 12, padding: 10, marginBottom: 6 },
  cEditRow: { borderTopWidth: 1, borderTopColor: '#ECE8DE', paddingVertical: 12, alignItems: 'center' },
  cActions: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: '#ECE8DE', padding: 10 },
  shareBtn2: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2F4A1E', borderRadius: 10, paddingVertical: 12 },
  shareBtn2Txt: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#ffffff' },
  iconBtn2: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: '#fff' },
  actOff: { opacity: 1, backgroundColor: '#ECEAE4', borderColor: '#DAD7CE' },
  cActBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  cActDiv: { borderLeftWidth: 1, borderLeftColor: '#ECE8DE' },
  cAdd: { borderTopWidth: 1, borderTopColor: '#ECE8DE', padding: 14, alignItems: 'center' },
  cAddTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  noteCard: { backgroundColor: '#FFFFFF', borderRadius: 12, marginTop: 10, borderWidth: 1.5, borderColor: '#5C7340', overflow: 'hidden' },
  noteHead: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 8 },
  noteDate: { fontSize: 12, color: MUTED, marginBottom: 3 },
  noteComplaint: { fontSize: 14, fontFamily: 'DMSans-Bold', color: INK },
  noteFacility: { fontSize: 12, color: MUTED, fontStyle: 'italic', marginTop: 1 },
  noteBodyWrap: { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E3EAD6', gap: 12 },
  noteSecLabel: { fontSize: 11, fontFamily: 'DMSans-Bold', letterSpacing: 0.5, textTransform: 'uppercase', color: '#5C7340' },
  noteSecTxt: { fontSize: 13, color: INK, lineHeight: 19 },
  struck: { textDecorationLine: 'line-through', color: '#8A8C82' },
  avatar: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF3E6', overflow: 'hidden' },
  avatarTxt: { fontFamily: 'DMSans-Bold', color: GREEN },
  addFill: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 14 },
  addFillTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  tile: { width: '48%', flexGrow: 1, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 14, minHeight: 124 },
  tileIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  tileTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: INK },
  tileSub: { fontSize: 13, color: MUTED, marginTop: 3 },
  sectionBack: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 },
  sectionName: { fontSize: 16, fontFamily: 'DMSans-Bold', color: INK, marginLeft: 8 },
  tabs: { flexDirection: 'row', backgroundColor: '#EFE9DD', borderRadius: 14, padding: 4, marginTop: 16 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
  tabOn: { backgroundColor: GREEN },
  tabTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED },
  medLead: { fontSize: 14, color: INK, lineHeight: 21, marginTop: 14 },
  kindChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#EEF3E6' },
  kindTxt: { fontSize: 12, fontFamily: 'DMSans-Medium', color: GREEN },
  docIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  docThumb: { width: 44, height: 44 },
  kidChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE },
  kidChipOn: { backgroundColor: GREEN, borderColor: GREEN },
  kidChipTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  kidAdd: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, backgroundColor: '#DCE6D3' },
  kidAddTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  kidCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 16, marginTop: 14 },
  kidName: { fontSize: 18, fontFamily: 'DMSans-Bold', color: INK },
  kidSub: { fontSize: 14, color: MUTED, marginTop: 2 },
  dots: { width: 40, height: 40, marginRight: -10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: MUTED },
  progressRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 22 },
  section: { fontSize: 17, fontFamily: 'DMSans-Bold', color: INK },
  progress: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  track: { height: 6, borderRadius: 3, backgroundColor: '#E6E0D2', marginTop: 8, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: GREEN },
  calNav: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F3EFE6', alignItems: 'center', justifyContent: 'center' },
  calTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  calRow: { flexDirection: 'row' },
  calDow: { flex: 1, textAlign: 'center', fontSize: 12, color: MUTED, paddingVertical: 4 },
  calCell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1.5, borderColor: 'transparent' },
  calSel: { borderColor: GREEN, backgroundColor: '#EEF3E6' },
  calNum: { fontSize: 14, color: INK },
  calDot: { width: 8, height: 8, borderRadius: 4, marginTop: 3 },
  legend: { flexDirection: 'row', gap: 16, justifyContent: 'center', marginTop: 8 },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legTxt: { fontSize: 12, color: MUTED },
  calEmpty: { fontSize: 14, color: MUTED, padding: 16, lineHeight: 20 },
  calNote: { fontSize: 13, color: MUTED, marginTop: 10, marginHorizontal: 4, lineHeight: 18 },
  ageHead: { fontSize: 14, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: '#EEE9DE' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  vName: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  vSub: { fontSize: 13, color: MUTED, marginTop: 1 },
  givenWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tick: { width: 22, height: 22, borderRadius: 11, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  givenTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  markBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: '#F3EFE6' },
  markDue: { backgroundColor: '#FBF1DC' },
  markTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED },
  addOther: { fontSize: 15, fontFamily: 'DMSans-Medium', color: GREEN },
  note: { backgroundColor: '#EEF3E6', borderRadius: 16, padding: 16, marginTop: 20 },
  noteTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: GREEN },
  noteBody: { fontSize: 14, color: INK, lineHeight: 21, marginTop: 4 },
  small: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 20 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 18, marginTop: 16 },
  cardTitle: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK },
  cardBody: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 4 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 18, marginTop: 14 },
  emptyTitle: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK },
  emptyBody: { fontSize: 14, color: MUTED, lineHeight: 20, marginTop: 4 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FAF8F4', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 },
  sheetTitle: { fontSize: 18, fontFamily: 'DMSans-Bold', color: INK, marginBottom: 12 },
  label: { fontSize: 14, fontFamily: 'DMSans-Medium', color: MUTED, marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: INK },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE },
  chipTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  primary: { marginTop: 18, height: 50, borderRadius: 14, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center' },
  primaryTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  cancel: { marginTop: 8, height: 44, alignItems: 'center', justifyContent: 'center' },
  cancelTxt: { fontSize: 15, fontFamily: 'DMSans-Medium', color: MUTED },
})
