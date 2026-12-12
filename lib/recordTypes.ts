// lib/recordTypes.ts
// The kinds of documents a patient can keep in Medical Records.

export type RecordType =
  | 'lab'
  | 'prescription'
  | 'imaging'
  | 'discharge'
  | 'consultation'
  | 'vaccination'
  | 'other'

export const RECORD_TYPES: RecordType[] = [
  'lab',
  'prescription',
  'imaging',
  'discharge',
  'consultation',
  'vaccination',
  'other',
]

export const TYPE_META: Record<RecordType, { label: string; plural: string; icon: 'lab' | 'medication' | 'photo' | 'record' | 'doctor' | 'notes' }> = {
  lab: { label: 'Lab result', plural: 'Labs', icon: 'lab' },
  prescription: { label: 'Prescription', plural: 'Prescriptions', icon: 'medication' },
  imaging: { label: 'Imaging', plural: 'Imaging', icon: 'photo' },
  discharge: { label: 'Discharge summary', plural: 'Discharge', icon: 'record' },
  consultation: { label: 'Consultation', plural: 'Consults', icon: 'doctor' },
  vaccination: { label: 'Vaccination', plural: 'Vaccines', icon: 'notes' },
  other: { label: 'Other', plural: 'Other', icon: 'record' },
}

export function asRecordType(raw: unknown): RecordType {
  return RECORD_TYPES.includes(raw as RecordType) ? (raw as RecordType) : 'other'
}
