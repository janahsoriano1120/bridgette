// lib/ocr.ts
// Reads lab result photos and PDFs through the read-document Edge Function.
// The Anthropic key lives in Supabase secrets, never in the app.

import * as FileSystem from 'expo-file-system/legacy'
import { Platform } from 'react-native'

// Reads a picked file as base64. On web, expo-file-system cannot read blob: URIs, so use fetch + FileReader.
async function readBase64(uri: string): Promise<{ data: string; type: string }> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob()
    const dataUrl: string = await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(blob)
    })
    return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), type: blob.type }
  }
  return { data: await FileSystem.readAsStringAsync(uri, { encoding: 'base64' }), type: '' }
}
import { supabase } from './supabase'
import { RecordType, asRecordType } from './recordTypes'

export type ExtractedLabValue = {
  test_name: string
  value: number
  unit: string
  reference_low: number | null
  reference_high: number | null
  is_flagged: boolean
  // Only set when the value belongs to an earlier date than the report date
  date?: string | null
}

// Scrambled report identifiers, used to tell exact duplicates apart
export type LabIds = {
  pid_hash: string | null
  accession_hash: string | null
  report_hash: string | null
  collected_at: string | null
  received_at: string | null
  released_at: string | null
}

export type OCRResult = {
  lab_facility: string
  record_date: string
  values: ExtractedLabValue[]
  ids: LabIds
  search_text: string
  file_hash: string | null
}

const today = () => new Date().toISOString().split('T')[0]

// Accepts YYYY-MM-DD or MM-DD-YYYY (or with slashes) and returns YYYY-MM-DD, or null
export function normalizeDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.trim()
  let m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  let y: number, mo: number, d: number
  if (m) {
    y = +m[1]; mo = +m[2]; d = +m[3]
  } else {
    m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
    if (!m) return null
    mo = +m[1]; d = +m[2]; y = +m[3]
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

// The Supabase client hides the real reason behind "non-2xx". Read it from the response body.
async function failReason(error: any, data: any, fallback: string): Promise<string> {
  if (data?.error) return String(data.error)
  const res = error?.context
  try {
    const status = res?.status
    const raw = await res?.text?.()
    let msg = raw
    try {
      const j = JSON.parse(raw)
      msg = j?.error ?? j?.message ?? j?.msg ?? raw
    } catch {}
    if (msg) return `${status ?? ''} ${String(msg).slice(0, 300)}`.trim()
  } catch {}
  return error?.message ?? fallback
}

async function callReader(body: { images?: any[]; documents?: any[] }): Promise<OCRResult> {
  const { data, error } = await supabase.functions.invoke('read-document', {
    body: { kind: 'lab', ...body },
  })

  if (error || data?.error) {
    const reason = await failReason(error, data, 'Lab reading failed')
    console.log('Lab reading error:', reason)
    throw new Error(reason)
  }

  const recordDate = normalizeDate(data.record_date) ?? today()
  const values: ExtractedLabValue[] = (Array.isArray(data.values) ? data.values : [])
    .map((v: any) => (v && typeof v.value === 'string' && v.value.trim() !== '' && !isNaN(Number(v.value)) ? { ...v, value: Number(v.value) } : v))
    .filter((v: any) => v && typeof v.test_name === 'string' && typeof v.value === 'number')
    .map((v: any) => ({ ...v, date: normalizeDate(v.date) }))

  console.log(`Lab reading OK: ${values.length} values from ${data.lab_facility} on ${recordDate}`)

  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const ids: LabIds = {
    pid_hash: s(data.ids?.pid_hash),
    accession_hash: s(data.ids?.accession_hash),
    report_hash: s(data.ids?.report_hash),
    collected_at: s(data.ids?.collected_at),
    received_at: s(data.ids?.received_at),
    released_at: s(data.ids?.released_at),
  }
  const search_text = typeof data.search_text === 'string' ? data.search_text : ''

  const file_hash = s(data.file_hash)

  return { lab_facility: data.lab_facility || 'Unknown', record_date: recordDate, values, ids, search_text, file_hash }
}

export async function extractLabValues(imageUris: string[]): Promise<OCRResult> {
  const images = []
  for (const uri of imageUris) {
    const { data, type } = await readBase64(uri)
    const media_type = type === 'image/png' || uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
    images.push({ media_type, data })
  }
  return callReader({ images })
}

export async function extractLabValuesFromPdf(pdfUri: string): Promise<OCRResult> {
  const { data } = await readBase64(pdfUri)
  return callReader({ documents: [{ media_type: 'application/pdf', data }] })
}

// ---------- Any kind of medical document ----------

export type Medication = {
  name: string
  dosage: string | null
  instructions: string | null
}

export type RecordResult = {
  record_type: RecordType
  title: string
  facility: string | null
  provider_name: string | null
  record_date: string
  summary: string | null
  medications: Medication[]
  values: ExtractedLabValue[]
}

async function callRecordReader(body: { images?: any[]; documents?: any[] }): Promise<RecordResult> {
  const { data, error } = await supabase.functions.invoke('read-document', {
    body: { kind: 'record', ...body },
  })

  if (error || data?.error) {
    const reason = await failReason(error, data, 'Reading failed')
    console.log('Record reading error:', reason)
    throw new Error(reason)
  }

  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

  const values: ExtractedLabValue[] = (Array.isArray(data.values) ? data.values : [])
    .map((v: any) => (v && typeof v.value === 'string' && v.value.trim() !== '' && !isNaN(Number(v.value)) ? { ...v, value: Number(v.value) } : v))
    .filter((v: any) => v && typeof v.test_name === 'string' && typeof v.value === 'number')
    .map((v: any) => ({ ...v, date: normalizeDate(v.date) }))

  const medications: Medication[] = (Array.isArray(data.medications) ? data.medications : [])
    .filter((m: any) => m && typeof m.name === 'string' && m.name.trim())
    .map((m: any) => ({ name: m.name.trim(), dosage: str(m.dosage), instructions: str(m.instructions) }))

  const type = values.length > 0 && !data.record_type ? 'lab' : asRecordType(data.record_type)

  return {
    record_type: type,
    title: str(data.title) ?? 'Medical document',
    facility: str(data.facility),
    provider_name: str(data.provider_name),
    record_date: normalizeDate(data.record_date) ?? today(),
    summary: str(data.summary),
    medications,
    values,
  }
}

export async function readRecordImages(imageUris: string[]): Promise<RecordResult> {
  const images = []
  for (const uri of imageUris) {
    const { data, type } = await readBase64(uri)
    const media_type = type === 'image/png' || uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
    images.push({ media_type, data })
  }
  return callRecordReader({ images })
}

export async function readRecordPdf(pdfUri: string): Promise<RecordResult> {
  const { data } = await readBase64(pdfUri)
  return callRecordReader({ documents: [{ media_type: 'application/pdf', data }] })
}
