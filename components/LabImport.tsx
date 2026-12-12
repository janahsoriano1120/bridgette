import { useState, useEffect } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, TextInput, Alert } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../store/authStore'
import { extractLabValues, extractLabValuesFromPdf, normalizeDate, ExtractedLabValue, LabIds } from '../lib/ocr'

const C = {
  ink: '#383A33',
  muted: '#4F5048',
  line: '#DDD7CB',
  chip: '#EFEBE2',
  green: '#5C7340',
  greenTint: '#EEF3E6',
  greenDeep: '#2F4A1E',
  red: '#B5451B',
  cream: '#FAF8F4',
}

const MAX_FILES = 10
const MAX_PDF_BYTES = 10 * 1024 * 1024

type Source = { kind: 'pdf' | 'images'; uris: string[]; name: string }
type Row = ExtractedLabValue & { valueText: string }
type Report = {
  id: number
  src: Source
  facility: string
  recordDate: string
  rows: Row[]
  failed?: string
  ids?: LabIds
  searchText?: string
  fileHash?: string | null
  dup?: string
  dupWhy?: string // set when this is an exact duplicate of a lab already saved or of another file in this batch. Duplicates are never added.
}

const ID_KEYS: (keyof LabIds)[] = ['pid_hash', 'accession_hash', 'report_hash', 'collected_at', 'received_at', 'released_at']

// The result values as one comparable list, e.g. "Hemoglobin|13.2|2026-04-19"
function signature(values: { test_name: string; value: number | string; date?: string | null }[], date: string): string {
  return values
    .map((v) => `${v.test_name.trim().toLowerCase()}|${Number(v.value)}|${v.date || date}`)
    .sort()
    .join('\n')
}

// Two reports can only be the same if every identifier printed on BOTH matches
// (patient ID, sample numbers, collected, received and released times)
function idsAgree(a?: Partial<LabIds> | null, b?: Partial<LabIds> | null): boolean {
  if (!a || !b) return true
  for (const k of ID_KEYS) {
    if (a[k] && b[k] && a[k] !== b[k]) return false
  }
  return true
}

