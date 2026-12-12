import { useContext } from 'react'
import { EmbeddedCtx } from '../../lib/embedded'
import { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import { useAuthStore } from '../../store/authStore'
import { supabase } from '../../lib/supabase'
import { readRecordImages, readRecordPdf, normalizeDate, RecordResult } from '../../lib/ocr'
import { RecordType, RECORD_TYPES, TYPE_META, asRecordType } from '../../lib/recordTypes'
import RecordDetail from './record'
import { docNumber, addedAt } from '../../lib/docInfo'
import { getDoctorRecords } from './sharelink'
import Icon from '../../components/Icon'
import { tick } from '../../lib/haptics'
import ScreenBackground from '../../components/ScreenBackground'

const C = {
  ink: '#383A33',
  muted: '#4F5048',
  line: '#DDD7CB',
  chip: '#EFEBE2',
  terra: '#C4611A',
  green: '#5C7340',
  greenTint: '#EEF3E6',
  greenDeep: '#2F4A1E',
  amber: '#C4922A',
  amberTint: '#F6EDDA',
  red: '#B5451B',
}

const MAX_FILES = 10
const MAX_PDF_BYTES = 10 * 1024 * 1024

type MedicalRecord = {
  id: string
  lab_facility: string
  record_date: string
  status: string
  created_at: string
  record_type?: string | null
  title?: string | null
  summary?: string | null
  details?: any
  page_urls?: string[] | null
}

type Job = {
  name: string
  kind: 'pdf' | 'images'
  uris: string[]
}

type QueueItem = {
  name: string
  status: 'wait' | 'busy' | 'done' | 'skip' | 'fail'
  detail: string
}

type Props = {
  onBack: () => void
  onOpenTrends?: () => void
}

function today() {
  return new Date().toISOString().split('T')[0]
}

function prettyDate(d: string) {
  const dt = new Date(d + 'T00:00:00')
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function MedicalRecordsScreen({ onBack, onOpenTrends }: Props) {
  const embedded = useContext(EmbeddedCtx)
  const session = useAuthStore((state) => state.session)
  const [records, setRecords] = useState<MedicalRecord[]>([])
  const [valueCount, setValueCount] = useState(0)
  const [loadingRecords, setLoadingRecords] = useState(true)
  const [selectedRecord, setSelectedRecord] = useState<MedicalRecord | null>(null)
  const [quick, setQuick] = useState<MedicalRecord | null>(null)
  const [menuFor, setMenuFor] = useState<MedicalRecord | null>(null)
  const [infoFor, setInfoFor] = useState<MedicalRecord | null>(null)
  const [renameFor, setRenameFor] = useState<MedicalRecord | null>(null)
  const [renameText, setRenameText] = useState('')
  useEffect(() => { if (menuFor || infoFor || renameFor || quick) tick() }, [menuFor, infoFor, renameFor, quick])
  const [localNames, setLocalNames] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<'all' | RecordType>('all')

  // Import progress
  const [importing, setImporting] = useState(false)
  const [showQueue, setShowQueue] = useState(false)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [summary, setSummary] = useState<{ records: number; values: number } | null>(null)

  // Date fix
  const [editing, setEditing] = useState<MedicalRecord | null>(null)
  const [dateInput, setDateInput] = useState('')
  const [savingDate, setSavingDate] = useState(false)

  useEffect(() => {
    if (session?.user.id) fetchRecords(session.user.id)
  }, [session])

  async function fetchRecords(userId: string) {
    setLoadingRecords(true)
    const [recRes, countRes] = await Promise.all([
      supabase
        .from('medical_records')
        .select('*')
        .eq('patient_id', userId)
        .order('record_date', { ascending: false }),
      supabase
        .from('lab_values')
        .select('id', { count: 'exact', head: true })
        .eq('patient_id', userId),
    ])
    if (!recRes.error && recRes.data) setRecords(recRes.data)
    if (typeof countRes.count === 'number') setValueCount(countRes.count)
    setLoadingRecords(false)
  }

  async function handleDelete(recordId: string) {
    Alert.alert(
      'Delete record',
      'This removes the record and its lab values from your trends. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await supabase.from('lab_values').delete().eq('record_id', recordId)
            await supabase.from('medical_records').delete().eq('id', recordId)
            fetchRecords(session?.user.id!)
          },
        },
      ]
    )
  }

  async function saveRename() {
    const r = renameFor
    const name = renameText.trim()
    if (!r || !name) return
    if (r.id.startsWith('dr-')) {
      setLocalNames((m) => ({ ...m, [r.id]: name }))
    } else {
      await supabase.from('medical_records').update({ title: name }).eq('id', r.id)
      fetchRecords(session?.user.id!)
    }
    setRenameFor(null)
  }

  // ---------- Date fix ----------
  function openDateFix(r: MedicalRecord) {
    setEditing(r)
    setDateInput(r.record_date)
  }

  async function saveDate() {
    if (!editing) return
    const clean = normalizeDate(dateInput)
    if (!clean) {
      Alert.alert('Check the date', 'Use the format YYYY-MM-DD, for example 2024-03-15.')
      return
    }
    if (clean > today()) {
      Alert.alert('Check the date', 'The date cannot be in the future.')
      return
    }
    setSavingDate(true)
    try {
      // Only values that carried the old record date move. Earlier dated values keep theirs.
      await supabase
        .from('lab_values')
        .update({ record_date: clean })
        .eq('record_id', editing.id)
        .eq('record_date', editing.record_date)
      await supabase.from('medical_records').update({ record_date: clean }).eq('id', editing.id)
      setEditing(null)
      await fetchRecords(session?.user.id!)
    } finally {
      setSavingDate(false)
    }
  }

  // ---------- Add results ----------
  function handleAdd() {
    Alert.alert('Add records', 'Lab results, prescriptions, imaging, discharge papers, anything from your doctors.', [
      { text: 'Choose files (PDF or photos)', onPress: openFiles },
      { text: 'Photo library (pages of one document)', onPress: openLibrary },
      { text: 'Take a photo', onPress: openCamera },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  async function openCamera() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access.')
      return
    }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.5 })
    if (!result.canceled) {
      await runJobs([{ name: 'Camera photo', kind: 'images', uris: [result.assets[0].uri] }])
    }
  }

  // All selected photos are pages of ONE result
  async function openLibrary() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo library access.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES,
      orderedSelection: true,
      quality: 0.5,
    })
    if (!result.canceled && result.assets.length > 0) {
      const uris = result.assets.map((a) => a.uri)
      await runJobs([
        {
          name: uris.length > 1 ? `Document, ${uris.length} pages` : 'Library photo',
          kind: 'images',
          uris,
        },
      ])
    }
  }

  // Every selected file becomes its own record (best for old results)
  async function openFiles() {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      multiple: true,
      copyToCacheDirectory: true,
    })
    if (result.canceled || result.assets.length === 0) return

    if (result.assets.length > MAX_FILES) {
      Alert.alert('Too many files', `Pick up to ${MAX_FILES} files at a time. You can add more after.`)
      return
    }

    const jobs: Job[] = []
    const skipped: string[] = []
    for (const f of result.assets) {
      const isPdf = f.mimeType === 'application/pdf' || f.name?.toLowerCase().endsWith('.pdf')
      if (isPdf && typeof f.size === 'number' && f.size > MAX_PDF_BYTES) {
        skipped.push(f.name)
        continue
      }
      jobs.push({ name: f.name || 'File', kind: isPdf ? 'pdf' : 'images', uris: [f.uri] })
    }
    if (skipped.length > 0) {
      Alert.alert('Some files are too big', `PDFs must be under 10 MB. Skipped: ${skipped.join(', ')}`)
    }
    if (jobs.length > 0) await runJobs(jobs)
  }

  async function runJobs(jobs: Job[]) {
    const userId = session?.user.id
    if (!userId) return

    setImporting(true)
    setSummary(null)
    setQueue(jobs.map((j) => ({ name: j.name, status: 'wait', detail: 'Waiting' })))
    setShowQueue(true)

    let recordsAdded = 0
    let valuesAdded = 0

    for (let i = 0; i < jobs.length; i++) {
      patchQueue(i, { status: 'busy', detail: 'Uploading' })
      try {
        const out = await processJob(userId, jobs[i], (detail) => patchQueue(i, { detail }))
        if (out.kind === 'added') {
          recordsAdded += 1
          valuesAdded += out.values
          const meta = TYPE_META[out.type].label
          patchQueue(i, {
            status: 'done',
            detail: !out.read
              ? 'Saved. Could not read the details, but your file is safe'
              : out.values > 0
              ? `${meta}, ${out.values} values, ${prettyDate(out.date)}`
              : `${meta}, ${prettyDate(out.date)}`,
          })
        } else {
          patchQueue(i, { status: 'skip', detail: 'Already in your records' })
        }
      } catch (e: any) {
        console.log('Import failed:', e)
        patchQueue(i, { status: 'fail', detail: e?.message ? String(e.message) : 'Could not add this file' })
      }
    }

    setSummary({ records: recordsAdded, values: valuesAdded })
    setImporting(false)
    await fetchRecords(userId)
  }

  function patchQueue(index: number, patch: Partial<QueueItem>) {
    setQueue((q) => q.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  async function processJob(
    userId: string,
    job: Job,
    onStep: (detail: string) => void
  ): Promise<{ kind: 'added'; values: number; date: string; type: RecordType; read: boolean } | { kind: 'duplicate' }> {
    const stamp = Date.now() + Math.floor(Math.random() * 1000)
    const paths: string[] = []

    for (let p = 0; p < job.uris.length; p++) {
      const isPdf = job.kind === 'pdf'
      const isPng = job.uris[p].toLowerCase().endsWith('.png')
      const ext = isPdf ? 'pdf' : isPng ? 'png' : 'jpg'
      const contentType = isPdf ? 'application/pdf' : isPng ? 'image/png' : 'image/jpeg'
      const path = `${userId}/${stamp}_p${p + 1}.${ext}`
      const blob = await (await fetch(job.uris[p])).blob()
      const { error } = await supabase.storage.from('medical-records').upload(path, blob, { contentType })
      if (error) throw new Error('Upload failed')
      paths.push(path)
    }

    onStep('Reading')
    let result: RecordResult | null = null
    try {
      result = job.kind === 'pdf' ? await readRecordPdf(job.uris[0]) : await readRecordImages(job.uris)
    } catch (e) {
      console.log('Reading failed:', e)
    }

    const type: RecordType = result?.record_type ?? 'other'
    const title = result?.title ?? job.name
    const recordDate = result?.record_date ?? today()
    const values = result?.values ?? []
    const label = result?.facility || title
    const read = !!result && (values.length > 0 || !!result.summary || result.medications.length > 0)

    // Skip anything already saved
    let fresh = values
    onStep('Checking for duplicates')
    if (values.length > 0) {
      const dates = Array.from(new Set(values.map((v) => v.date || recordDate)))
      const { data: existing } = await supabase
        .from('lab_values')
        .select('test_name, record_date')
        .eq('patient_id', userId)
        .in('record_date', dates)
      const seen = new Set((existing ?? []).map((r: any) => `${r.record_date}|${r.test_name}`))
      fresh = values.filter((v) => !seen.has(`${v.date || recordDate}|${v.test_name}`))
      if (fresh.length === 0) {
        await supabase.storage.from('medical-records').remove(paths)
        return { kind: 'duplicate' }
      }
    } else if (result) {
      const { data: same } = await supabase
        .from('medical_records')
        .select('id')
        .eq('patient_id', userId)
        .eq('record_date', recordDate)
        .eq('title', title)
        .limit(1)
      if (same && same.length > 0) {
        await supabase.storage.from('medical-records').remove(paths)
        return { kind: 'duplicate' }
      }
    }

    onStep('Saving')
    const { data: rec, error: recErr } = await supabase
      .from('medical_records')
      .insert({
        patient_id: userId,
        photo_url: paths[0],
        page_urls: paths,
        status: read ? 'verified' : 'processing',
        lab_facility: label,
        record_date: recordDate,
        record_type: type,
        title,
        summary: result?.summary ?? null,
        details: result
          ? { facility: result.facility, provider_name: result.provider_name, medications: result.medications }
          : null,
      })
      .select()
      .single()
    if (recErr || !rec) {
      console.log('medical_records insert failed:', recErr?.message)
      throw new Error('Could not save the record')
    }

    if (fresh.length > 0) {
      const rows = fresh.map((v) => ({
        record_id: rec.id,
        patient_id: userId,
        test_name: v.test_name,
        value: v.value,
        unit: v.unit,
        reference_low: v.reference_low,
        reference_high: v.reference_high,
        is_flagged: v.is_flagged,
        record_date: v.date || recordDate,
      }))
      const { error: lvErr } = await supabase.from('lab_values').insert(rows)
      if (lvErr) {
        console.log('lab_values insert failed:', lvErr.message)
        throw new Error('Saved the file, but the values were not stored')
      }
    }

    return { kind: 'added', values: fresh.length, date: recordDate, type, read }
  }

  function closeQueue() {
    if (importing) return
    setShowQueue(false)
    setQueue([])
    setSummary(null)
  }

  // ---------- Detail view ----------
  if (selectedRecord) {
    return (
      <RecordDetail record={selectedRecord} onBack={() => setSelectedRecord(null)} />
    )
  }

  // Group by year, newest first
  const typeOf = (r: MedicalRecord): RecordType => asRecordType(r.record_type ?? 'lab')
  const allRecords = [...records, ...getDoctorRecords()].sort((a, b) => (b.record_date || '').localeCompare(a.record_date || ''))
  const isDoc = (r: MedicalRecord) => r.id.startsWith('dr-')
  const typesPresent = RECORD_TYPES.filter((t) => allRecords.some((r) => typeOf(r) === t))
  const shown = filter === 'all' ? allRecords : allRecords.filter((r) => typeOf(r) === filter)
  const byYear: Record<string, MedicalRecord[]> = {}
  shown.forEach((r) => {
    const y = (r.record_date || '').slice(0, 4) || 'Undated'
    if (!byYear[y]) byYear[y] = []
    byYear[y].push(r)
  })
  const years = Object.keys(byYear).sort((a, b) => b.localeCompare(a))
  const earliest = allRecords.length ? allRecords[allRecords.length - 1].record_date : ''

  return (
    <View style={styles.container}>
      <ScreenBackground />

      <View style={[styles.header, embedded && { display: 'none' }]}>
        <View style={[styles.headerRow, embedded && { justifyContent: 'flex-end' }]}>
          <TouchableOpacity onPress={onBack} style={[styles.roundBtn, embedded && { display: 'none' }]} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="back" size={18} color={C.ink} />
          </TouchableOpacity>
          <Text style={[styles.titleCenter, embedded && { display: 'none' }]} pointerEvents="none">Medical Records</Text>
          <View style={{ width: 40 }} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Import card */}
        <View style={styles.importCard}>
          <Text style={styles.importTitle}>Bring in your records</Text>
          <Text style={styles.importBody}>
            Lab results, prescriptions, imaging, discharge papers, anything your doctors gave you. Add them as PDFs or photos and each one keeps its own date.
          </Text>
          <TouchableOpacity
            style={[styles.importBtn, importing && { opacity: 0.6 }]}
            onPress={handleAdd}
            disabled={importing}
            accessibilityRole="button"
            accessibilityLabel="Add records"
          >
            <Icon name="add" size={16} color={C.greenDeep} />
            <Text style={styles.importBtnText}>Add records</Text>
          </TouchableOpacity>
          <Text style={styles.importHint}>Up to {MAX_FILES} files at a time. PDFs under 10 MB.</Text>
        </View>

        <View style={styles.privacyLine}>
          <Icon name="lock" size={12} color={C.green} />
          <Text style={styles.privacyText}>Your files stay in your private vault. You choose who sees them.</Text>
        </View>

        <View style={styles.vaultBlock}>
        {/* Stats */}
        {allRecords.length > 0 && (
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statNum}>{allRecords.length}</Text>
              <Text style={styles.statLabel}>Records</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statNum}>{valueCount}</Text>
              <Text style={styles.statLabel}>Values tracked</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statNum}>{earliest ? earliest.slice(0, 4) : '-'}</Text>
              <Text style={styles.statLabel}>Earliest</Text>
            </View>
          </View>
        )}

        {typesPresent.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(['all', ...typesPresent] as ('all' | RecordType)[]).map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.filterChip, filter === t && styles.filterChipOn]}
                onPress={() => setFilter(t)}
              >
                <Text style={[styles.filterChipText, filter === t && styles.filterChipTextOn]}>
                  {t === 'all' ? 'All' : TYPE_META[t].plural}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {loadingRecords ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={C.green} />
        ) : allRecords.length === 0 ? (
          <View style={styles.emptyState}>
            <Icon name="lab" size={36} color={C.muted} />
            <Text style={styles.emptyTitle}>No records yet</Text>
            <Text style={styles.emptyText}>Add your first record. Lab results also start your trends right away.</Text>
          </View>
        ) : (
          years.map((year, yi) => (
            <Animated.View key={year} entering={FadeInDown.delay(yi * 60)} style={styles.lane}>
              <View style={styles.yearRow}>
                <Text style={styles.yearText}>{year}</Text>
                <Text style={styles.yearCount}>
                  {byYear[year].length} record{byYear[year].length !== 1 ? 's' : ''}
                </Text>
              </View>
              {byYear[year].map((record, ri) => (
                <View key={record.id} style={[styles.recordCard, ri > 0 && styles.recordDivider]}>
                  <TouchableOpacity style={styles.recordMain} onPress={() => setSelectedRecord(record)} onLongPress={() => setQuick(record)} onPressOut={() => setQuick(null)} delayLongPress={350}>
                    <View style={styles.recordIcon}>
                      <Icon name={TYPE_META[typeOf(record)].icon} size={20} color={C.green} />
                    </View>
                    <View style={styles.recordInfo}>
                      <Text style={styles.recordFacility} numberOfLines={1}>{localNames[record.id] || record.title || record.lab_facility}</Text>
                      <Text style={styles.recordDate} numberOfLines={1}>
                        {isDoc(record) ? `From ${record.lab_facility}, ` : `${TYPE_META[typeOf(record)].label}, `}{prettyDate(record.record_date)}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, record.status === 'processing' ? styles.statusProcessing : styles.statusDone]}>
                      <Text style={[styles.statusText, record.status !== 'processing' && { color: C.green }]}>
                        {record.status === 'processing' ? 'Needs a look' : isDoc(record) ? 'Doctor' : 'Read'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.iconAction, styles.iconActionLast]} onPress={() => setMenuFor(record)} accessibilityLabel="More options">
                    <View style={{ gap: 3 }}>{[0, 1, 2].map((i) => <View key={i} style={styles.dotPt} />)}</View>
                  </TouchableOpacity>
                </View>
              ))}
            </Animated.View>
          ))
        )}

        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Quick look: shows while the row is held, gone on release */}
      {quick && (() => {
        const at = addedAt(quick)
        const name = localNames[quick.id] || quick.title || quick.lab_facility
        return (
          <View pointerEvents="none" style={styles.peekWrap}>
            <View style={styles.peekCard}>
              <View style={styles.qPaper}>
                <Text style={styles.qTitle} numberOfLines={3}>{name}</Text>
                <Text style={styles.qMeta}>{isDoc(quick) ? `From ${quick.lab_facility}` : TYPE_META[typeOf(quick)].label}{quick.record_date ? `, ${prettyDate(quick.record_date)}` : ''}</Text>
                {!!quick.summary && <Text style={styles.qBody} numberOfLines={5}>{quick.summary}</Text>}
                {[92, 78, 86, 60].map((w, i) => <View key={i} style={[styles.qLine, { width: `${w}%` }]} />)}
              </View>
              <View style={styles.qRow}><Text style={styles.infoKey}>Document number</Text><Text style={styles.qVal}>{docNumber(quick)}</Text></View>
              <View style={[styles.qRow, styles.menuDivider]}><Text style={styles.infoKey}>Added by</Text><Text style={styles.qVal}>{isDoc(quick) ? quick.lab_facility : 'You'}</Text></View>
              <View style={[styles.qRow, styles.menuDivider]}><Text style={styles.infoKey}>Added</Text><Text style={styles.qVal}>{at.date}, {at.time}</Text></View>
            </View>
          </View>
        )
      })()}

      {/* Record options */}
      <Modal visible={!!menuFor} transparent animationType="fade" onRequestClose={() => setMenuFor(null)}>
        <TouchableOpacity style={styles.menuBackdrop} activeOpacity={1} onPress={() => setMenuFor(null)}>
          <View style={styles.menuSheet}>
            <Text style={styles.menuTitle} numberOfLines={1}>{menuFor ? (localNames[menuFor.id] || menuFor.title || menuFor.lab_facility) : ''}</Text>
            <TouchableOpacity style={styles.menuRow} onPress={() => { const r = menuFor; setMenuFor(null); setInfoFor(r) }}>
              <Icon name="notes" size={18} color={C.ink} /><Text style={styles.menuText}>Info</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.menuRow, styles.menuDivider]} onPress={() => { const r = menuFor; setMenuFor(null); if (r) { setRenameText(localNames[r.id] || r.title || r.lab_facility || ''); setRenameFor(r) } }}>
              <Icon name="edit" size={18} color={C.ink} /><Text style={styles.menuText}>Rename</Text>
            </TouchableOpacity>
            {menuFor && !isDoc(menuFor) && (
              <TouchableOpacity style={[styles.menuRow, styles.menuDivider]} onPress={() => { const r = menuFor; setMenuFor(null); if (r) openDateFix(r) }}>
                <Icon name="bookappt" size={18} color={C.ink} /><Text style={styles.menuText}>Fix date</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={[styles.menuRow, styles.menuDivider]} onPress={() => { const r = menuFor; setMenuFor(null); if (!r) return; if (isDoc(r)) Alert.alert('Added by your doctor', 'This file is part of your visit record. Ask your doctor if it needs to be removed.'); else handleDelete(r.id) }}>
              <Icon name="delete" size={18} color={C.red} /><Text style={[styles.menuText, { color: C.red }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Info */}
      <Modal visible={!!infoFor} transparent animationType="fade" onRequestClose={() => setInfoFor(null)}>
        <TouchableOpacity style={styles.menuBackdrop} activeOpacity={1} onPress={() => setInfoFor(null)}>
          {infoFor && (() => {
            const at = addedAt(infoFor)
            const rows: [string, string][] = [
              ['Document number', docNumber(infoFor)],
              ['Added by', isDoc(infoFor) ? infoFor.lab_facility : 'You'],
              ['Date added', at.date],
              ['Time added', at.time],
              ['Type', TYPE_META[typeOf(infoFor)].label],
            ]
            return (
              <View style={styles.menuSheet}>
                <Text style={styles.menuTitle} numberOfLines={2}>{localNames[infoFor.id] || infoFor.title || infoFor.lab_facility}</Text>
                {rows.map(([k, v], i) => (
                  <View key={k} style={[styles.infoRow, i > 0 && styles.menuDivider]}>
                    <Text style={styles.infoKey}>{k}</Text>
                    <Text style={styles.infoVal} selectable>{v}</Text>
                  </View>
                ))}
                <TouchableOpacity style={styles.infoClose} onPress={() => setInfoFor(null)}><Text style={styles.infoCloseText}>Close</Text></TouchableOpacity>
              </View>
            )
          })()}
        </TouchableOpacity>
      </Modal>

      {/* Rename */}
      <Modal visible={!!renameFor} transparent animationType="fade" onRequestClose={() => setRenameFor(null)}>
        <KeyboardAvoidingView style={styles.menuBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.menuSheet}>
            <Text style={styles.menuTitle}>Rename document</Text>
            <TextInput style={styles.renameInput} value={renameText} onChangeText={setRenameText} autoFocus selectTextOnFocus placeholder="Document name" placeholderTextColor="#8A8B80" />
            <View style={styles.renameBtns}>
              <TouchableOpacity style={styles.renameCancel} onPress={() => setRenameFor(null)}><Text style={styles.renameCancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.renameSave, !renameText.trim() && { opacity: 0.4 }]} onPress={saveRename} disabled={!renameText.trim()}><Text style={styles.renameSaveText}>Save</Text></TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Import progress */}
      <Modal visible={showQueue} transparent animationType="slide" onRequestClose={closeQueue}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>
              {importing ? 'Adding your results' : summary && summary.records > 0 ? 'Added to your records' : 'Done'}
            </Text>
            <Text style={styles.sheetSub}>
              {importing
                ? 'Keep this open while each file is read.'
                : summary
                ? `${summary.records} record${summary.records !== 1 ? 's' : ''} added${summary.values > 0 ? `, ${summary.values} lab value${summary.values !== 1 ? 's' : ''} added to your trends` : ''}.`
                : ''}
            </Text>

            <ScrollView style={{ maxHeight: 280 }}>
              {queue.map((item, i) => (
                <View key={i} style={styles.queueRow}>
                  <View style={styles.queueIcon}>
                    {item.status === 'busy' ? (
                      <ActivityIndicator size="small" color={C.green} />
                    ) : item.status === 'done' ? (
                      <Icon name="ok" size={16} color={C.green} />
                    ) : item.status === 'fail' ? (
                      <Icon name="close" size={16} color={C.red} />
                    ) : item.status === 'skip' ? (
                      <Icon name="notes" size={16} color={C.amber} />
                    ) : (
                      <View style={styles.queueDot} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.queueName} numberOfLines={1}>{item.name}</Text>
                    <Text style={[styles.queueDetail, item.status === 'fail' && { color: C.red }]} numberOfLines={2}>
                      {item.detail}
                    </Text>
                  </View>
                </View>
              ))}
            </ScrollView>

            {!importing && (
              <>
                <Text style={styles.sheetNote}>
                  Dates come from the document. If one looks off, tap the pencil on that record to fix it.
                </Text>
                <View style={styles.sheetActions}>
                  <TouchableOpacity style={styles.secondaryBtn} onPress={closeQueue}>
                    <Text style={styles.secondaryBtnText}>Done</Text>
                  </TouchableOpacity>
                  {onOpenTrends && summary && summary.values > 0 && (
                    <TouchableOpacity
                      style={styles.primaryBtn}
                      onPress={() => {
                        closeQueue()
                        onOpenTrends()
                      }}
                    >
                      <Text style={styles.primaryBtnText}>See my trends</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Date fix */}
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView style={styles.backdropCenter} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.dialog}>
            <Text style={styles.sheetTitle}>Fix the date</Text>
            <Text style={styles.sheetSub}>This is the date shown on your trends for this result.</Text>
            <TextInput
              style={styles.input}
              value={dateInput}
              onChangeText={setDateInput}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#A89E90"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEditing(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={saveDate} disabled={savingDate}>
                {savingDate ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Save date</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  bgImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  header: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleCenter: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 20, fontFamily: 'DMSans-Medium', color: C.ink },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3D3229',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  scroll: { paddingHorizontal: 16, paddingTop: 4 },

  importCard: { backgroundColor: C.greenDeep, borderRadius: 24, padding: 20, marginBottom: 12 },
  importTitle: { fontSize: 20, fontFamily: 'DMSans-Medium', color: '#fff', marginBottom: 6 },
  importBody: { fontSize: 13, color: 'rgba(255,255,255,0.86)', lineHeight: 19, marginBottom: 16 },
  importBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  importBtnText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  importHint: { fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 10 },

  privacyLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14, paddingHorizontal: 2 },
  privacyText: { flex: 1, fontSize: 11.5, color: C.muted },

  statsRow: { flexDirection: 'row', gap: 8, padding: 12 },
  statCard: {
    flex: 1,
    backgroundColor: '#F5F2EC',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  statNum: { fontSize: 20, fontFamily: 'DMSans-Medium', color: C.ink },
  statLabel: { fontSize: 11, color: C.muted, marginTop: 2 },

  vaultBlock: { marginTop: 4, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.line, backgroundColor: '#FFFFFF' },
  lane: { padding: 0, backgroundColor: '#FFFFFF', borderTopWidth: 2, borderTopColor: '#DDD7CB' },
  yearRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  yearText: { fontSize: 17, fontFamily: 'DMSans-Medium', color: C.ink },
  yearCount: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#8A4B1F' },

  recordCard: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 2,
    borderTopColor: '#DDD7CB',
  },
  recordDivider: { borderTopWidth: 1, borderTopColor: C.line },
  recordMain: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
  recordIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.greenTint, alignItems: 'center', justifyContent: 'center' },
  recordInfo: { flex: 1 },
  recordFacility: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.ink, marginBottom: 2 },
  recordDate: { fontSize: 12, color: C.muted },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  statusProcessing: { backgroundColor: C.amberTint },
  statusDone: { backgroundColor: C.greenTint },
  statusText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: C.amber },
  peekWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: 'rgba(31,42,23,0.35)', zIndex: 50 },
  peekCard: { backgroundColor: '#fff', borderRadius: 20, padding: 16 },
  qPaper: { backgroundColor: '#F5F2EC', borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 16, marginBottom: 8 },
  qTitle: { fontSize: 16, fontFamily: 'DMSans-Bold', color: C.ink },
  qMeta: { fontSize: 12, color: C.muted, marginTop: 3, marginBottom: 10 },
  qBody: { fontSize: 13, color: C.ink, lineHeight: 19, marginBottom: 6 },
  qLine: { height: 7, borderRadius: 4, backgroundColor: C.line, marginTop: 8 },
  qRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  qVal: { fontSize: 13, fontFamily: 'DMSans-Medium', color: C.ink, flexShrink: 1, textAlign: 'right' },
  dotPt: { width: 4, height: 4, borderRadius: 2, backgroundColor: C.muted },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(31,42,23,0.35)', justifyContent: 'center', paddingHorizontal: 24 },
  menuSheet: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10 },
  menuTitle: { fontSize: 16, fontFamily: 'DMSans-Bold', color: C.ink, marginBottom: 6 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  menuDivider: { borderTopWidth: 1, borderTopColor: C.line },
  menuText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: C.ink },
  infoRow: { paddingVertical: 11 },
  infoKey: { fontSize: 11.5, color: C.muted, marginBottom: 2 },
  infoVal: { fontSize: 14.5, fontFamily: 'DMSans-Medium', color: C.ink },
  infoClose: { alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.line, marginTop: 4 },
  infoCloseText: { fontSize: 15, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  renameInput: { backgroundColor: '#F5F2EC', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.ink, marginTop: 6 },
  renameBtns: { flexDirection: 'row', gap: 10, marginTop: 14, marginBottom: 8 },
  renameCancel: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12, backgroundColor: '#EFEBE2' },
  renameCancelText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.muted },
  renameSave: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 12, backgroundColor: C.greenDeep },
  renameSaveText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#fff' },
  iconAction: { paddingVertical: 16, paddingHorizontal: 12 },
  iconActionLast: { paddingHorizontal: 14 },

  filterRow: { gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: C.line },
  filterChipOn: { backgroundColor: C.greenDeep, borderColor: C.greenDeep },
  filterChipText: { fontSize: 12, fontFamily: 'DMSans-Bold', color: C.muted },
  filterChipTextOn: { color: '#fff' },
  emptyState: { alignItems: 'center', paddingVertical: 50, paddingHorizontal: 40, gap: 4 },
  emptyTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: C.ink, marginTop: 12, marginBottom: 6 },
  emptyText: { fontSize: 13, color: C.muted, textAlign: 'center', lineHeight: 19 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  backdropCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', paddingHorizontal: 24 },
  sheet: { backgroundColor: '#F5F2EC', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 34 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#D8D0C2', alignSelf: 'center', marginBottom: 14 },
  dialog: { backgroundColor: '#F5F2EC', borderRadius: 24, padding: 20 },
  sheetTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: C.ink, marginBottom: 4 },
  sheetSub: { fontSize: 13, color: C.muted, lineHeight: 18, marginBottom: 14 },
  sheetNote: { fontSize: 12, color: C.muted, lineHeight: 17, marginTop: 12 },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  primaryBtn: { flex: 1, backgroundColor: C.greenDeep, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontSize: 14, fontFamily: 'DMSans-Bold' },
  secondaryBtn: { flex: 1, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingVertical: 14, alignItems: 'center' },
  secondaryBtnText: { color: C.ink, fontSize: 14, fontFamily: 'DMSans-Bold' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 16, color: C.ink },

  queueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 12, marginBottom: 8 },
  queueIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  queueDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#C9C0B0' },
  queueName: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.ink },
  queueDetail: { fontSize: 12, color: C.muted, marginTop: 2 },
})
