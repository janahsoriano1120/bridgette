import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Image, TextInput } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../store/authStore'
import { subBack } from '../lib/embedded'
import Icon from './Icon'

const C = {
  ink: '#383A33',
  muted: '#4F5048',
  line: '#DDD7CB',
  green: '#5C7340',
  greenTint: '#EEF3E6',
  greenDeep: '#2F4A1E',
  red: '#B5451B',
  cream: '#FAF8F4',
}

type Rec = {
  id: string
  title?: string | null
  lab_facility: string
  record_date: string
  page_urls?: string[] | null
  photo_url?: string | null
  details?: any
}

type SortKey = 'newest' | 'oldest' | 'name'
type TypeFilter = 'all' | 'pdf' | 'photo'

const pagesOf = (r: Rec): string[] =>
  ((r.page_urls && r.page_urls.length > 0 ? r.page_urls : r.photo_url ? [r.photo_url] : []) as string[])

const isPdfPath = (p: string) => p.toLowerCase().endsWith('.pdf')
const isPdfRec = (r: Rec) => { const p = pagesOf(r); return p.length > 0 && p.every(isPdfPath) }

function prettyDate(d: string) {
  const dt = new Date(d + 'T00:00:00')
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// One page of the real photo, shown at its true shape
function PageImage({ uri }: { uri: string }) {
  const [ratio, setRatio] = useState(0.75)
  useEffect(() => {
    Image.getSize(uri, (w, h) => { if (w > 0 && h > 0) setRatio(w / h) }, () => {})
  }, [uri])
  return <Image source={{ uri }} style={{ width: '100%', aspectRatio: ratio, backgroundColor: '#FFFFFF', marginBottom: 12, borderRadius: 8 }} resizeMode="contain" />
}

function FunnelIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 4h18l-7 8.5V19l-4 2v-8.5z" />
    </Svg>
  )
}

