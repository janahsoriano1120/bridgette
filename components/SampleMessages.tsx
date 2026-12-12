import { useEffect, useRef, useState } from 'react'
import { Alert, Linking, Keyboard, Share, Pressable, Animated, Easing, Modal, View, Text, Image, StyleSheet, ScrollView, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native'
import Svg, { Polyline, Circle, Line, Text as SvgText } from 'react-native-svg'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import Icon from './Icon'
import { tick, thump } from '../lib/haptics'
import { copyText } from '../lib/clipboard'
import { supabase } from '../lib/supabase'
import { loadShareData, buildItems, uploadChatFile, signedUrl, LiveShare } from '../lib/shareData'
import ScreenBackground from './ScreenBackground'
import { getDoctorRecords } from '../app/patient/sharelink'
import { docNumber, addedAt } from '../lib/docInfo'

const PHOTOS: Record<string, any> = {
  'Dr. Raymond Uy': require('../assets/uy.jpg'),
  'Dr. Patricia Lim-Aquino': require('../assets/lim-aquino.jpg'),
  'Dr. Bianca Reyes-Tan': require('../assets/reyes-tan.jpg'),
  'Mark Dizon, PT': require('../assets/dizon.jpg'),
  'Coach Jessa Villareal': require('../assets/villareal.jpg'),
}

// Press-and-hold feel: the bubble shrinks a little while held, then pops back when the menu opens.
function HoldPop({ onPress, onLongPress, children }: { onPress?: () => void; onLongPress?: () => void; children: React.ReactNode }) {
  const scale = useRef(new Animated.Value(1)).current
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress ? () => { thump(); onLongPress() } : undefined}
      delayLongPress={350}
      onPressIn={() => Animated.timing(scale, { toValue: 0.94, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()}
      onPressOut={() => Animated.spring(scale, { toValue: 1, friction: 4, tension: 180, useNativeDriver: true }).start()}
    >
      <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>
    </Pressable>
  )
}

function Pic({ name, accent, size, onPress }: { name: string; accent: string; size: number; onPress?: () => void }) {
  const photo = PHOTOS[name]
  const body = (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#EEF3E6', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {photo ? <Image source={photo} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <Text style={[s.avatarText, { color: accent }]}>{initials(name)}</Text>}
    </View>
  )
  return onPress ? <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${name} profile`}>{body}</TouchableOpacity> : body
}

// Hardcoded sample conversations, same care team as the Care Team page.
// Nothing here is saved or sent anywhere. Replace with real threads later.
type Msg = { id: string; mine: boolean; body: string; kind?: 'share' | 'file' | 'photo'; ids?: string[]; pk?: string; items?: { id: string; title: string; sub: string; data?: any }[]; sharedAt?: string; mime?: string; fname?: string; path?: string; size?: number; icon?: string; sub?: string; uri?: string }

// When each item was last shared with each doctor. Sample history to start, updated when you send.
const SHARED: Record<string, string> = {
  'uy:meds:met': 'Oct 28, 3:20 PM',
  'uy:trends:a1c': 'Sep 15, 10:05 AM',
  'uy:trends:fg': 'Sep 15, 10:05 AM',
  'uy:food:7': 'Oct 14, 8:40 AM',
  'uy:supp:d3': 'Sep 15, 10:05 AM',
}
function nowLabel() {
  const d = new Date()
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
  const h = d.getHours()
  return `${mon} ${d.getDate()}, ${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

function seriesFromItem(it: { data?: any }) {
  const pts: { date: string; value: number }[] | undefined = it.data?.points
  if (!pts || pts.length === 0) return undefined
  const last = pts.slice(-6)
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return { unit: it.data.unit || '', ref: it.data.ref || '', vals: last.map((p) => p.value), labels: last.map((p) => mon[Number((p.date || '').slice(5, 7)) - 1] || '') }
}

const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep']
const TREND_DATA: Record<string, { unit: string; ref: string; vals: number[] }> = {
  a1c: { unit: '%', ref: 'Below 5.7%', vals: [7.2, 7.1, 6.9, 6.8, 6.7, 6.6] },
  fg: { unit: 'mg/dL', ref: '70 to 99 mg/dL', vals: [138, 128, 124, 118, 115, 112] },
  ldl: { unit: 'mg/dL', ref: 'Under 100 mg/dL', vals: [128, 124, 121, 118, 116, 112] },
  tg: { unit: 'mg/dL', ref: 'Under 150 mg/dL', vals: [168, 160, 152, 148, 142, 138] },
  b12: { unit: 'pg/mL', ref: '200 to 900 pg/mL', vals: [420, 410, 400, 380, 370, 360] },
}

function TrendChart({ vals, accent, width, labels }: { vals: number[]; accent: string; width: number; labels?: string[] }) {
  const h = 130, padX = 22, padTop = 14, padBot = 26
  const min = Math.min(...vals), max = Math.max(...vals)
  const span = max - min || 1
  const pts = vals.map((v, i) => ({ x: padX + (i * (width - padX * 2)) / (vals.length - 1), y: padTop + (1 - (v - min) / span) * (h - padTop - padBot), v }))
  return (
    <Svg width={width} height={h}>
      <Line x1={padX} y1={h - padBot} x2={width - padX} y2={h - padBot} stroke="#DDD7CB" strokeWidth={1} />
      <Polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={accent} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={i === pts.length - 1 ? 5 : 3.5} fill={i === pts.length - 1 ? accent : '#fff'} stroke={accent} strokeWidth={2} />
      ))}
      {pts.map((p, i) => (
        <SvgText key={`m${i}`} x={p.x} y={h - 8} fontSize={10} fill="#4F5048" textAnchor="middle">{labels ? labels[i] : MONTHS[i]}</SvgText>
      ))}
    </Svg>
  )
}

type Opt = { id: string; title: string; sub: string; last?: string; hay?: string; date?: string; specialty?: string; source?: 'doctor' | 'self'; cat?: string; summary?: string; docNo?: string; addedDate?: string; addedTime?: string; from?: string }
const CATS: { key: string; label: string }[] = [
  { key: 'lab', label: 'Labs' },
  { key: 'prescription', label: 'Prescriptions' },
  { key: 'imaging', label: 'Imaging' },
  { key: 'consultation', label: 'Consultations' },
  { key: 'other', label: 'Other' },
]
const SELF_SAMPLES = [
  { id: 'me-1', lab_facility: 'You', record_date: '2026-10-02', created_at: '2026-10-02T19:12:00', record_type: 'lab', title: 'Annual checkup lab results', summary: 'Uploaded by you from St. Luke\'s BGC.' },
  { id: 'me-2', lab_facility: 'You', record_date: '2026-08-14', created_at: '2026-08-14T10:05:00', record_type: 'other', title: 'Hospital discharge summary', summary: 'Uploaded by you after your admission.' },
]
const OPTIONS: Record<string, { title: string; hint: string; single?: boolean; noun: string; opts: Opt[] }> = {
  trends: { title: 'Select lab trends to share', hint: 'Only the trends you tick will be shared with', noun: 'trend', opts: [
    { id: 'a1c', title: 'HbA1c', sub: 'Last 6 months' },
    { id: 'fg', title: 'Fasting glucose', sub: 'Last 6 months' },
    { id: 'ldl', title: 'LDL cholesterol', sub: 'Last 6 months' },
    { id: 'tg', title: 'Triglycerides', sub: 'Last 6 months' },
    { id: 'b12', title: 'Vitamin B12', sub: 'Last 6 months' },
  ] },
  food: { title: 'Select food logs to share', hint: 'Choose how far back to share with', single: true, noun: 'range', opts: [
    { id: '7', title: 'Last 7 days', sub: 'Meals and macros' },
    { id: '14', title: 'Last 14 days', sub: 'Meals and macros' },
    { id: '30', title: 'Last 30 days', sub: 'Meals and macros' },
  ] },
  supp: { title: 'Select supplements to share', hint: 'Only the supplements you tick will be shared with', noun: 'supplement', opts: [
    { id: 'd3', title: 'Vitamin D3', sub: '2000 IU, once daily' },
    { id: 'o3', title: 'Omega-3', sub: '1000 mg, once daily' },
    { id: 'mg', title: 'Magnesium glycinate', sub: '200 mg, at night' },
  ] },
  meds: { title: 'Select medications to share', hint: 'Only the medications you tick will be shared with', noun: 'medication', opts: [
    { id: 'met', title: 'Metformin XR', sub: '1000 mg, once daily with dinner' },
    { id: 'cet', title: 'Cetirizine', sub: '10 mg, as needed' },
  ] },
}
const SHARE_ITEMS = [
  { key: 'trends', icon: 'trends', label: 'Lab trends', sub: 'Last 6 months' },
  { key: 'food', icon: 'diet', label: 'Food logs', sub: 'Last 7 days' },
  { key: 'supp', icon: 'insight', label: 'Supplements', sub: 'Current list' },
  { key: 'meds', icon: 'medication', label: 'Medications', sub: 'Current list' },
  { key: 'records', icon: 'record', label: 'Medical records', sub: 'Choose from your vault' },
]
export type Convo = { id: string; name: string; role: string; when: string; unread: boolean; messages: Msg[] }