function prettyDate(d: string) {
  const dt = new Date(d + 'T00:00:00')
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
type Stage = 'choose' | 'reading' | 'review' | 'saving' | 'error'

// Add labs from Lab Trends: read first, confirm, then add to trends. Several files can be added at once.
export default function LabImport({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const session = useAuthStore((state) => state.session)
  const [stage, setStage] = useState<Stage>('choose')
  const [started, setStarted] = useState(false)
  const [msg, setMsg] = useState('')
  const [progress, setProgress] = useState('')
  const [reports, setReports] = useState<Report[]>([])

  // Native iPhone choices (the gray pop-up)
  function choose() {
    Alert.alert('Add lab results', 'Bridgette reads your results first. You check them before anything is added to your trends.', [
      { text: 'Choose PDFs or photos', onPress: pickFiles },
      { text: 'Photo library (pages of one report)', onPress: pickLibrary },
      { text: 'Take a photo', onPress: pickCamera },
      { text: 'Cancel', style: 'cancel', onPress: onClose },
    ], { cancelable: true, onDismiss: onClose })
  }

  useEffect(() => {
    if (started) return
    setStarted(true)
    choose()
  }, [])

  async function pickCamera() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') return fail('Please allow camera access in your phone settings.')
    const r = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.5 })
    if (!r.canceled) await read([{ kind: 'images', uris: [r.assets[0].uri], name: 'Camera photo' }])
  }

  // All photos picked here are pages of ONE report
  async function pickLibrary() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') return fail('Please allow photo library access in your phone settings.')
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_FILES,
      orderedSelection: true,
      quality: 0.5,
    })
    if (!r.canceled && r.assets.length > 0) {
      const uris = r.assets.map((a) => a.uri)
      await read([{ kind: 'images', uris, name: uris.length > 1 ? `Lab results, ${uris.length} pages` : 'Library photo' }])
    }
  }

  // Every file picked here is its own report
  async function pickFiles() {
    const r = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/jpeg', 'image/png'],
      multiple: true,
      copyToCacheDirectory: true,
    })
    if (r.canceled || r.assets.length === 0) return
    if (r.assets.length > MAX_FILES) return fail(`Pick up to ${MAX_FILES} files at a time. You can add more after.`)
    const sources: Source[] = []
    const skipped: string[] = []
    for (const f of r.assets) {
      const isPdf = f.mimeType === 'application/pdf' || f.name?.toLowerCase().endsWith('.pdf')
      if (isPdf && typeof f.size === 'number' && f.size > MAX_PDF_BYTES) {
        skipped.push(f.name)
        continue
      }
      sources.push({ kind: isPdf ? 'pdf' : 'images', uris: [f.uri], name: f.name || 'Lab results' })
    }
    if (sources.length === 0) return fail(`PDFs must be under 10 MB. Too big: ${skipped.join(', ')}`)
    await read(sources, skipped)
  }

  function fail(text: string) {
    setMsg(text)
    setStage('error')
  }

  // Step 1: read every file
  async function read(sources: Source[], skipped: string[] = []) {
    setStage('reading')
    const out: Report[] = []
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i]
      setProgress(sources.length > 1 ? `File ${i + 1} of ${sources.length}` : '')
      try {
        const res = src.kind === 'pdf' ? await extractLabValuesFromPdf(src.uris[0]) : await extractLabValues(src.uris)
        if (res.values.length === 0) {
          out.push({ id: i, src, facility: '', recordDate: '', rows: [], failed: 'No lab values were found in this file.' })
        } else {
          out.push({
            id: i,
            src,
            facility: res.lab_facility,
            recordDate: res.record_date,
            rows: res.values.map((v) => ({ ...v, valueText: String(v.value) })),
            ids: res.ids,
            searchText: res.search_text,
            fileHash: res.file_hash,
          })
        }
      } catch (e: any) {
        console.log('Reading failed:', e)
        out.push({ id: i, src, facility: '', recordDate: '', rows: [], failed: e?.message ? String(e.message) : 'Could not read this file.' })
      }
    }
    setProgress('')
    await tagDuplicates(out)
    const readable = out.filter((r) => r.rows.length > 0)
    if (readable.length > 0 && readable.every((r) => r.dup)) {
      return fail(`Duplicate. ${readable.map((r) => r.dup).join('; ')} ${readable.length > 1 ? 'are' : 'is'} already in your lab files. ${readable[0].dupWhy ?? ''} Nothing was added.`)
    }
    if (!out.some((r) => r.rows.length > 0)) {
      return fail(`Could not read ${out.length > 1 ? 'these files' : 'this file'}. ${out[0]?.failed ?? ''} Try a clearer photo or a PDF.`)
    }
    setReports(out)
    setMsg(skipped.length ? `Skipped, over 10 MB: ${skipped.join(', ')}` : '')
    setStage('review')
  }

  // Tag duplicates. A file is a duplicate when ANY of these holds:
  // 1) it is the exact same file, 2) the sample numbers or collected, received and released times match,
  // 3) the values and date match exactly, 4) the same lab, date and at least 90% of the same values
  // (a re-read of one report can differ by a value or two). Identifiers printed on both must never disagree.
  async function tagDuplicates(list: Report[]) {
    const userId = session?.user.id
    if (!userId) return
    const [recs, vals] = await Promise.all([
      supabase.from('medical_records').select('id, title, lab_facility, record_date, details').eq('patient_id', userId).eq('record_type', 'lab'),
      supabase.from('lab_values').select('record_id, test_name, value, record_date').eq('patient_id', userId),
    ])
    const byRec: Record<string, { test_name: string; value: number; date: string }[]> = {}
    ;(vals.data ?? []).forEach((v: any) => {
      if (!v.record_id) return
      ;(byRec[v.record_id] = byRec[v.record_id] || []).push({ test_name: v.test_name, value: v.value, date: v.record_date })
    })
    type Known = { label: string; date: string; ids?: Partial<LabIds>; fileHash?: string | null; sig: string; set: Set<string>; facility: string }
    const entries = (rows: { test_name: string; value: number | string }[]) =>
      new Set(rows.map((v) => `${v.test_name.trim().toLowerCase()}|${Number(v.value)}`))
    const known: Known[] = (recs.data ?? []).map((r: any) => {
      const rows = byRec[r.id] ?? []
      return {
        label: `${r.title || r.lab_facility}, ${prettyDate(r.record_date)}`,
        date: r.record_date,
        ids: r.details?.ids as Partial<LabIds> | undefined,
        fileHash: r.details?.file_hash ?? null,
        sig: signature(rows, r.record_date),
        set: entries(rows),
        facility: String(r.lab_facility || '').trim().toLowerCase(),
      }
    })

    for (const rep of list) {
      if (rep.rows.length === 0) continue
      const date = normalizeDate(rep.recordDate) || rep.recordDate
      const mine: Known = {
        label: `${rep.src.name} (in this batch)`,
        date,
        ids: rep.ids,
        fileHash: rep.fileHash,
        sig: signature(rep.rows.map((r) => ({ test_name: r.test_name, value: r.value, date: r.date })), date),
        set: entries(rep.rows),
        facility: rep.facility.trim().toLowerCase(),
      }
      let why = ''
      const hit = known.find((k) => {
        if (mine.fileHash && k.fileHash && mine.fileHash === k.fileHash) { why = 'It is the exact same file.'; return true }
        if (!idsAgree(k.ids, mine.ids)) return false
        const a = k.ids, b = mine.ids
        const sameSample =
          !!a && !!b && k.date === mine.date &&
          ((!!a.accession_hash && a.accession_hash === b.accession_hash) ||
            (!!a.report_hash && a.report_hash === b.report_hash) ||
            (!!a.collected_at && !!a.received_at && !!a.released_at && a.collected_at === b.collected_at && a.received_at === b.received_at && a.released_at === b.released_at))
        if (sameSample) { why = 'The sample details match.'; return true }
        if (k.sig && k.sig === mine.sig) { why = `The date and all ${rep.rows.length} values match.`; return true }
        if (k.date === mine.date && k.set.size >= 5 && mine.set.size >= 5) {
          let inter = 0
          mine.set.forEach((e) => { if (k.set.has(e)) inter++ })
          if (inter / Math.min(k.set.size, mine.set.size) >= 0.9) { why = 'Same date and the same values.'; return true }
        }
        return false
      })
      if (hit) { rep.dup = hit.label; rep.dupWhy = why }
      known.push(mine)
    }
  }

  function patchReport(id: number, patch: Partial<Report>) {
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  function editValue(id: number, i: number, text: string) {
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, rows: r.rows.map((row, idx) => (idx === i ? { ...row, valueText: text } : row)) } : r)))
  }

  function removeRow(id: number, i: number) {
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, rows: r.rows.filter((_, idx) => idx !== i) } : r)))
  }

  function removeReport(id: number) {
    setReports((rs) => rs.filter((r) => r.id !== id))
  }

  // Step 2: the patient confirms, then everything is added to trends
  async function confirm() {
    const userId = session?.user.id
    if (!userId) return
    const withRows = reports.filter((r) => r.rows.length > 0)
    if (withRows.length === 0) return setMsg('Add at least one value to continue.')
    const good = withRows.filter((r) => !r.dup)
    if (good.length === 0) return setMsg('Everything here is already in your lab files, so there is nothing to add. Tap Discard to close.')
    for (const r of good) {
      if (!normalizeDate(r.recordDate)) return setMsg(`Use the date format YYYY-MM-DD for ${r.src.name}, for example 2026-03-15.`)
    }
    setMsg('')
    setStage('saving')

    try {
      let added = 0
      for (const r of good) {
        const date = normalizeDate(r.recordDate)!
        const clean = r.rows
          .map((row) => ({ ...row, value: Number(row.valueText) }))
          .filter((row) => row.valueText.trim() !== '' && !isNaN(row.value))
        if (clean.length === 0) continue

        const fresh = clean

        // Keep the original file
        const stamp = Date.now() + Math.floor(Math.random() * 1000)
        const paths: string[] = []
        for (let p = 0; p < r.src.uris.length; p++) {
          const isPdf = r.src.kind === 'pdf'
          const isPng = r.src.uris[p].toLowerCase().endsWith('.png')
          const ext = isPdf ? 'pdf' : isPng ? 'png' : 'jpg'
          const contentType = isPdf ? 'application/pdf' : isPng ? 'image/png' : 'image/jpeg'
          const path = `${userId}/${stamp}_p${p + 1}.${ext}`
          const blob = await (await fetch(r.src.uris[p])).blob()
          const { error } = await supabase.storage.from('medical-records').upload(path, blob, { contentType })
          if (error) throw new Error('Upload failed')
          paths.push(path)
        }

        const { data: rec, error: recErr } = await supabase
          .from('medical_records')
          .insert({
            patient_id: userId,
            photo_url: paths[0],
            page_urls: paths,
            status: 'verified',
            lab_facility: r.facility || 'Lab result',
            record_date: date,
            record_type: 'lab',
            title: r.facility ? `${r.facility} lab results` : r.src.name,
            summary: null,
            details: { facility: r.facility, provider_name: null, medications: [], ids: r.ids ?? null, search_text: r.searchText ?? '', file_hash: r.fileHash ?? null },
          })
          .select()
          .single()
        if (recErr || !rec) {
          console.log('medical_records insert failed:', recErr?.message)
          throw new Error('Could not save the record')
        }

        const { error: lvErr } = await supabase.from('lab_values').insert(
          fresh.map((v) => ({
            record_id: rec.id,
            patient_id: userId,
            test_name: v.test_name,
            value: v.value,
            unit: v.unit,
            reference_low: v.reference_low,
            reference_high: v.reference_high,
            is_flagged: v.is_flagged,
            record_date: v.date || date,
          }))
        )
        if (lvErr) {
          console.log('lab_values insert failed:', lvErr.message)
          throw new Error('Saved the file, but the values were not stored')
        }
        added += fresh.length
      }

      if (added === 0) return fail('There was nothing to add.')
      onSaved()
    } catch (e: any) {
      console.log('Lab save failed:', e)
      fail(e?.message ? String(e.message) : 'Could not save these labs.')
    }
  }

  if (stage === 'choose') return <View style={styles.none} pointerEvents="none" />

  // ---------- Review page ----------
  if (stage === 'review' || (stage === 'saving' && reports.length > 0)) {
    const saving = stage === 'saving'
    const total = reports.reduce((n, r) => n + r.rows.length, 0)
    return (
      <View style={styles.page}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.h1}>Check your results</Text>
          <Text style={styles.sub}>
            Bridgette read these from your {reports.length > 1 ? 'files' : 'file'}. Fix any value that looks wrong, remove what does not belong, then confirm to add {total === 1 ? 'it' : 'them'} to your trends.
          </Text>

          {reports.map((rep) => (
            <View key={rep.id} style={styles.report}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <Text style={[styles.fileName, { flex: 1 }]} numberOfLines={1}>{rep.src.name}</Text>
                <TouchableOpacity onPress={() => removeReport(rep.id)} disabled={saving} accessibilityRole="button" accessibilityLabel={`Remove ${rep.src.name}`}>
                  <Text style={styles.removeText}>Remove file</Text>
                </TouchableOpacity>
              </View>

              {rep.dup ? (
                <View style={styles.dupBox}>
                  <Text style={styles.dupTitle}>Duplicate</Text>
                  <Text style={styles.dupBody}>
                    Same as {rep.dup}. {rep.dupWhy} This file will not be added.
                  </Text>
                </View>
              ) : null}

              {rep.failed ? (
                <Text style={styles.err}>{rep.failed}</Text>
              ) : (
                <>
                  <Text style={styles.label}>Lab or facility</Text>
                  <TextInput style={styles.input} value={rep.facility} onChangeText={(t) => patchReport(rep.id, { facility: t })} placeholder="Lab name" placeholderTextColor="#9A9A90" editable={!saving} />
                  <Text style={styles.label}>Date of the results</Text>
                  <TextInput style={styles.input} value={rep.recordDate} onChangeText={(t) => patchReport(rep.id, { recordDate: t })} placeholder="YYYY-MM-DD" placeholderTextColor="#9A9A90" autoCapitalize="none" editable={!saving} />
                  <Text style={[styles.label, { marginTop: 6 }]}>{rep.rows.length} values found</Text>
                  {rep.rows.map((r, i) => {
                    const range =
                      r.reference_low !== null && r.reference_high !== null
                        ? `Range ${r.reference_low} to ${r.reference_high}`
                        : r.reference_high !== null
                        ? `Up to ${r.reference_high}`
                        : r.reference_low !== null
                        ? `From ${r.reference_low}`
                        : 'No range on the report'
                    return (
                      <View key={`${r.test_name}-${i}`} style={styles.row}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowName}>{r.test_name}</Text>
                          <Text style={[styles.rowMeta, r.is_flagged && { color: C.red }]}>
                            {range}
                            {r.is_flagged ? ', flagged on the report' : ''}
                            {r.date && r.date !== normalizeDate(rep.recordDate) ? `, dated ${r.date}` : ''}
                          </Text>
                        </View>
                        <TextInput
                          style={styles.valueInput}
                          value={r.valueText}
                          onChangeText={(t) => editValue(rep.id, i, t)}
                          keyboardType="decimal-pad"
                          editable={!saving}
                        />
                        <Text style={styles.unit}>{r.unit}</Text>
                        <TouchableOpacity onPress={() => removeRow(rep.id, i)} disabled={saving} accessibilityRole="button" accessibilityLabel={`Remove ${r.test_name}`} style={styles.remove}>
                          <Text style={styles.removeText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    )
                  })}
                </>
              )}
            </View>
          ))}
          {msg ? <Text style={styles.err}>{msg}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.ghost} onPress={onClose} disabled={saving}>
            <Text style={styles.ghostText}>Discard</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.primary, saving && { opacity: 0.7 }]} onPress={confirm} disabled={saving}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Confirm and add to trends</Text>}
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  // ---------- Centered cards ----------
  return (
    <View style={styles.scrim}>
      <View style={styles.card}>
        {(stage === 'reading' || stage === 'saving') && (
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <ActivityIndicator color={C.green} size="large" />
            <Text style={[styles.cardTitle, { marginTop: 16 }]}>{stage === 'reading' ? 'Reading your results' : 'Adding to your trends'}</Text>
            <Text style={styles.cardBody}>{stage === 'reading' ? (progress ? `${progress}. This can take up to a minute each.` : 'This can take up to a minute.') : 'Almost done.'}</Text>
          </View>
        )}
        {stage === 'error' && (
          <>
            <Text style={styles.cardTitle}>Something to fix</Text>
            <Text style={styles.cardBody}>{msg}</Text>
            <TouchableOpacity
              style={styles.choice}
              onPress={() => {
                setMsg('')
                if (reports.some((r) => r.rows.length > 0)) setStage('review')
                else { setStage('choose'); choose() }
              }}
            >
              <Text style={styles.choiceText}>{reports.some((r) => r.rows.length > 0) ? 'Back to my results' : 'Try again'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancel} onPress={onClose}>
              <Text style={styles.cancelText}>Close</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  none: { position: 'absolute', width: 0, height: 0 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(56,58,51,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 20 },
  card: { width: '100%', maxWidth: 420, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 22 },
  cardTitle: { fontFamily: 'Georgia', fontSize: 22, color: C.ink, marginBottom: 6 },
  cardBody: { fontSize: 14, color: C.muted, lineHeight: 20, marginBottom: 14 },
  choice: { backgroundColor: C.greenTint, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 10 },
  choiceText: { fontSize: 15, fontWeight: '600', color: C.greenDeep },
  cancel: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { fontSize: 14, color: C.muted },

  page: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.cream, zIndex: 20 },
  h1: { fontFamily: 'Georgia', fontSize: 26, color: C.ink, marginBottom: 6 },
  sub: { fontSize: 14, color: C.muted, lineHeight: 20, marginBottom: 18 },
  report: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, marginBottom: 14 },
  fileName: { fontSize: 15, fontWeight: '700', color: C.greenDeep },
  label: { fontSize: 13, fontWeight: '600', color: C.muted, marginBottom: 6 },
  input: { backgroundColor: C.cream, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: C.ink, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.cream, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, marginBottom: 8, gap: 8 },
  rowName: { fontSize: 15, fontWeight: '600', color: C.ink },
  rowMeta: { fontSize: 12, color: C.muted, marginTop: 2 },
  valueInput: { width: 70, textAlign: 'right', backgroundColor: C.chip, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, fontSize: 15, color: C.ink },
  unit: { fontSize: 12, color: C.muted, minWidth: 34 },
  remove: { paddingHorizontal: 6, paddingVertical: 6 },
  removeText: { fontSize: 12, color: C.red },
  dupBox: { backgroundColor: '#F6EDDA', borderRadius: 10, padding: 12, marginBottom: 12 },
  dupTitle: { fontSize: 13, fontWeight: '700', color: '#9A6A12', marginBottom: 2 },
  dupBody: { fontSize: 13, color: '#6B4A0C', lineHeight: 18 },
  err: { fontSize: 13, color: C.red, marginTop: 8 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.cream },
  ghost: { paddingVertical: 14, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontSize: 15, color: C.muted, fontWeight: '600' },
  primary: { flex: 1, backgroundColor: C.greenDeep, borderRadius: 12, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
})