// Every lab file the patient uploaded, with the actual file one tap away
export default function LabFiles({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const session = useAuthStore((state) => state.session)
  const [recs, setRecs] = useState<Rec[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [flagged, setFlagged] = useState<Record<string, number>>({})
  const [markerText, setMarkerText] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [viewing, setViewing] = useState<Rec | null>(null)
  const [items, setItems] = useState<{ uri: string; pdf: boolean }[]>([])
  const [opening, setOpening] = useState<string | null>(null)

  const [panel, setPanel] = useState<null | 'search' | 'filter' | 'settings'>(null)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [flaggedOnly, setFlaggedOnly] = useState(false)
  const [year, setYear] = useState('all')
  const [sortBy, setSortBy] = useState<SortKey>('newest')

  useEffect(() => { load() }, [])

  // The phone's top-bar back arrow closes the viewer first, then this page
  const viewingRef = useRef<Rec | null>(null)
  viewingRef.current = viewing
  useEffect(() => {
    subBack.current = () => {
      if (viewingRef.current) { setViewing(null); return true }
      onClose()
      return true
    }
    return () => { subBack.current = null }
  }, [])

  async function load() {
    const uid = session?.user.id
    if (!uid) return
    const [r, v] = await Promise.all([
      supabase.from('medical_records').select('id, title, lab_facility, record_date, page_urls, photo_url, details').eq('patient_id', uid).eq('record_type', 'lab').order('record_date', { ascending: false }),
      supabase.from('lab_values').select('record_id, test_name, value, unit, is_flagged').eq('patient_id', uid),
    ])
    setRecs((r.data as Rec[]) ?? [])
    const c: Record<string, number> = {}
    const f: Record<string, number> = {}
    const t: Record<string, string> = {}
    ;(v.data ?? []).forEach((x: any) => {
      if (!x.record_id) return
      c[x.record_id] = (c[x.record_id] || 0) + 1
      if (x.is_flagged) f[x.record_id] = (f[x.record_id] || 0) + 1
      t[x.record_id] = `${t[x.record_id] || ''} ${x.test_name} ${x.value} ${x.unit || ''}`
    })
    setCounts(c)
    setFlagged(f)
    setMarkerText(t)
    setLoading(false)
  }

  async function signed(path: string): Promise<string | null> {
    const { data, error } = await supabase.storage.from('medical-records').createSignedUrl(path, 3600)
    return error || !data?.signedUrl ? null : data.signedUrl
  }

  // Open the actual file inside the app: photos as images, PDFs in the in-app viewer
  async function view(rec: Rec) {
    const pages = pagesOf(rec)
    if (pages.length === 0) return Alert.alert('No file', 'There is no file saved for this lab.')
    setOpening(rec.id)
    try {
      const out: { uri: string; pdf: boolean }[] = []
      for (let i = 0; i < pages.length; i++) {
        const url = await signed(pages[i])
        if (!url) return Alert.alert('Could not open the file', 'Please try again.')
        if (isPdfPath(pages[i])) {
          // Save a private copy on the phone so it can be shown in the app
          const local = `${FileSystem.cacheDirectory}lab_${rec.id}_${i}.pdf`
          const res = await FileSystem.downloadAsync(url, local)
          if (res.status !== 200) return Alert.alert('Could not open the file', 'Please try again.')
          out.push({ uri: res.uri, pdf: true })
        } else {
          out.push({ uri: url, pdf: false })
        }
      }
      setItems(out)
      setViewing(rec)
    } catch (e) {
      console.log('View failed:', e)
      Alert.alert('Could not open the file', 'Please try again.')
    } finally {
      setOpening(null)
    }
  }

  function remove(rec: Rec) {
    const n = counts[rec.id] || 0
    Alert.alert(
      'Delete this lab?',
      `${rec.title || rec.lab_facility}, ${prettyDate(rec.record_date)}. This removes the file and ${n > 0 ? `all ${n} of its markers` : 'its markers'} from your trends. It cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('lab_values').delete().eq('record_id', rec.id)
            await supabase.from('medical_records').delete().eq('id', rec.id)
            const paths = pagesOf(rec)
            if (paths.length) await supabase.storage.from('medical-records').remove(paths)
            await load()
            onChanged()
          },
        },
      ]
    )
  }

  // ---------- Search and filters ----------
  const q = query.trim().toLowerCase()
  const years = Array.from(new Set(recs.map((r) => (r.record_date || '').slice(0, 4)).filter(Boolean))).sort().reverse()
  const searchable = (r: Rec) =>
    [r.title, r.lab_facility, r.record_date, prettyDate(r.record_date), r.details?.facility, r.details?.search_text, markerText[r.id]]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
  const matches = (r: Rec) => q.split(/\s+/).filter(Boolean).every((t) => searchable(r).includes(t))
  // A short piece of the PDF's own text around the match
  function snippet(r: Rec): string | null {
    const text: string = r.details?.search_text || ''
    const first = q.split(/\s+/).filter(Boolean)[0]
    if (!first || !text) return null
    const i = text.toLowerCase().indexOf(first)
    if (i < 0) return null
    const from = Math.max(0, i - 40)
    return `${from > 0 ? '...' : ''}${text.slice(from, i + first.length + 60).replace(/\s+/g, ' ')}...`
  }

  const shown = recs
    .filter((r) => (q ? matches(r) : true))
    .filter((r) => (typeFilter === 'all' ? true : typeFilter === 'pdf' ? isPdfRec(r) : !isPdfRec(r)))
    .filter((r) => (flaggedOnly ? (flagged[r.id] || 0) > 0 : true))
    .filter((r) => (year === 'all' ? true : (r.record_date || '').startsWith(year)))
    .sort((a, b) =>
      sortBy === 'name'
        ? (a.title || a.lab_facility).localeCompare(b.title || b.lab_facility)
        : sortBy === 'oldest'
        ? (a.record_date || '').localeCompare(b.record_date || '')
        : (b.record_date || '').localeCompare(a.record_date || '')
    )
  const activeFilters = (typeFilter !== 'all' ? 1 : 0) + (flaggedOnly ? 1 : 0) + (year !== 'all' ? 1 : 0)

  // ---------- The actual file ----------
  if (viewing) {
    return (
      <View style={styles.page}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{viewing.title || viewing.lab_facility}</Text>
            <Text style={styles.sub}>{prettyDate(viewing.record_date)}</Text>
          </View>
        </View>
        {items.length === 1 && items[0].pdf ? (
          <WebView
            source={{ uri: items[0].uri }}
            originWhitelist={['*']}
            allowFileAccess
            allowingReadAccessToURL={FileSystem.cacheDirectory ?? undefined}
            style={{ flex: 1, backgroundColor: C.cream }}
            startInLoadingState
            renderLoading={() => <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />}
          />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            {items.map((it) => (it.pdf ? (
              <View key={it.uri} style={{ height: 600, marginBottom: 12 }}>
                <WebView source={{ uri: it.uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={FileSystem.cacheDirectory ?? undefined} />
              </View>
            ) : (
              <PageImage key={it.uri} uri={it.uri} />
            )))}
          </ScrollView>
        )}
      </View>
    )
  }

  // ---------- The list of files ----------
  const toolBtn = (key: 'search' | 'filter' | 'settings', label: string, child: ReactNode, on: boolean) => (
    <TouchableOpacity
      style={[styles.toolBtn, on && styles.toolBtnOn]}
      onPress={() => setPanel(panel === key ? null : key)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: panel === key }}
    >
      {child}
    </TouchableOpacity>
  )
  const chip = (label: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} style={[styles.chip, on && styles.chipOn]} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </TouchableOpacity>
  )

  return (
    <View style={styles.page}>
      <View style={styles.toolbar}>
        <Text style={styles.count}>{q || activeFilters ? `${shown.length} of ${recs.length} files` : `${recs.length} file${recs.length === 1 ? '' : 's'}`}</Text>
        {toolBtn('search', 'Search', <Icon name="search" size={18} color={C.ink} />, panel === 'search' || !!q)}
        {toolBtn('filter', 'Filter', <FunnelIcon color={C.ink} />, panel === 'filter' || activeFilters > 0)}
        {toolBtn('settings', 'Settings', <Icon name="settings" size={18} color={C.ink} />, panel === 'settings')}
      </View>

      {panel === 'search' && (
        <View style={styles.panel}>
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder="Search inside your lab files"
            placeholderTextColor="#9A9A90"
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
          />
          <Text style={styles.hint}>Looks through what is written in each PDF or photo: lab, tests, remarks and values.</Text>
        </View>
      )}

      {panel === 'filter' && (
        <View style={styles.panel}>
          <Text style={styles.panelLabel}>File type</Text>
          <View style={styles.chips}>
            {chip('All', typeFilter === 'all', () => setTypeFilter('all'))}
            {chip('PDF', typeFilter === 'pdf', () => setTypeFilter('pdf'))}
            {chip('Photos', typeFilter === 'photo', () => setTypeFilter('photo'))}
          </View>
          <Text style={styles.panelLabel}>Year</Text>
          <View style={styles.chips}>
            {chip('All', year === 'all', () => setYear('all'))}
            {years.map((y) => chip(y, year === y, () => setYear(y)))}
          </View>
          <Text style={styles.panelLabel}>Results</Text>
          <View style={styles.chips}>
            {chip('Has out-of-range markers', flaggedOnly, () => setFlaggedOnly(!flaggedOnly))}
          </View>
          {activeFilters > 0 && (
            <TouchableOpacity onPress={() => { setTypeFilter('all'); setYear('all'); setFlaggedOnly(false) }} style={{ marginTop: 10 }}>
              <Text style={styles.clear}>Clear filters</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {panel === 'settings' && (
        <View style={styles.panel}>
          <Text style={styles.panelLabel}>Sort files</Text>
          <View style={styles.chips}>
            {chip('Newest first', sortBy === 'newest', () => setSortBy('newest'))}
            {chip('Oldest first', sortBy === 'oldest', () => setSortBy('oldest'))}
            {chip('Name A to Z', sortBy === 'name', () => setSortBy('name'))}
          </View>
        </View>
      )}

      {loading ? (
        <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />
      ) : recs.length === 0 ? (
        <Text style={styles.empty}>No lab files yet. Tap the + button to add your first one.</Text>
      ) : shown.length === 0 ? (
        <Text style={styles.empty}>No files match. Try different words or clear the filters.</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {shown.map((r) => {
            const pages = pagesOf(r)
            const n = counts[r.id] || 0
            const snip = q ? snippet(r) : null
            return (
              <View key={r.id} style={styles.card}>
                <View style={styles.iconBox}>
                  <Icon name="record" size={20} color={C.greenDeep} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={2}>{r.title || r.lab_facility}</Text>
                  <Text style={styles.meta}>
                    {prettyDate(r.record_date)}, {isPdfRec(r) ? 'PDF' : pages.length > 1 ? `${pages.length} photos` : 'Photo'}, {n} marker{n === 1 ? '' : 's'}
                    {(flagged[r.id] || 0) > 0 ? `, ${flagged[r.id]} out of range` : ''}
                  </Text>
                  {snip ? <Text style={styles.snip} numberOfLines={2}>{snip}</Text> : null}
                </View>
                <TouchableOpacity style={styles.btn} onPress={() => view(r)} disabled={opening === r.id} accessibilityRole="button" accessibilityLabel="View file">
                  {opening === r.id ? <ActivityIndicator color={C.greenDeep} /> : <Text style={styles.btnText}>View</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, { borderColor: '#E8C9BC' }]} onPress={() => remove(r)} accessibilityRole="button" accessibilityLabel="Delete file">
                  <Text style={[styles.btnText, { color: C.red }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            )
          })}
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  page: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.cream, zIndex: 30 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  title: { fontFamily: 'Georgia', fontSize: 22, color: C.ink },
  sub: { fontSize: 13, color: C.muted, marginTop: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  count: { flex: 1, fontSize: 14, color: C.muted },
  toolBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: C.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  toolBtnOn: { borderColor: C.green, backgroundColor: C.greenTint },
  panel: { marginHorizontal: 16, marginBottom: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14 },
  panelLabel: { fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 6, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { borderColor: C.green, backgroundColor: C.greenTint },
  chipText: { fontSize: 13, color: C.muted, fontWeight: '600' },
  chipTextOn: { color: C.greenDeep },
  clear: { fontSize: 13, fontWeight: '700', color: C.red },
  input: { backgroundColor: C.cream, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: C.ink },
  hint: { fontSize: 12, color: C.muted, marginTop: 8, lineHeight: 17 },
  empty: { fontSize: 15, color: C.muted, padding: 24, lineHeight: 22 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, marginBottom: 10 },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.greenTint, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '600', color: C.ink },
  meta: { fontSize: 12, color: C.muted, marginTop: 2 },
  snip: { fontSize: 12, color: C.greenDeep, marginTop: 4, fontStyle: 'italic' },
  btn: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minWidth: 58, alignItems: 'center' },
  btnText: { fontSize: 13, fontWeight: '600', color: C.greenDeep },
})