const CONVOS: Convo[] = [
  {
    id: 'uy', name: 'Dr. Raymond Uy', role: 'Endocrinology', when: '9:42 AM', unread: true,
    messages: [
      { id: '1', mine: true, body: 'Hi Doc, my fasting numbers this week were 104 to 118. Okay lang po ba?' },
      { id: '2', mine: false, body: 'Hi Janah! I saw your logs in Bridgette. Steady naman. Keep logging 3 times a week.' },
      { id: '3', mine: false, body: 'Don\'t forget the B12 with your next blood test. See you December 15.' },
    ],
  },
  {
    id: 'lim', name: 'Dr. Patricia Lim-Aquino', role: 'Obstetrics and Gynecology', when: 'Yesterday', unread: false,
    messages: [
      { id: '1', mine: true, body: 'Good afternoon Doc, pwede po bang mag-reschedule ng check up?' },
      { id: '2', mine: false, body: 'Sure! My clinic is open Thursday at 2 PM. Will that work?' },
      { id: '3', mine: true, body: 'Yes po, Thursday works. Salamat po!' },
    ],
  },
  {
    id: 'dizon', name: 'Mark Dizon, PT', role: 'Physical therapy', when: 'Mon', unread: true,
    messages: [
      { id: '1', mine: false, body: 'Hi Janah, here is your home exercise list for this week. 3 sets each, rest day on Wednesday.' },
    ],
  },
  {
    id: 'villareal', name: 'Coach Jessa Villareal', role: 'Fitness coaching', when: 'Sun', unread: false,
    messages: [
      { id: '1', mine: false, body: 'Great job on your workouts this week! Keep it up.' },
      { id: '2', mine: true, body: 'Thank you Coach! Same schedule next week?' },
    ],
  },
  {
    id: 'reyes', name: 'Dr. Bianca Reyes-Tan', role: 'Dermatology', when: 'Oct 28', unread: false,
    messages: [
      { id: '1', mine: false, body: 'Your follow up is set for next month. Message me here if you have questions before then.' },
    ],
  },
]

function initials(name: string) {
  return name.replace(/^(dr\.?|coach)\s+/i, '').replace(/,.*$/, '').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
}

