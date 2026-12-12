import { useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  Share,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import ScribeHubScreen from './scribehub'
import PatientRecord from './patientrecord'
import ScreenBackground from '../../components/ScreenBackground'

const T = '#C4611A'
const TD = '#9A4710'
const TT = '#FBEEE3'
const G = '#5C7340'
const GT = '#E9F0DE'
const INK = '#383A33'
const MU = '#7A7B74'
const BG = '#F4EFE6'
const LN = '#ECE6DA'
const AVATARS = ['#4F8A7B', '#C4611A', '#5C7340', '#6B7FA3', '#8A6A4A']

export type ShellPatient = {
  id: string
  full_name: string
  date_of_birth: string | null
  city: string | null
  flagged_count: number
  last_record_date: string | null
}

type Nav = 'dashboard' | 'patients' | 'messages' | 'between' | 'triggers' | 'scribe' | 'practice' | 'settings'
type Period = 'today' | 'week' | 'month'

type Flag = { id: string; patient_id: string; test_name: string; value: number; unit: string | null; reference_low: number | null; reference_high: number | null; record_date: string }
type Note = { id: string; patient_id: string; chief_complaint: string | null; diagnosis: string | null; visit_date: string | null }

const NAV_GROUPS: { label: string; items: { key: Nav; label: string; icon: any; tag?: string }[] }[] = [
  { label: 'General', items: [
    { key: 'dashboard', label: 'Dashboard', icon: 'home' },
    { key: 'patients', label: 'Patients', icon: 'careteam' },
    { key: 'messages', label: 'Messages', icon: 'message' },
  ] },
  { label: 'Care tools', items: [
    { key: 'between', label: 'Care Between Visits', icon: 'refresh', tag: 'Soon' },
    { key: 'triggers', label: 'Care Triggers', icon: 'insight', tag: 'Soon' },
    { key: 'scribe', label: 'Scribe Hub', icon: 'record', tag: 'Add-on' },
  ] },
  { label: 'Other', items: [
    { key: 'practice', label: 'Practice panel', icon: 'vault', tag: 'Soon' },
    { key: 'settings', label: 'Settings', icon: 'settings' },
  ] },
]

const SOON: Record<string, { title: string; body: string; points: string[] }> = {
  between: {
    title: 'Care Between Visits',
    body: 'Turn your visit guidance into gentle reminders your patients see until the next appointment.',
    points: ['You write the plan once in your visit note', 'Patients get reminders in their Bridgette app', 'You see whether they followed it, with their consent'],
  },
  triggers: {
    title: 'Care Triggers',
    body: 'Choose the lab values or logs you want to be told about. Patients approve each trigger, and can turn it off anytime.',
    points: ['Matches against ranges you set, no AI judgments', 'Patient consent for every single trigger', 'Revocable by the patient at any time'],
  },
  practice: {
    title: 'Practice panel',
    body: 'For clinics with more than one doctor. Share a panel so a patient can be picked up by a colleague without losing their health story.',
    points: ['Consent-based continuity inside your practice', 'One invoice for the whole practice', 'Admins manage seats and billing, never patient health data'],
  },
}

function initialsOf(name: string) {
  return name.replace(/^(dr\.?)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'DR'
}
function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Magandang umaga' : h < 18 ? 'Magandang hapon' : 'Magandang gabi'
}
function fmt(d: string | null) {
  if (!d) return ''
  const x = new Date(d.length <= 10 ? d + 'T00:00:00' : d)
  return x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
function withinPeriod(d: string | null, period: Period) {
  if (!d) return false
  const x = new Date(d.length <= 10 ? d + 'T00:00:00' : d).getTime()
  const now = Date.now()
  const days = period === 'today' ? 1 : period === 'week' ? 7 : 30
  if (period === 'today') return new Date(x).toDateString() === new Date().toDateString()
  return now - x <= days * 86400000 && x <= now + 86400000
}
function flagText(f: Flag) {
  const v = `${f.test_name} ${f.value}${f.unit ? ' ' + f.unit : ''}`
  if (f.reference_high != null && f.value > f.reference_high) return `${v}, above the reference range (${f.reference_high})`
  if (f.reference_low != null && f.value < f.reference_low) return `${v}, below the reference range (${f.reference_low})`
  return `${v}, outside the reference range`
}

export default function ProviderShell({
  patients,
  loading,
  unreadCount,
  onOpenPatient,
  onOpenNotifications,
  onOpenMessages,
  onSignOut,
  selected,
  onClose,
  onOpenCareTeam,
  onOpenLifestyle,
}: {
  patients: ShellPatient[]
  loading: boolean
  unreadCount: number
  onOpenPatient: (p: ShellPatient) => void
  onOpenNotifications: () => void
  onOpenMessages: (p: ShellPatient) => void
  onSignOut: () => void
  selected: ShellPatient | null
  onClose: () => void
  onOpenCareTeam: (p: ShellPatient) => void
  onOpenLifestyle: (p: ShellPatient) => void
}) {
  const { width } = useWindowDimensions()
  const wide = width >= 900
  const profile = useAuthStore((s) => s.profile)
  const session = useAuthStore((s) => s.session)
  const uid = session?.user.id

  const [nav, setNav] = useState<Nav>('dashboard')
  const [period, setPeriod] = useState<Period>('week')
  const [query, setQuery] = useState('')
  const [flags, setFlags] = useState<Flag[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [scribeFor, setScribeFor] = useState<ShellPatient | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  function go(k: Nav) {
    setMenuOpen(false)
    setScribeFor(null)
    if (selected) onClose()
    setNav(k)
  }

  const idsKey = patients.map((p) => p.id).join(',')
  useEffect(() => {
    let alive = true
    async function load() {
      setDataLoading(true)
      const ids = patients.map((p) => p.id)
      if (ids.length) {
        const { data } = await supabase
          .from('lab_values')
          .select('id, patient_id, test_name, value, unit, reference_low, reference_high, record_date')
          .in('patient_id', ids)
          .eq('is_flagged', true)
          .order('record_date', { ascending: false })
          .limit(60)
        if (alive && data) setFlags(data as any)
      }
      if (uid) {
        const { data } = await supabase
          .from('consultation_notes')
          .select('id, patient_id, chief_complaint, diagnosis, visit_date')
          .eq('doctor_id', uid)
          .order('visit_date', { ascending: false })
          .limit(60)
        if (alive && data) setNotes(data as any)
      }
      if (alive) setDataLoading(false)
    }
    load()
    return () => { alive = false }
  }, [idsKey, uid])

  const byId = useMemo(() => {
    const m: Record<string, { p: ShellPatient; i: number }> = {}
    patients.forEach((p, i) => { m[p.id] = { p, i } })
    return m
  }, [patients])

  const q = query.trim().toLowerCase()
  const matches = (pid: string) => !q || (byId[pid]?.p.full_name || '').toLowerCase().includes(q)

  // One row per patient and test, most recent first.
  const attention = useMemo(() => {
    const seen = new Set<string>()
    const out: Flag[] = []
    for (const f of flags) {
      const k = f.patient_id + '|' + f.test_name
      if (seen.has(k) || !byId[f.patient_id] || !matches(f.patient_id)) continue
      seen.add(k)
      out.push(f)
    }
    return out
  }, [flags, byId, q])
  const needLook = new Set(flags.filter((f) => byId[f.patient_id]).map((f) => f.patient_id)).size
  const periodNotes = notes.filter((n) => withinPeriod(n.visit_date, period) && byId[n.patient_id] && matches(n.patient_id))
  const filteredPatients = patients.filter((p) => !q || p.full_name.toLowerCase().includes(q))
  const lastName = (profile?.full_name || '').split(' ').slice(-2).join(' ')

  function invite() {
    Share.share({ message: 'I use Bridgette to keep your health story in one place so we can follow your care together. Join here: https://bridgette.com.ph' })
  }
  function openScribe() { setScribeFor(null); setNav('scribe') }
  function confirmSignOut() {
    Alert.alert('Sign out?', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: onSignOut },
    ])
  }

  /* ---------- pieces ---------- */

  const TopBar = (
    <View style={[s.topBar, !wide && s.topBarNarrow]}>
      {!wide && (
        <TouchableOpacity style={s.menuBtn} onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="Open menu">
          <View style={s.menuLine} /><View style={s.menuLine} /><View style={[s.menuLine, { marginBottom: 0 }]} />
        </TouchableOpacity>
      )}
      {!wide && <Image source={require('../../assets/bridgette-logo.png')} style={s.logoSmall} resizeMode="contain" />}
      {wide && (
        <View style={s.search}>
          <Icon name="eye" size={16} color={MU} />
          <TextInput style={s.searchInput} placeholder="Search patients by name" placeholderTextColor="#9A9B93" value={query} onChangeText={setQuery} />
        </View>
      )}
      {wide && (
        <View style={s.segment}>
          {(['today', 'week', 'month'] as Period[]).map((p) => (
            <TouchableOpacity key={p} style={[s.segBtn, period === p && s.segOn]} onPress={() => setPeriod(p)}>
              <Text style={[s.segText, period === p && s.segTextOn]}>{p === 'today' ? 'Today' : p === 'week' ? 'Week' : 'Month'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <View style={{ flex: 1 }} />
      <TouchableOpacity style={s.bell} onPress={onOpenNotifications} accessibilityRole="button" accessibilityLabel="Notifications">
        <Icon name="bell" size={18} color={TD} />
        {unreadCount > 0 && <View style={s.badge}><Text style={s.badgeText}>{unreadCount}</Text></View>}
      </TouchableOpacity>
      <TouchableOpacity style={s.user} onPress={confirmSignOut} accessibilityRole="button" accessibilityLabel="Account">
        <View style={s.userAvatar}><Text style={s.userAvatarText}>{initialsOf(profile?.full_name || '')}</Text></View>
        {wide && (
          <View>
            <Text style={s.userName} numberOfLines={1}>Dr. {(profile?.full_name || '').split(' ').slice(-1)[0]}</Text>
            <Text style={s.userRole} numberOfLines={1}>{profile?.specialty || 'Physician'}</Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  )

  const renderSidebar = (inDrawer: boolean) => (
    <View style={[s.sidebar, inDrawer && s.sidebarDrawer]}>
      <Image source={require('../../assets/bridgette-logo.png')} style={s.logoSide} resizeMode="contain" />
      <ScrollView showsVerticalScrollIndicator={false}>
        {NAV_GROUPS.map((g) => (
          <View key={g.label} style={{ marginTop: 14 }}>
            <Text style={s.navGroup}>{g.label}</Text>
            {g.items.map((it) => {
              const on = nav === it.key
              return (
                <TouchableOpacity key={it.key} style={[s.navItem, on && s.navItemOn]} activeOpacity={0.7} onPress={() => go(it.key)}>
                  {on && <View style={s.navBar} />}
                  <Icon name={it.icon} size={17} color={on ? TD : '#55564F'} />
                  <Text style={[s.navText, on && s.navTextOn]} numberOfLines={1}>{it.label}</Text>
                  {it.key === 'messages' && unreadCount > 0 && <View style={s.navBadge}><Text style={s.navBadgeText}>{unreadCount}</Text></View>}
                  {!!it.tag && <View style={s.navTag}><Text style={s.navTagText}>{it.tag}</Text></View>}
                </TouchableOpacity>
              )
            })}
          </View>
        ))}
      </ScrollView>
      {inDrawer && (
        <TouchableOpacity style={s.drawerSignOut} onPress={() => { setMenuOpen(false); confirmSignOut() }}>
          <Text style={s.drawerSignOutText}>Sign out</Text>
        </TouchableOpacity>
      )}
    </View>
  )

  const BottomNav = (
    <View style={s.bottomNav}>
      {([
        ['dashboard', 'Dashboard', 'home'],
        ['patients', 'Patients', 'careteam'],
        ['messages', 'Messages', 'message'],
        ['scribe', 'Scribe Hub', 'record'],
        ['settings', 'Settings', 'settings'],
      ] as [Nav, string, any][]).map(([k, label, icon]) => {
        const on = nav === k
        return (
          <TouchableOpacity key={k} style={[s.bnItem, on && s.bnItemOn]} onPress={() => go(k)}>
            <Icon name={icon} size={20} color={on ? TD : MU} />
            <Text style={[s.bnText, on && { color: TD, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
          </TouchableOpacity>
        )
      })}
    </View>
  )

  const Drawer = !wide && menuOpen && (
    <View style={s.drawerWrap}>
      <TouchableOpacity style={s.drawerBackdrop} activeOpacity={1} onPress={() => setMenuOpen(false)} />
      <View style={s.drawerPanel}>{renderSidebar(true)}</View>
    </View>
  )

  function Avatar({ pid, size = 38 }: { pid: string; size?: number }) {
    const e = byId[pid]
    const name = e?.p.full_name || ''
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: AVATARS[(e?.i || 0) % AVATARS.length], alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{initialsOf(name)}</Text>
      </View>
    )
  }

  const AttentionCard = (
    <View style={s.card}>
      <Text style={s.cardTitle}>Needs your attention</Text>
      <Text style={s.cardSub}>Lab values outside their reference range. Bridgette does not interpret them.</Text>
      {dataLoading ? <ActivityIndicator color={T} style={{ marginVertical: 20 }} /> : attention.length === 0 ? (
        <Text style={s.empty}>Nothing outside a reference range right now.</Text>
      ) : attention.slice(0, 6).map((f, i) => (
        <View key={f.id} style={[s.row, i > 0 && s.rowLine]}>
          <Avatar pid={f.patient_id} />
          <View style={{ flex: 1 }}>
            <Text style={s.rowName}>{byId[f.patient_id].p.full_name}</Text>
            <Text style={s.rowSub} numberOfLines={2}>{flagText(f)}</Text>
          </View>
          <TouchableOpacity style={s.ghostBtn} onPress={() => onOpenPatient(byId[f.patient_id].p)}>
            <Text style={s.ghostBtnText}>Open record</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  )

  const NotesCard = (
    <View style={s.card}>
      <Text style={s.cardTitle}>Visit notes</Text>
      <Text style={s.cardSub}>Notes you wrote {period === 'today' ? 'today' : period === 'week' ? 'in the last 7 days' : 'in the last 30 days'}.</Text>
      {dataLoading ? <ActivityIndicator color={T} style={{ marginVertical: 20 }} /> : periodNotes.length === 0 ? (
        <Text style={s.empty}>No visit notes in this period. Notes from Scribe Hub show up here.</Text>
      ) : periodNotes.slice(0, 6).map((n, i) => (
        <TouchableOpacity key={n.id} style={[s.row, i > 0 && s.rowLine]} activeOpacity={0.7} onPress={() => onOpenPatient(byId[n.patient_id].p)}>
          <Avatar pid={n.patient_id} />
          <View style={{ flex: 1 }}>
            <Text style={s.rowName}>{byId[n.patient_id].p.full_name}</Text>
            <Text style={s.rowSub} numberOfLines={1}>{n.chief_complaint || n.diagnosis || 'Visit note'}</Text>
          </View>
          <View style={s.pill}><Text style={s.pillText}>{fmt(n.visit_date)}</Text></View>
        </TouchableOpacity>
      ))}
    </View>
  )

  const PatientsCard = (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>Patients list</Text>
        <Text style={s.cardMeta}>{filteredPatients.length} on your panel</Text>
      </View>
      {!wide && (
        <View style={[s.search, { marginTop: 10, marginBottom: 4 }]}>
          <Icon name="eye" size={16} color={MU} />
          <TextInput style={s.searchInput} placeholder="Search patients by name" placeholderTextColor="#9A9B93" value={query} onChangeText={setQuery} />
        </View>
      )}
      {loading ? <ActivityIndicator color={T} style={{ marginVertical: 24 }} /> : filteredPatients.length === 0 ? (
        <Text style={s.empty}>{patients.length === 0 ? 'No patients yet. They show up here when they share their record with you.' : 'No patient matches that name.'}</Text>
      ) : filteredPatients.map((p, i) => (
        <TouchableOpacity key={p.id} style={[s.row, i > 0 && s.rowLine]} activeOpacity={0.7} onPress={() => onOpenPatient(p)}>
          <Avatar pid={p.id} />
          <View style={{ flex: 1 }}>
            <Text style={s.rowName}>{p.full_name}</Text>
            <Text style={s.rowSub}>Last record {p.last_record_date ? fmt(p.last_record_date) : 'not shared yet'}</Text>
          </View>
          {p.flagged_count > 0 && <View style={s.flagPill}><Text style={s.flagPillText}>{p.flagged_count} flagged</Text></View>}
          <Icon name="forward" size={16} color={MU} />
        </TouchableOpacity>
      ))}
    </View>
  )

  const Tiles = (
    <View style={s.tiles}>
      <View style={[s.tile, s.tileG]}><Text style={s.tileNum}>{patients.length}</Text><Text style={s.tileLabel}>Patients on panel</Text></View>
      <View style={[s.tile, s.tileG]}><Text style={s.tileNum}>{needLook}</Text><Text style={s.tileLabel}>Need a look</Text></View>
      <View style={[s.tile, s.tileG]}><Text style={s.tileNum}>{periodNotes.length}</Text><Text style={s.tileLabel}>Visit notes</Text></View>
      <View style={[s.tile, s.tileW]}><Text style={[s.tileNum, { color: INK }]}>{unreadCount}</Text><Text style={[s.tileLabel, { color: MU }]}>Unread</Text></View>
    </View>
  )

  const Dashboard = (
    <>
      <View style={s.greetRow}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={s.greet}>{greeting()}, Dr. {lastName}</Text>
          <Text style={s.greetSub}>
            {needLook > 0 ? `${needLook} patient${needLook > 1 ? 's' : ''} ${needLook > 1 ? 'have' : 'has'} a value outside the reference range.` : 'No values outside a reference range right now.'}
          </Text>
        </View>
        <View style={s.actions}>
          <TouchableOpacity style={s.btnG} onPress={openScribe}><Icon name="add" size={14} color="#fff" /><Text style={s.btnGText}>Note</Text></TouchableOpacity>
          <TouchableOpacity style={s.btnG} onPress={invite}><Icon name="careteam" size={14} color="#fff" /><Text style={s.btnGText}>Invite a patient</Text></TouchableOpacity>
        </View>
      </View>
      {!wide && (
        <View style={[s.segment, { alignSelf: 'flex-start', marginBottom: 12 }]}>
          {(['today', 'week', 'month'] as Period[]).map((p) => (
            <TouchableOpacity key={p} style={[s.segBtn, period === p && s.segOn]} onPress={() => setPeriod(p)}>
              <Text style={[s.segText, period === p && s.segTextOn]}>{p === 'today' ? 'Today' : p === 'week' ? 'Week' : 'Month'}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {Tiles}
      {wide ? (
        <View style={s.cols}>
          <View style={s.col}>{AttentionCard}{NotesCard}</View>
          <View style={s.col}>{PatientsCard}</View>
        </View>
      ) : (
        <>
          {AttentionCard}
          {PatientsCard}
          {NotesCard}
          <View style={s.card}>
            <Text style={s.cardTitle}>Care tools</Text>
            {([['between', 'Care Between Visits', 'refresh', 'Soon'], ['triggers', 'Care Triggers', 'insight', 'Soon'], ['scribe', 'Scribe Hub', 'record', 'Add-on']] as [Nav, string, any, string][]).map(([k, label, icon, tag], i) => (
              <TouchableOpacity key={k} style={[s.row, i >= 0 && s.rowLine]} onPress={() => go(k)}>
                <View style={s.toolTile}><Icon name={icon} size={17} color={TD} /></View>
                <Text style={[s.rowName, { flex: 1 }]}>{label}</Text>
                <View style={s.navTag}><Text style={s.navTagText}>{tag}</Text></View>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}
    </>
  )

  const Page = (title: string, sub: string, body: React.ReactNode) => (
    <>
      <Text style={s.greet}>{title}</Text>
      <Text style={[s.greetSub, { marginBottom: 14 }]}>{sub}</Text>
      {body}
    </>
  )

  let content: React.ReactNode = null
  if (nav === 'dashboard') content = Dashboard
  else if (nav === 'patients') content = Page('Patients', 'Everyone who shared their record with you.', PatientsCard)
  else if (nav === 'messages') {
    content = Page('Messages', 'Pick a patient to open your conversation.', (
      <View style={s.card}>
        {patients.length === 0 ? <Text style={s.empty}>No patients to message yet.</Text> : patients.map((p, i) => (
          <TouchableOpacity key={p.id} style={[s.row, i > 0 && s.rowLine]} onPress={() => onOpenMessages(p)}>
            <Avatar pid={p.id} />
            <Text style={[s.rowName, { flex: 1 }]}>{p.full_name}</Text>
            <Icon name="message" size={17} color={TD} />
          </TouchableOpacity>
        ))}
      </View>
    ))
  } else if (nav === 'settings') {
    content = Page('Settings', 'Your account details.', (
      <View style={s.card}>
        {[['Name', profile?.full_name || ''], ['Email', session?.user.email || ''], ['Specialty', profile?.specialty || ''], ['Clinic', profile?.clinic || ''], ['PRC number', profile?.prc_number || '']].map(([k, v], i) => (
          <View key={k} style={[s.infoRow, i > 0 && s.rowLine]}>
            <Text style={s.rowName}>{k}</Text>
            <Text style={s.infoVal} numberOfLines={1}>{v || 'Not set'}</Text>
          </View>
        ))}
        <TouchableOpacity style={[s.btnT, { marginTop: 16 }]} onPress={confirmSignOut}><Text style={s.btnGText}>Sign out</Text></TouchableOpacity>
      </View>
    ))
  } else if (SOON[nav]) {
    const c = SOON[nav]
    content = Page(c.title, 'Coming soon to Bridgette.', (
      <View style={s.card}>
        <View style={s.soonBadge}><Text style={s.soonBadgeText}>Coming soon</Text></View>
        <Text style={[s.rowSub, { fontSize: 14, lineHeight: 21, marginBottom: 12 }]}>{c.body}</Text>
        {c.points.map((pt) => (
          <View key={pt} style={s.point}><View style={s.dot} /><Text style={s.pointText}>{pt}</Text></View>
        ))}
      </View>
    ))
  }

  if (selected && (nav === 'dashboard' || nav === 'patients')) {
    content = (
      <>
        <View style={s.tabsRow}>
          <TouchableOpacity style={s.tabAll} onPress={onClose}><Text style={s.tabAllText}>All patients</Text></TouchableOpacity>
          <View style={s.tabCur}>
            <View style={s.tabCurAv}><Text style={s.tabCurAvText}>{initialsOf(selected.full_name)}</Text></View>
            <Text style={s.tabCurText} numberOfLines={1}>{selected.full_name}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}><Text style={s.tabCurX}>x</Text></TouchableOpacity>
          </View>
        </View>
        <PatientRecord
          key={selected.id}
          patient={selected}
          onMessage={() => onOpenMessages(selected)}
          onOpenCareTeam={() => onOpenCareTeam(selected)}
          onOpenLifestyle={() => onOpenLifestyle(selected)}
          onOpenScribe={() => { setScribeFor(selected); setNav('scribe') }}
        />
      </>
    )
  }

  if (nav === 'scribe') {
    return (
      <View style={[s.root, wide && { flexDirection: 'row' }]}>
      <ScreenBackground />
        {wide && renderSidebar(false)}
        <View style={{ flex: 1 }}>
          <ScribeHubScreen
            patients={(scribeFor ? [scribeFor] : patients).map((p) => ({ id: p.id, full_name: p.full_name, isBridgette: true }))}
            onBack={() => { setScribeFor(null); setNav('dashboard') }}
          />
        </View>
        {!wide && BottomNav}
        {Drawer}
      </View>
    )
  }

  return (
    <View style={[s.root, wide && { flexDirection: 'row' }]}>
      <ScreenBackground />
      {wide && renderSidebar(false)}
      <View style={{ flex: 1 }}>
        {TopBar}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wide ? 20 : 16, paddingBottom: wide ? 40 : 110 }} showsVerticalScrollIndicator={false}>
          {content}
        </ScrollView>
      </View>
      {!wide && BottomNav}
      {Drawer}
    </View>
  )
}

const shadow = { shadowColor: '#503214', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 } as const

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, overflow: 'hidden' },
  sidebar: { width: 236, backgroundColor: '#FFFFFF', margin: 12, marginRight: 0, borderRadius: 22, padding: 16, ...shadow },
  logoSide: { width: 130, height: 29, marginTop: 6 },
  logoSmall: { width: 120, height: 26 },
  navGroup: { fontSize: 11, fontWeight: '700', color: '#9A9B93', marginBottom: 6, marginLeft: 8 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, marginBottom: 2, position: 'relative' },
  navItemOn: { backgroundColor: TT },
  navBar: { position: 'absolute', left: -16, top: 8, bottom: 8, width: 3, borderRadius: 2, backgroundColor: T },
  navText: { flex: 1, fontSize: 14, color: '#3E3F3A', fontFamily: 'DMSans-Medium' },
  navTextOn: { color: TD },
  navBadge: { backgroundColor: T, borderRadius: 9, minWidth: 18, height: 18, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  navBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  navTag: { borderWidth: 1, borderColor: '#E2C9A5', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: '#FFF8EC' },
  navTagText: { fontSize: 10, fontWeight: '700', color: '#9A6A18' },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', marginTop: 12, marginHorizontal: 12, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, ...shadow },
  topBarNarrow: { marginTop: 50, marginHorizontal: 16, paddingVertical: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: BG, borderRadius: 14, paddingHorizontal: 12, height: 40, minWidth: 220, flexShrink: 1 },
  searchInput: { flex: 1, fontSize: 14, color: INK, fontFamily: 'DMSans-Regular' },
  segment: { flexDirection: 'row', backgroundColor: BG, borderRadius: 14, padding: 3 },
  segBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 11 },
  segOn: { backgroundColor: INK },
  segText: { fontSize: 13, color: MU, fontFamily: 'DMSans-Medium' },
  segTextOn: { color: '#fff' },
  bell: { width: 40, height: 40, borderRadius: 20, backgroundColor: TT, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: T, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },
  badgeText: { fontSize: 9, fontWeight: '700', color: '#fff' },
  user: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  userAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: G, alignItems: 'center', justifyContent: 'center' },
  userAvatarText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  userName: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium', maxWidth: 140 },
  userRole: { fontSize: 11, color: MU, maxWidth: 140 },

  greetRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  greet: { fontSize: 24, color: INK, fontFamily: 'DMSans-Medium' },
  greetSub: { fontSize: 13, color: MU, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  btnG: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: G, borderRadius: 10, paddingHorizontal: 14, height: 36 },
  btnT: { backgroundColor: T, borderRadius: 12, height: 44, alignItems: 'center', justifyContent: 'center' },
  btnGText: { color: '#fff', fontSize: 13, fontFamily: 'DMSans-Medium' },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 14 },
  tile: { width: '48.5%', minHeight: 84, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 14 },
  tileG: { backgroundColor: G },
  tileW: { backgroundColor: '#FFFFFF', ...shadow },
  tileNum: { fontSize: 30, color: '#fff', fontFamily: 'DMSans-Medium' },
  tileLabel: { fontSize: 12, color: 'rgba(255,255,255,0.88)', marginTop: 2 },

  cols: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  col: { flex: 1, gap: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, marginBottom: 14, ...shadow },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 17, color: INK, fontFamily: 'DMSans-Medium' },
  cardSub: { fontSize: 12, color: MU, marginTop: 2, marginBottom: 6, lineHeight: 17 },
  cardMeta: { fontSize: 12, color: MU },
  empty: { fontSize: 13, color: MU, lineHeight: 19, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: LN },
  rowName: { fontSize: 14, color: INK, fontFamily: 'DMSans-Medium' },
  rowSub: { fontSize: 12, color: MU, marginTop: 1, lineHeight: 17 },
  ghostBtn: { borderWidth: 1, borderColor: '#E3DDCF', backgroundColor: '#FAF8F3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  ghostBtnText: { fontSize: 12, color: INK, fontFamily: 'DMSans-Medium' },
  pill: { backgroundColor: TT, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 11, color: TD, fontWeight: '700' },
  flagPill: { backgroundColor: TT, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  flagPillText: { fontSize: 11, fontWeight: '700', color: TD },
  toolTile: { width: 34, height: 34, borderRadius: 11, backgroundColor: TT, alignItems: 'center', justifyContent: 'center' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 13, gap: 12 },
  infoVal: { fontSize: 13, color: MU, flexShrink: 1 },
  soonBadge: { alignSelf: 'flex-start', backgroundColor: TT, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 12 },
  soonBadgeText: { fontSize: 12, fontWeight: '700', color: TD },
  point: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 5 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: G, marginTop: 7 },
  pointText: { flex: 1, fontSize: 13, color: '#3E3F3A', lineHeight: 20 },

  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  tabAll: { backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  tabAllText: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium' },
  tabCur: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 2, borderColor: G, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6, maxWidth: 240 },
  tabCurAv: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#4F8A7B', alignItems: 'center', justifyContent: 'center' },
  tabCurAvText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  tabCurText: { fontSize: 13, color: INK, fontFamily: 'DMSans-Medium', flexShrink: 1 },
  tabCurX: { fontSize: 14, color: MU },
  menuBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  menuLine: { width: 18, height: 2, backgroundColor: TD, borderRadius: 1, marginBottom: 4 },
  drawerWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, flexDirection: 'row' },
  drawerBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' },
  drawerPanel: { width: 290, height: '100%' },
  sidebarDrawer: { flex: 1, margin: 0, width: '100%', borderRadius: 0, borderTopRightRadius: 26, borderBottomRightRadius: 26, paddingTop: 64, paddingBottom: 34, paddingHorizontal: 18 },
  drawerSignOut: { height: 46, borderRadius: 14, borderWidth: 1.5, borderColor: T, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  drawerSignOutText: { fontSize: 14, color: TD, fontFamily: 'DMSans-Medium' },
  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: '#FFFFFF', paddingTop: 8, paddingBottom: 26, paddingHorizontal: 6, borderTopWidth: 1, borderTopColor: LN },
  bnItem: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6, borderRadius: 14 },
  bnItemOn: { backgroundColor: TT },
  bnText: { fontSize: 10, color: MU },
})