export function SampleList({ accent, onOpen, query = '', convos }: { accent: string; onOpen: (c: Convo) => void; query?: string; convos?: Convo[] }) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = (convos || CONVOS).filter((c) => {
    const hay = [c.name, c.role, ...c.messages.map((m) => m.body)].join(' ').toLowerCase()
    return terms.every((t) => hay.includes(t))
  })
  if (list.length === 0) return <Text style={s.noResults}>No conversations match. Try a doctor's name or a word from a message.</Text>
  return (
    <View style={s.block}>
      {list.map((c, i) => {
        const last = c.messages[c.messages.length - 1] || { mine: false, body: 'Say hello', id: '' }
        return (
          <TouchableOpacity key={c.id} style={[s.row, i > 0 && s.divider]} onPress={() => onOpen(c)} accessibilityRole="button">
            <Pic name={c.name} accent={accent} size={50} />
            <View style={{ flex: 1 }}>
              <View style={s.topLine}>
                <Text style={s.name} numberOfLines={1}>{c.name}</Text>
                <Text style={s.when}>{c.when}</Text>
              </View>
              <Text style={s.role} numberOfLines={1}>{c.role}</Text>
              <View style={s.previewLine}>
                <Text style={[s.preview, c.unread && s.previewUnread]} numberOfLines={1}>{last.mine ? 'You: ' : ''}{last.body}</Text>
                {c.unread && <View style={[s.dot, { backgroundColor: accent }]} />}
              </View>
            </View>
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

export type LiveCfg = { kidId?: string; kidName?: string; patientId: string; providerId: string; myId: string; myRole: 'patient' | 'caregiver'; myName: string; others: { id: string; name: string; role: string }[] }

export function SampleThread({ convo, accent, onBack, onOpenProfile, live }: { convo: Convo; accent: string; onBack: () => void; onOpenProfile?: (name: string) => void; live?: LiveCfg }) {
  const [msgs, setMsgs] = useState<Msg[]>(live ? [] : convo.messages)
  const [liveShare, setLiveShare] = useState<LiveShare | null>(null)
  const [loadingLive, setLoadingLive] = useState(!!live)
  const [sending, setSending] = useState(false)
  const TD: Record<string, any> = live ? (liveShare?.series || {}) : TREND_DATA
  function fmtWhen(iso: string) {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
    const h = d.getHours()
    return `${mon} ${d.getDate()}, ${((h + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
  }
  async function loadLiveMessages(scroll = false) {
    if (!live) return
    let q: any = supabase.from('messages').select('id, sender_id, sender_role, sender_name, body, attachments, created_at').eq('patient_id', live.patientId).eq('provider_id', live.providerId)
    q = live.kidId ? q.eq('kid_id', live.kidId) : q.is('kid_id', null)
    let res: any = await q.order('created_at', { ascending: true })
    if (res.error) res = await supabase.from('messages').select('id, sender_id, sender_role, sender_name, body, created_at').eq('patient_id', live.patientId).eq('provider_id', live.providerId).order('created_at', { ascending: true })
    const rows: any[] = res.data || []
    const out: Msg[] = []
    const sharedMap: Record<string, string> = {}
    for (const r of rows) {
      const mine = r.sender_id === live.myId
      const a = Array.isArray(r.attachments) ? r.attachments[0] : null
      if (a?.type === 'share') {
        out.push({ id: r.id, mine, kind: 'share', body: a.label, icon: a.icon, pk: a.pk, items: a.items, sub: `${a.items?.length || 0} selected`, sharedAt: fmtWhen(a.sharedAt || r.created_at) })
        if (mine) (a.items || []).forEach((it: any) => { sharedMap[`${convo.id}:${a.pk}:${it.id}`] = fmtWhen(a.sharedAt || r.created_at) })
      } else if (a?.type === 'file') {
        out.push({ id: r.id, mine, kind: 'file', body: a.name, icon: 'attach', sub: a.size ? `${Math.max(1, Math.round(a.size / 1024))} KB` : 'File', path: a.path })
      } else if (a?.type === 'photo') {
        out.push({ id: r.id, mine, kind: 'photo', body: 'Photo', path: a.path, uri: '' })
      } else {
        out.push({ id: r.id, mine, body: live.kidName ? String(r.body || '').replace(`[${live.kidName}] `, '') : (r.body || '') })
      }
    }
    for (const m of out) if (m.kind === 'photo' && m.path) m.uri = await signedUrl(m.path)
    setMsgs(out)
    setShared((x) => ({ ...x, ...sharedMap }))
    setLoadingLive(false)
    if (scroll) setTimeout(() => ref.current?.scrollToEnd({ animated: true }), 80)
  }
  useEffect(() => {
    if (!live) return
    loadShareData(live.patientId).then(setLiveShare).catch(() => {})
    loadLiveMessages(true)
    const t = setInterval(() => loadLiveMessages(false), 5000)
    return () => clearInterval(t)
  }, [live?.patientId, live?.providerId])
  const [viewShare, setViewShare] = useState<Msg | null>(null)
  const [menuMsg, setMenuMsg] = useState<Msg | null>(null)
  const [forwarding, setForwarding] = useState<Msg | null>(null)
  function msgText(m: Msg) {
    if (m.kind === 'photo') return 'Photo'
    if (m.kind === 'share') return `${m.body}${m.items?.length ? `: ${m.items.map((i) => i.title).join(', ')}` : ''}`
    return m.body
  }
  const [copied, setCopied] = useState(false)
  async function copyMsg(m: Msg) {
    setMenuMsg(null)
    const ok = await copyText(msgText(m))
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } else {
      Alert.alert('Copy is not available', 'Update the app to turn on copying.')
    }
  }
  function deleteMsg(m: Msg) {
    setMenuMsg(null)
    Alert.alert('Delete message?', 'This removes it from the chat on your side.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { setMsgs((x) => x.filter((y) => y.id !== m.id)); if (live) supabase.from('messages').delete().eq('id', m.id).then(() => {}) } },
    ])
  }
  async function forwardTo(target: Convo) {
    const m = forwarding
    if (!m) return
    if (live) {
      const att = m.kind === 'share' ? { type: 'share', pk: m.pk, label: m.body, icon: m.icon, sharedAt: new Date().toISOString(), items: m.items } : m.kind === 'file' ? { type: 'file', name: m.body, path: m.path } : m.kind === 'photo' ? { type: 'photo', path: m.path } : null
      const { error } = await supabase.from('messages').insert({ patient_id: live.patientId, provider_id: target.id, sender_id: live.myId, sender_role: live.myRole, sender_name: live.myName, body: att ? `Forwarded: ${m.body}` : m.body, ...(att ? { attachments: [att] } : {}) })
      setForwarding(null)
      Alert.alert(error ? 'Could not forward' : 'Forwarded', error ? 'Please try again.' : `Sent to ${target.name}.`)
      return
    }
    const copy: Msg = { ...m, id: String(Date.now()) + Math.random(), mine: true }
    target.messages = [...target.messages, copy]
    target.when = 'Now'
    setForwarding(null)
    Alert.alert('Forwarded', `Sent to ${target.name}.`)
  }
  const [text, setText] = useState('')
  const [menu, setMenu] = useState(false)
  const [kbOpen, setKbOpen] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true))
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false))
    return () => { show.remove(); hide.remove() }
  }, [])
  const [pending, setPending] = useState<Msg[]>([])
  const [pickKey, setPickKey] = useState<string | null>(null)
  const [shared, setShared] = useState<Record<string, string>>({ ...SHARED })
  const [chosen, setChosen] = useState<string[]>([])
  const records = getDoctorRecords()
  const roleOf: Record<string, string> = {}
  CONVOS.forEach((c) => { roleOf[c.name] = c.role })
  const recOpts: Opt[] = live ? ((liveShare?.groups.records.opts || []) as Opt[]) : [...records, ...SELF_SAMPLES].map((r: any) => {
    const doctor = !String(r.id).startsWith('me-')
    const at = addedAt(r)
    const specialty = doctor ? (roleOf[r.lab_facility] || '') : ''
    const cat = ['lab', 'prescription', 'imaging', 'consultation'].includes(r.record_type) ? r.record_type : 'other'
    const prettyDate = r.record_date ? new Date(r.record_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''
    return {
      id: r.id,
      title: r.title,
      sub: `${doctor ? 'From' : 'Added by'} ${r.lab_facility}${prettyDate ? `, ${prettyDate}` : ''}`,
      date: r.record_date || '',
      specialty,
      source: doctor ? 'doctor' : 'self',
      cat,
      summary: r.summary || '',
      docNo: docNumber(r),
      addedDate: at.date,
      addedTime: at.time,
      from: r.lab_facility,
      hay: [r.title, r.lab_facility, specialty, cat, CATS.find((c) => c.key === cat)?.label, r.summary, r.record_date, prettyDate, docNumber(r), at.date, at.time, doctor ? 'added by doctor' : 'added by you self'].join(' ').toLowerCase(),
    } as Opt
  })
  const [q, setQ] = useState('')
  const [preview, setPreview] = useState<Opt | null>(null)
  const [trendPrev, setTrendPrev] = useState<Opt | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'specialty'>('newest')
  const [srcF, setSrcF] = useState<'all' | 'doctor' | 'self'>('all')
  const [catF, setCatF] = useState<string>('all')
  const [dSort, setDSort] = useState<'newest' | 'oldest' | 'specialty'>('newest')
  const [dSrc, setDSrc] = useState<'all' | 'doctor' | 'self'>('all')
  const [dCat, setDCat] = useState<string>('all')
  const dirty = dSort !== 'newest' || dSrc !== 'all' || dCat !== 'all'
  function openFilter() { setDSort(sortBy); setDSrc(srcF); setDCat(catF); setFilterOpen(true) }
  function applyFilter() { setSortBy(dSort); setSrcF(dSrc); setCatF(dCat); setFilterOpen(false) }
  const filtersOn = sortBy !== 'newest' || srcF !== 'all' || catF !== 'all'
  function viewOpts(opts: Opt[]) {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    let out = opts.filter((o) => terms.every((t) => (o.hay || o.title.toLowerCase()).includes(t)))
    if (srcF !== 'all') out = out.filter((o) => o.source === srcF)
    if (catF !== 'all') out = out.filter((o) => o.cat === catF)
    out = [...out].sort((a, b) => {
      if (sortBy === 'specialty') return (a.specialty || 'zzz').localeCompare(b.specialty || 'zzz') || (b.date || '').localeCompare(a.date || '')
      return sortBy === 'oldest' ? (a.date || '').localeCompare(b.date || '') : (b.date || '').localeCompare(a.date || '')
    })
    return out
  }
  const cfg = pickKey === 'records'
    ? { title: 'Select records to share', hint: 'Only the records you tick will be shared with', noun: 'record', single: false, opts: recOpts }
    : pickKey ? { single: false, ...(live ? (liveShare?.groups[pickKey] || { title: 'Loading', hint: '', noun: 'item', opts: [] }) : OPTIONS[pickKey]) } : null
  const item = SHARE_ITEMS.find((x) => x.key === pickKey)
  function toggle(id: string) {
    tick()
    if (cfg?.single) { setChosen([id]); return }
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  }
  function addPicked() {
    if (!cfg || !item || chosen.length === 0) return
    const first = cfg.opts.find((o) => o.id === chosen[0])
    const sub = cfg.single || chosen.length === 1 ? (first?.title || '') : `${chosen.length} ${cfg.noun}s selected`
    push({ body: item.label, kind: 'share', icon: item.icon, sub, ids: chosen, pk: pickKey || '', items: chosen.map((id) => cfg.opts.find((o) => o.id === id)).filter(Boolean).map((o: any) => ({ id: o.id, title: o.title, sub: o.sub })) })
    setChosen([])
    setPickKey(null)
  }
  function openPick(k: string) { setChosen([]); setQ(''); setFilterOpen(false); setSortBy('newest'); setSrcF('all'); setCatF('all'); setMenu(false); setPickKey(k) }
  const [dots, setDots] = useState(false)
  useEffect(() => { if (pickKey || preview || trendPrev || filterOpen || menuMsg || forwarding || viewShare || dots || menu) tick() }, [pickKey, preview, trendPrev, filterOpen, menuMsg, forwarding, viewShare, dots, menu])
  const prog = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(prog, { toValue: menu ? 1 : 0, duration: menu ? 220 : 150, easing: menu ? Easing.out(Easing.back(1.4)) : Easing.out(Easing.quad), useNativeDriver: true }).start()
  }, [menu])
  const rot = prog.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] })
  const menuOpacity = prog.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0.6, 1], extrapolate: 'clamp' })
  const menuY = prog.interpolate({ inputRange: [0, 1], outputRange: [14, 0] })
  const menuScale = prog.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] })
  const ref = useRef<any>(null)
  useEffect(() => { setTimeout(() => ref.current?.scrollToEnd({ animated: false }), 50) }, [])
  async function sendLive() {
    if (!live || sending) return
    const body = text.trim()
    if (!body && pending.length === 0) return
    setSending(true)
    try {
      const iso = new Date().toISOString()
      const base: any = { patient_id: live.patientId, provider_id: live.providerId, sender_id: live.myId, sender_role: live.myRole, sender_name: live.myName, ...(live.kidId ? { kid_id: live.kidId, kid_name: live.kidName || null } : {}) }
      for (const m of pending) {
        let att: any = null
        if (m.kind === 'share' && m.pk && liveShare) {
          const built = await buildItems(live.patientId, liveShare, m.pk, m.items || [])
          att = { type: 'share', pk: m.pk, label: m.body, icon: m.icon, sharedAt: iso, items: built }
        } else if (m.kind === 'file' && m.uri) {
          const path = await uploadChatFile(live.patientId, live.providerId, m.uri, m.fname || m.body, m.mime || 'application/pdf')
          att = { type: 'file', name: m.body, path, size: m.size }
        } else if (m.kind === 'photo' && m.uri) {
          const path = await uploadChatFile(live.patientId, live.providerId, m.uri, `photo_${Date.now()}.jpg`, m.mime || 'image/jpeg')
          att = { type: 'photo', path }
        }
        if (!att) continue
        const { error } = await supabase.from('messages').insert({ ...base, body: att.type === 'share' ? `Shared ${m.body}` : att.type === 'file' ? `File: ${m.body}` : 'Photo', attachments: [att] })
        if (error) throw error
      }
      if (body) {
        const { error } = await supabase.from('messages').insert({ ...base, body: live.kidName ? `[${live.kidName}] ${body}` : body })
        if (error) throw error
      }
      setPending([])
      setText('')
      await loadLiveMessages(true)
    } catch (e: any) {
      const msg = String(e?.message || '')
      Alert.alert('Could not send', msg.includes('attachments') ? 'Run supabase/messages_attachments.sql in your Supabase SQL editor first, then try again.' : 'Please check your connection and try again.')
    }
    setSending(false)
  }
  function send() {
    if (live) { sendLive(); return }
    const body = text.trim()
    if (!body && pending.length === 0) return
    const stamp = nowLabel()
    const upd: Record<string, string> = {}
    pending.forEach((m) => { if (m.kind === 'share' && m.ids && m.pk) m.ids.forEach((id) => { upd[`${convo.id}:${m.pk}:${id}`] = stamp }) })
    if (Object.keys(upd).length) { Object.assign(SHARED, upd); setShared((x) => ({ ...x, ...upd })) }
    const out: Msg[] = [...pending.map((m) => ({ ...m, mine: true, sharedAt: m.kind === 'share' ? stamp : undefined }))]
    if (body) out.push({ id: String(Date.now()), mine: true, body })
    setMsgs((m) => [...m, ...out])
    setPending([])
    setText('')
    setTimeout(() => ref.current?.scrollToEnd({ animated: true }), 80)
  }
  function push(m: Omit<Msg, 'id' | 'mine'>) {
    setPending((x) => [...x, { id: String(Date.now()) + Math.random(), mine: true, ...m }])
    setMenu(false)
  }
  async function pickFile() {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true })
      if (!r.canceled && r.assets?.[0]) {
        const a = r.assets[0]
        push({ body: a.name, kind: 'file', icon: 'attach', sub: a.size ? `${Math.max(1, Math.round(a.size / 1024))} KB` : 'File', uri: a.uri, mime: a.mimeType, fname: a.name, size: a.size })
      }
    } catch (e) {}
  }
  async function pickPhoto() {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
      if (!r.canceled && r.assets?.[0]) push({ body: 'Photo', kind: 'photo', uri: r.assets[0].uri, mime: r.assets[0].mimeType || 'image/jpeg' })
    } catch (e) {}
  }
  return (
    <KeyboardAvoidingView style={[s.container, { backgroundColor: 'transparent' }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenBackground />
      <View style={s.threadHead}>
        <TouchableOpacity onPress={onBack} style={s.backBtn} accessibilityLabel="Back"><Icon name="back" size={22} color="#383A33" /></TouchableOpacity>
        <Pic name={convo.name} accent={accent} size={40} onPress={onOpenProfile ? () => onOpenProfile(convo.name) : undefined} />
        <View style={{ flex: 1 }}>
          <Text style={s.threadName} numberOfLines={1}>{convo.name}</Text>
          <Text style={s.role}>{convo.role}</Text>
        </View>
        <TouchableOpacity style={s.headBtn} onPress={() => Alert.alert('Book an appointment', `Appointment booking with ${convo.name} opens here. This is a sample for now.`)} accessibilityLabel="Book an appointment">
          <Icon name="bookappt" size={19} color={accent} />
        </TouchableOpacity>
        <TouchableOpacity style={[s.headBtn, dots && { backgroundColor: accent }]} onPress={() => setDots((v) => !v)} accessibilityLabel="More options">
          <View style={{ gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={[s.dotPt, { backgroundColor: dots ? '#fff' : accent }]} />)}</View>
        </TouchableOpacity>
        {dots && (
          <View style={s.dotsMenu}>
            <TouchableOpacity style={s.dotsRow} onPress={() => { setDots(false); Alert.alert('Add a caregiver', 'Caregivers you add can message this doctor for you, and every message shows it came from them. This is a sample for now.') }}>
              <Icon name="careteam" size={17} color="#383A33" /><Text style={s.dotsText}>Add a caregiver</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.dotsRow, s.divider]} onPress={() => { setDots(false); Alert.alert('Archive this chat?', 'It moves out of your Messages list. You can find it again later.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Archive', onPress: onBack }]) }}>
              <Icon name="vault" size={17} color="#383A33" /><Text style={s.dotsText}>Archive</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.dotsRow, s.divider]} onPress={() => { setDots(false); Alert.alert('Delete messages?', 'This clears the conversation on your side.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => setMsgs([]) }]) }}>
              <Icon name="delete" size={17} color="#B23A2E" /><Text style={[s.dotsText, { color: '#B23A2E' }]}>Delete messages</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      {copied && (
        <View style={s.toastWrap} pointerEvents="none">
          <View style={s.toast}><Icon name="ok" size={16} color="#fff" /><Text style={s.toastText}>Copied</Text></View>
        </View>
      )}
      {menuMsg && (
        <View style={s.previewWrap}>
          <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setMenuMsg(null)} />
          <View style={s.previewCard}>
            <View style={s.msgPreview}><Text style={s.msgPreviewText} numberOfLines={3}>{msgText(menuMsg)}</Text></View>
            {menuMsg.kind !== 'photo' && (
              <TouchableOpacity style={s.msgAct} onPress={() => copyMsg(menuMsg)}><Icon name="notes" size={18} color="#383A33" /><Text style={s.msgActText}>Copy</Text></TouchableOpacity>
            )}
            <TouchableOpacity style={[s.msgAct, menuMsg.kind !== 'photo' && s.divider]} onPress={() => { setForwarding(menuMsg); setMenuMsg(null) }}><Icon name="share" size={18} color="#383A33" /><Text style={s.msgActText}>Forward</Text></TouchableOpacity>
            <TouchableOpacity style={[s.msgAct, s.divider]} onPress={() => deleteMsg(menuMsg)}><Icon name="delete" size={18} color="#B23A2E" /><Text style={[s.msgActText, { color: '#B23A2E' }]}>Delete</Text></TouchableOpacity>
          </View>
        </View>
      )}
      {forwarding && (
        <View style={s.previewWrap}>
          <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setForwarding(null)} />
          <View style={s.previewCard}>
            <TouchableOpacity style={s.sheetX} onPress={() => setForwarding(null)} accessibilityLabel="Close"><Icon name="close" size={18} color="#383A33" /></TouchableOpacity>
            <Text style={[s.paperTitle, { fontSize: 18 }]}>Forward to</Text>
            <Text style={s.paperMeta}>Choose who should get this message.</Text>
            {(live ? live.others.map((o) => ({ id: o.id, name: o.name, role: o.role, when: '', unread: false, messages: [] as Msg[] })) : CONVOS.filter((c) => c.id !== convo.id)).map((c, i) => (
              <TouchableOpacity key={c.id} style={[s.fwdRow, i > 0 && s.divider]} onPress={() => forwardTo(c)} accessibilityRole="button">
                <Pic name={c.name} accent={accent} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={s.shareTitle} numberOfLines={1}>{c.name}</Text>
                  <Text style={s.shareSub} numberOfLines={1}>{c.role}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
      {viewShare && (
        <View style={s.previewWrap}>
          <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setViewShare(null)} />
          <View style={s.previewCard}>
            <TouchableOpacity style={s.sheetX} onPress={() => setViewShare(null)} accessibilityLabel="Close"><Icon name="close" size={18} color="#383A33" /></TouchableOpacity>
            <Text style={[s.paperTitle, { fontSize: 18 }]}>{viewShare.body}</Text>
            <Text style={s.paperMeta}>Shared with {convo.name}{viewShare.sharedAt ? `, ${viewShare.sharedAt}` : ''}</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {(viewShare.items || []).map((it, i) => {
                const td: any = viewShare.pk === 'trends' ? (seriesFromItem(it) || TD[it.id]) : undefined
                return (
                  <View key={it.id} style={[s.shareItemRow, i > 0 && s.divider]}>
                    <Text style={s.shareTitle}>{it.title}</Text>
                    <Text style={s.shareSub}>{it.sub}</Text>
                    {td && <View style={s.chartBox}><TrendChart vals={td.vals} accent={accent} width={270} labels={td.labels} /></View>}
                  </View>
                )
              })}
            </ScrollView>
            <Text style={s.sampleNote}>{live ? `This is exactly what ${convo.name} can see.` : `Sample data. This is what ${convo.name} can see.`}</Text>
          </View>
        </View>
      )}
      <ScrollView ref={ref} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 8, flexGrow: 1 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        <Pressable style={{ flexGrow: 1 }} onPress={Keyboard.dismiss}>
        {msgs.map((m) => (
          <View key={m.id} style={[s.bubbleWrap, m.mine ? s.mine : s.theirs, !m.mine && s.theirsRow]}>
            {!m.mine && <Pic name={convo.name} accent={accent} size={34} onPress={onOpenProfile ? () => onOpenProfile(convo.name) : undefined} />}
            <View style={{ flexShrink: 1, alignItems: m.mine ? 'flex-end' : 'flex-start' }}>
            {!m.mine && <Text style={s.senderName}>{convo.name}</Text>}
            {m.kind === 'photo' && m.uri ? (
              <HoldPop onLongPress={m.mine ? () => setMenuMsg(m) : undefined}>
                <Image source={{ uri: m.uri }} style={s.photoMsg} resizeMode="cover" />
              </HoldPop>
            ) : m.kind ? (
              <HoldPop onPress={() => (m.kind === 'file' && m.path ? signedUrl(m.path).then((u) => { if (u) Linking.openURL(u) }) : m.items?.length && setViewShare(m))} onLongPress={m.mine ? () => setMenuMsg(m) : undefined}>
                <View style={s.sentShare}>
                  <View style={s.sentHead}>
                    <View style={s.shareIcon}><Icon name={(m.icon || 'record') as any} size={18} color={accent} /></View>
                    <View style={{ flexShrink: 1, flex: 1 }}>
                      <Text style={s.shareTitle} numberOfLines={1}>{m.body}</Text>
                      <Text style={s.shareSub} numberOfLines={1}>{m.sharedAt ? `Shared ${m.sharedAt}` : m.sub}</Text>
                    </View>
                  </View>
                  {m.items && m.items.length > 0 && (
                    <View style={s.sentList}>
                      {m.items.slice(0, 3).map((it) => (
                        <View key={it.id} style={s.sentItem}>
                          <View style={[s.sentDot, { backgroundColor: accent }]} />
                          <Text style={s.sentItemText} numberOfLines={1}>{it.title}</Text>
                        </View>
                      ))}
                      {m.items.length > 3 && <Text style={s.sentMore}>+{m.items.length - 3} more</Text>}
                      <Text style={[s.sentTap, { color: accent }]}>Tap to view</Text>
                    </View>
                  )}
                </View>
              </HoldPop>
            ) : (
              <HoldPop onLongPress={m.mine ? () => setMenuMsg(m) : undefined}>
                <View style={[s.bubble, m.mine ? { backgroundColor: accent } : s.bubbleTheirs]}>
                  <Text style={[s.bubbleText, m.mine && { color: '#fff' }]}>{m.body}</Text>
                </View>
              </HoldPop>
            )}
            </View>
          </View>
        ))}
        {!live && <Text style={s.sample}>Sample conversation. Messages are not sent yet.</Text>}
        {live && loadingLive && <Text style={s.sample}>Loading messages</Text>}
        {live && !loadingLive && msgs.length === 0 && <Text style={s.sample}>No messages yet. Say hello.</Text>}
        </Pressable>
      </ScrollView>
      <Modal visible={!!pickKey} transparent animationType="fade" onRequestClose={() => setPickKey(null)}>
        <View style={s.backdrop}>
          <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setPickKey(null)} />
          {cfg && (
            <View style={s.sheet}>
              <TouchableOpacity style={s.sheetX} onPress={() => setPickKey(null)} accessibilityRole="button" accessibilityLabel="Close">
                <Icon name="close" size={18} color="#383A33" />
              </TouchableOpacity>
              <Text style={[s.sheetTitle, { paddingRight: 40 }]}>{cfg.title}</Text>
              <Text style={s.sheetSub}>{cfg.hint} {convo.name}.</Text>
              {pickKey === 'records' && (
                <View style={{ marginBottom: 8, zIndex: 20 }}>
                  <View style={s.searchRow}>
                    <View style={s.searchBox}>
                      <Icon name="search" size={16} color="#4F5048" />
                      <TextInput style={s.searchInput} value={q} onChangeText={setQ} placeholder="Search name, doctor, date, number" placeholderTextColor="#8A8B80" autoCorrect={false} returnKeyType="search" />
                      {q.length > 0 && <TouchableOpacity onPress={() => setQ('')} accessibilityLabel="Clear search"><Icon name="close" size={16} color="#4F5048" /></TouchableOpacity>}
                    </View>
                    <TouchableOpacity style={[s.filterBtn, (filterOpen || filtersOn) && { backgroundColor: accent }]} onPress={openFilter} accessibilityLabel="Filter and sort">
                      <View style={{ gap: 3, alignItems: 'center' }}>
                        {[16, 11, 6].map((w) => <View key={w} style={{ width: w, height: 2, borderRadius: 1, backgroundColor: filterOpen || filtersOn ? '#fff' : accent }} />)}
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
              {!cfg.single && (() => {
                const vis = pickKey === 'records' ? viewOpts(cfg.opts) : cfg.opts
                const allOn = vis.length > 0 && vis.every((o) => chosen.includes(o.id))
                return (
                  <View style={s.selectAllRow}>
                    <Text style={s.selectedCount}>{chosen.length} selected</Text>
                    <TouchableOpacity
                      disabled={vis.length === 0}
                      onPress={() => setChosen((c) => (allOn ? c.filter((id) => !vis.some((o) => o.id === id)) : Array.from(new Set([...c, ...vis.map((o) => o.id)]))))}
                      accessibilityRole="button"
                    >
                      <Text style={[s.selectAllText, { color: accent }, vis.length === 0 && { opacity: 0.4 }]}>{allOn ? 'Unselect all' : 'Select all'}</Text>
                    </TouchableOpacity>
                  </View>
                )
              })()}
              <ScrollView style={pickKey === 'records' ? { height: 300 } : { maxHeight: 360 }} keyboardShouldPersistTaps="handled">
                {(pickKey === 'records' ? viewOpts(cfg.opts) : cfg.opts).length === 0 && <Text style={s.noResults}>No records match. Try another word or clear the filters.</Text>}
                {(pickKey === 'records' ? viewOpts(cfg.opts) : cfg.opts).map((r, i) => {
                  const on = chosen.includes(r.id)
                  return (
                    <View key={r.id} style={[s.recRow, i > 0 && s.divider]}>
                      <TouchableOpacity style={s.recMain} onPress={() => toggle(r.id)} accessibilityRole={cfg.single ? 'radio' : 'checkbox'} accessibilityState={{ checked: on }}>
                        <View style={[s.check, cfg.single && { borderRadius: 12 }, on && { backgroundColor: accent, borderColor: accent }]}>{on && <Icon name="ok" size={14} color="#fff" />}</View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.shareTitle} numberOfLines={1}>{r.title}</Text>
                          <Text style={s.shareSub} numberOfLines={1}>{r.sub}</Text>
                          <Text style={[s.lastTaken, !shared[`${convo.id}:${pickKey}:${r.id}`] && s.notShared]} numberOfLines={1}>{shared[`${convo.id}:${pickKey}:${r.id}`] ? `Last shared: ${shared[`${convo.id}:${pickKey}:${r.id}`]}` : 'Not shared yet'}</Text>
                        </View>
                      </TouchableOpacity>
                      {pickKey === 'trends' && (
                        <TouchableOpacity style={s.eyeBtn} onPress={() => setTrendPrev(r)} accessibilityLabel={`Preview ${r.title} trend`}>
                          <Icon name="trends" size={18} color={accent} />
                        </TouchableOpacity>
                      )}
                      {pickKey === 'records' && (
                        <TouchableOpacity style={s.eyeBtn} onPress={() => setPreview(r)} accessibilityLabel={`Preview ${r.title}`}>
                          <Icon name="eye" size={18} color={accent} />
                        </TouchableOpacity>
                      )}
                    </View>
                  )
                })}
              </ScrollView>
              <TouchableOpacity style={[s.addBtn, { backgroundColor: accent }, chosen.length === 0 && { opacity: 0.4 }]} onPress={addPicked} disabled={chosen.length === 0}>
                <Text style={s.addBtnText}>{chosen.length === 0 ? 'Select to continue' : cfg.single ? 'Add' : `Add ${chosen.length} ${cfg.noun}${chosen.length > 1 ? 's' : ''}`}</Text>
              </TouchableOpacity>
            </View>
          )}
          {filterOpen && pickKey === 'records' && (
            <View style={s.previewWrap}>
              <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setFilterOpen(false)} />
              <View style={s.filterCard}>
                <Text style={s.filterHead}>Filter and sort</Text>
                <Text style={s.filterLabel}>Sort by</Text>
                      <View style={s.chips}>
                        {([['newest', 'Newest'], ['oldest', 'Oldest'], ['specialty', 'Specialty']] as const).map(([k, l]) => (
                          <TouchableOpacity key={k} style={[s.chip, dSort === k && { backgroundColor: accent, borderColor: accent }]} onPress={() => setDSort(k)}><Text style={[s.chipText, dSort === k && { color: '#fff' }]}>{l}</Text></TouchableOpacity>
                        ))}
                      </View>
                      <Text style={s.filterLabel}>Added by</Text>
                      <View style={s.chips}>
                        {([['all', 'All'], ['doctor', 'Doctor'], ['self', 'Me']] as const).map(([k, l]) => (
                          <TouchableOpacity key={k} style={[s.chip, dSrc === k && { backgroundColor: accent, borderColor: accent }]} onPress={() => setDSrc(k)}><Text style={[s.chipText, dSrc === k && { color: '#fff' }]}>{l}</Text></TouchableOpacity>
                        ))}
                      </View>
                      <Text style={s.filterLabel}>Category</Text>
                      <View style={s.chips}>
                        {[{ key: 'all', label: 'All' }, ...CATS].map((c) => (
                          <TouchableOpacity key={c.key} style={[s.chip, dCat === c.key && { backgroundColor: accent, borderColor: accent }]} onPress={() => setDCat(c.key)}><Text style={[s.chipText, dCat === c.key && { color: '#fff' }]}>{c.label}</Text></TouchableOpacity>
                        ))}
                      </View>
                <View style={s.filterBtns}>
                  <TouchableOpacity style={[s.resetPill, !dirty && { opacity: 0.4 }]} disabled={!dirty} onPress={() => { setDSort('newest'); setDSrc('all'); setDCat('all') }}>
                    <Text style={s.resetPillText}>Reset</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[s.doneBtn, { backgroundColor: accent }]} onPress={applyFilter}>
                    <Text style={s.doneBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
          {trendPrev && TD[trendPrev.id] && (() => {
            const d = TD[trendPrev.id]
            const last = d.vals[d.vals.length - 1]
            const first = d.vals[0]
            return (
              <View style={s.previewWrap}>
                <TouchableOpacity style={s.previewDim} activeOpacity={1} onPress={() => setTrendPrev(null)} />
                <View style={s.previewCard}>
                  <TouchableOpacity style={[s.previewCheck, chosen.includes(trendPrev.id) && { backgroundColor: accent, borderColor: accent }]} onPress={() => toggle(trendPrev.id)} accessibilityRole="checkbox" accessibilityState={{ checked: chosen.includes(trendPrev.id) }} accessibilityLabel="Select this trend">
                    {chosen.includes(trendPrev.id) && <Icon name="ok" size={18} color="#fff" />}
                  </TouchableOpacity>
                  <Text style={[s.paperTitle, { fontSize: 18 }]}>{trendPrev.title}</Text>
                  <Text style={s.paperMeta}>{live ? 'Your latest results' : 'Last 6 months, sample data'}</Text>
                  <View style={s.trendBig}>
                    <Text style={s.trendNum}>{last}</Text>
                    <Text style={s.trendUnit}>{d.unit}</Text>
                  </View>
                  <View style={s.chartBox}><TrendChart vals={d.vals} accent={accent} width={290} labels={d.labels} /></View>
                  <View style={s.previewRow}><Text style={s.previewKey}>{live ? 'Earliest shown' : 'Six months ago'}</Text><Text style={s.previewVal}>{first} {d.unit}</Text></View>
                  <View style={s.previewRow}><Text style={s.previewKey}>Latest</Text><Text style={s.previewVal}>{last} {d.unit}</Text></View>
                  <View style={s.previewRow}><Text style={s.previewKey}>Reference range</Text><Text style={s.previewVal}>{d.ref}</Text></View>
                  <View style={s.previewBtns}>
                    <TouchableOpacity style={s.renameCancelBtn} onPress={() => setTrendPrev(null)}><Text style={s.renameCancelTxt}>Close</Text></TouchableOpacity>
                  </View>
                </View>
              </View>
            )
          })()}
          {preview && (
            <View style={s.previewWrap}>
              <TouchableOpacity style={StyleSheet.flatten([s.previewDim])} activeOpacity={1} onPress={() => setPreview(null)} />
              <View style={s.previewCard}>
                <TouchableOpacity style={[s.previewCheck, chosen.includes(preview.id) && { backgroundColor: accent, borderColor: accent }]} onPress={() => toggle(preview.id)} accessibilityRole="checkbox" accessibilityState={{ checked: chosen.includes(preview.id) }} accessibilityLabel="Select this record">
                  {chosen.includes(preview.id) && <Icon name="ok" size={18} color="#fff" />}
                </TouchableOpacity>
                <View style={s.paper}>
                  <Text style={s.paperTitle} numberOfLines={3}>{preview.title}</Text>
                  <Text style={s.paperMeta}>{preview.from}{preview.specialty ? `, ${preview.specialty}` : ''}</Text>
                  {!!preview.summary && <Text style={s.paperBody}>{preview.summary}</Text>}
                  {[92, 78, 86, 60].map((w, i) => <View key={i} style={[s.paperLine, { width: `${w}%` }]} />)}
                </View>
                {([
                  ['Document number', preview.docNo],
                  ['Added by', preview.source === 'doctor' ? preview.from : 'You'],
                  ['Added', `${preview.addedDate}, ${preview.addedTime}`],
                  ['Category', CATS.find((c) => c.key === preview.cat)?.label],
                ] as [string, string | undefined][]).map(([k, v]) => (
                  <View key={k} style={s.previewRow}><Text style={s.previewKey}>{k}</Text><Text style={s.previewVal}>{v}</Text></View>
                ))}
                <View style={s.previewBtns}>
                  <TouchableOpacity style={s.renameCancelBtn} onPress={() => setPreview(null)}><Text style={s.renameCancelTxt}>Close</Text></TouchableOpacity>
                </View>
              </View>
            </View>
          )}
        </View>
      </Modal>
      <View style={s.inputWrap}>
        {kbOpen && (
          <TouchableOpacity style={s.kbBtn} onPress={Keyboard.dismiss} accessibilityRole="button" accessibilityLabel="Hide keyboard">
            <Icon name="down" size={18} color={accent} />
            <Text style={[s.kbBtnText, { color: accent }]}>Hide keyboard</Text>
          </TouchableOpacity>
        )}
        <Animated.View pointerEvents={menu ? 'auto' : 'none'} style={[s.menu, { opacity: menuOpacity, transform: [{ translateY: menuY }, { scale: menuScale }] }]}>
          <Text style={s.menuNote}>You choose what to share. They only see what you send here.</Text>
          {SHARE_ITEMS.map((it, i) => (
            <TouchableOpacity key={it.key} style={[s.menuRow, i > 0 && s.divider]} onPress={() => openPick(it.key)} accessibilityRole="button">
              <View style={s.shareIcon}><Icon name={it.icon as any} size={18} color={accent} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.shareTitle}>{it.label}</Text>
                <Text style={s.shareSub}>{it.sub}</Text>
              </View>
              <Icon name="forward" size={16} color="#B8AE9E" />
            </TouchableOpacity>
          ))}
        </Animated.View>
        <View style={s.inputBar}>
          {pending.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pendingRow}>
              {pending.map((m) => (
                <View key={m.id} style={s.pendingChip}>
                  {m.kind === 'photo' && m.uri ? (
                    <Image source={{ uri: m.uri }} style={s.pendingThumb} />
                  ) : (
                    <View style={s.pendingIcon}><Icon name={(m.icon || 'record') as any} size={16} color={accent} /></View>
                  )}
                  <View style={{ maxWidth: 130 }}>
                    <Text style={s.pendingTitle} numberOfLines={1}>{m.kind === 'photo' ? 'Photo' : m.body}</Text>
                    <Text style={s.pendingSub} numberOfLines={1}>{m.kind === 'share' ? 'Ready to share' : m.kind === 'photo' ? 'Ready to send' : m.sub}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setPending((x) => x.filter((y) => y.id !== m.id))} style={s.pendingX} accessibilityLabel="Remove">
                    <Icon name="close" size={14} color="#4F5048" />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}
          <View style={s.inputRow}>
            <TextInput style={s.input} value={text} onChangeText={setText} placeholder="Write a message" placeholderTextColor="#8A8B80" multiline onFocus={() => setMenu(false)} />
            <TouchableOpacity style={[s.sendBtn, { backgroundColor: accent }, !text.trim() && pending.length === 0 && { opacity: 0.4 }]} onPress={send} disabled={(!text.trim() && pending.length === 0) || sending} accessibilityLabel="Send">
              <Icon name="forward" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
          <View style={s.toolRow}>
            <TouchableOpacity style={[s.toolBtn, menu && { backgroundColor: accent }]} onPress={() => setMenu((v) => !v)} accessibilityLabel="Share from Bridgette">
              <Animated.View style={{ transform: [{ rotate: rot }] }}><Icon name="add" size={20} color={menu ? '#fff' : accent} /></Animated.View>
            </TouchableOpacity>
            <TouchableOpacity style={s.toolBtn} onPress={pickFile} accessibilityLabel="Attach a file">
              <Icon name="attach" size={19} color={accent} />
            </TouchableOpacity>
            <TouchableOpacity style={s.toolBtn} onPress={pickPhoto} accessibilityLabel="Add a photo">
              <Icon name="photo" size={19} color={accent} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}


const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  block: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#DDD7CB', backgroundColor: '#FFFFFF' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  divider: { borderTopWidth: 1, borderTopColor: '#DDD7CB' },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontFamily: 'DMSans-Bold' },
  topLine: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontSize: 15, fontFamily: 'DMSans-Bold', color: '#383A33' },
  when: { fontSize: 11.5, color: '#4F5048' },
  role: { fontSize: 12, color: '#4F5048', marginTop: 1 },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  preview: { flex: 1, fontSize: 13, color: '#4F5048' },
  previewUnread: { color: '#383A33', fontFamily: 'DMSans-Medium' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  headBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  dotPt: { width: 4, height: 4, borderRadius: 2 },
  dotsMenu: { position: 'absolute', right: 12, top: 112, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#DDD7CB', zIndex: 20, shadowColor: '#2F4A1E', shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8, minWidth: 190, overflow: 'hidden' },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 13 },
  dotsText: { fontSize: 14, fontFamily: 'DMSans-Medium', color: '#383A33' },
  threadHead: { zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#DDD7CB', paddingTop: 60, paddingBottom: 14, paddingHorizontal: 12 },
  backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  threadName: { fontFamily: 'DMSans-Medium', fontSize: 18, color: '#383A33' },
  bubbleWrap: { marginBottom: 12, maxWidth: '82%' },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  senderName: { fontSize: 11.5, color: '#4F5048', marginBottom: 3, marginLeft: 4, fontFamily: 'DMSans-Bold' },
  theirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleTheirs: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDD7CB' },
  bubbleText: { fontSize: 14, color: '#383A33', lineHeight: 20 },
  sample: { fontSize: 11.5, color: '#4F5048', textAlign: 'center', marginTop: 10 },
  kbBtn: { position: 'absolute', right: 12, bottom: '100%', marginBottom: 8, zIndex: 30, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: '#DDD7CB', paddingHorizontal: 12, height: 36, shadowColor: '#2F4A1E', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  kbBtnText: { fontSize: 12.5, fontFamily: 'DMSans-Bold' },
  inputWrap: { position: 'relative' },
  inputBar: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 28, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#DDD7CB', gap: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, maxHeight: 120, backgroundColor: '#F5F2EC', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 14, color: '#383A33' },
  toolBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  menu: { position: 'absolute', left: 12, right: 12, bottom: '100%', marginBottom: 8, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#DDD7CB', overflow: 'hidden', shadowColor: '#2F4A1E', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  menuNote: { fontSize: 12, color: '#4F5048', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  toastWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 150, zIndex: 200 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#2F4A1E', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11 },
  toastText: { color: '#fff', fontSize: 14, fontFamily: 'DMSans-Bold' },
  msgPreview: { backgroundColor: '#F5F2EC', borderRadius: 12, padding: 12, marginBottom: 6 },
  msgPreviewText: { fontSize: 13.5, color: '#4F5048', lineHeight: 19 },
  msgAct: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15, paddingHorizontal: 4 },
  msgActText: { fontSize: 15.5, fontFamily: 'DMSans-Medium', color: '#383A33' },
  fwdRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  sentShare: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#DDD7CB', padding: 10, minWidth: 230, maxWidth: 300 },
  sentHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sentList: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#EEE9DF', gap: 5 },
  sentItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sentDot: { width: 6, height: 6, borderRadius: 3 },
  sentItemText: { flex: 1, fontSize: 13, color: '#383A33' },
  sentMore: { fontSize: 12, color: '#4F5048' },
  sentTap: { fontSize: 12, fontFamily: 'DMSans-Bold', marginTop: 2 },
  shareItemRow: { paddingVertical: 12 },
  sampleNote: { fontSize: 11.5, color: '#4F5048', marginTop: 10 },
  shareCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#DDD7CB', padding: 10, paddingRight: 16 },
  shareIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  shareTitle: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33' },
  notShared: { color: '#4F5048', fontFamily: undefined },
  lastTaken: { fontSize: 12, fontFamily: 'DMSans-Medium', color: '#5C7340', marginTop: 2 },
  shareSub: { fontSize: 12, color: '#4F5048', marginTop: 1 },
  photoMsg: { width: 200, height: 200, borderRadius: 14 },
  pendingRow: { gap: 8, paddingBottom: 2 },
  pendingChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F5F2EC', borderRadius: 14, borderWidth: 1, borderColor: '#DDD7CB', padding: 8, paddingRight: 6 },
  pendingThumb: { width: 36, height: 36, borderRadius: 10 },
  pendingIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  pendingTitle: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#383A33' },
  pendingSub: { fontSize: 11, color: '#4F5048' },
  pendingX: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F5F2EC', borderRadius: 14, paddingHorizontal: 12, height: 42 },
  searchInput: { flex: 1, fontSize: 14, color: '#383A33', paddingVertical: 0 },
  filterBtn: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  filterPanel: { position: 'absolute', top: 48, left: 0, right: 0, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#DDD7CB', padding: 14, zIndex: 30, shadowColor: '#2F4A1E', shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  filterCard: { backgroundColor: '#fff', borderRadius: 20, padding: 18 },
  filterBtns: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  resetPill: { paddingHorizontal: 16, height: 40, borderRadius: 20, backgroundColor: '#EFEBE2', alignItems: 'center', justifyContent: 'center' },
  resetPillText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  doneBtn: { flex: 1, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  doneBtnText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#fff' },
  filterHead: { fontSize: 17, fontFamily: 'DMSans-Medium', color: '#383A33', marginBottom: 8 },
  filterLabel: { fontSize: 11.5, fontFamily: 'DMSans-Bold', color: '#4F5048', marginBottom: 6, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDD7CB' },
  chipText: { fontSize: 12.5, fontFamily: 'DMSans-Medium', color: '#383A33' },
  resetText: { fontSize: 13, fontFamily: 'DMSans-Bold', marginTop: 4 },
  noResults: { fontSize: 13, color: '#4F5048', textAlign: 'center', paddingVertical: 24 },
  previewWrap: { zIndex: 100, elevation: 100, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 20 },
  previewDim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(31,42,23,0.45)' },
  previewCard: { backgroundColor: '#fff', borderRadius: 20, padding: 16 },
  paper: { backgroundColor: '#F5F2EC', borderRadius: 12, borderWidth: 1, borderColor: '#DDD7CB', padding: 16, marginBottom: 10 },
  previewCheck: { position: 'absolute', top: 28, right: 28, zIndex: 5, width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: '#B8AE9E', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  trendBig: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 4 },
  trendNum: { fontSize: 34, fontFamily: 'DMSans-Medium', color: '#383A33' },
  trendUnit: { fontSize: 14, color: '#4F5048' },
  chartBox: { backgroundColor: '#F5F2EC', borderRadius: 12, paddingVertical: 8, alignItems: 'center', marginBottom: 6 },
  paperTitle: { paddingRight: 40, fontSize: 16, fontFamily: 'DMSans-Bold', color: '#383A33' },
  paperMeta: { fontSize: 12, color: '#4F5048', marginTop: 3, marginBottom: 10 },
  paperBody: { fontSize: 13, color: '#383A33', lineHeight: 19, marginBottom: 10 },
  paperLine: { height: 7, borderRadius: 4, backgroundColor: '#DDD7CB', marginTop: 8 },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#EEE9DF' },
  previewKey: { fontSize: 12.5, color: '#4F5048' },
  previewVal: { fontSize: 13, fontFamily: 'DMSans-Medium', color: '#383A33', flexShrink: 1, textAlign: 'right' },
  previewBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  renameCancelBtn: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12, backgroundColor: '#EFEBE2' },
  renameCancelTxt: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  previewSelect: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(31,42,23,0.35)', justifyContent: 'center', paddingHorizontal: 20 },
  sheet: { zIndex: 1, backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 18 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD7CB', marginBottom: 14 },
  sheetX: { position: 'absolute', top: 12, right: 12, zIndex: 5, width: 34, height: 34, borderRadius: 17, backgroundColor: '#F5F2EC', alignItems: 'center', justifyContent: 'center' },
  selectAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  selectedCount: { fontSize: 12.5, color: '#4F5048' },
  selectAllText: { fontSize: 13.5, fontFamily: 'DMSans-Bold' },
  sheetTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: '#383A33' },
  sheetSub: { fontSize: 12.5, color: '#4F5048', marginTop: 4, marginBottom: 10 },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  eyeBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#B8AE9E', alignItems: 'center', justifyContent: 'center' },
  addBtn: { marginTop: 14, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  addBtnText: { color: '#fff', fontSize: 15, fontFamily: 'DMSans-Bold' },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
