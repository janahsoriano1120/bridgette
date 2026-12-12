// lib/extractConsultationInfo.ts
// Reads consultation document photos through the read-document Edge Function.
// The Anthropic key lives in Supabase secrets, never in the app.

import { supabase } from './supabase'

export type ExtractedConsultationInfo = {
  diagnosis: string | null
  visit_date: string | null
  doctor_name: string | null
  doctor_specialty: string | null
  facility_name: string | null
  visit_type: 'Clinic' | 'Hospital' | 'Teleconsult' | null
  medications_prescribed: string | null
  referred_to: string | null
  is_emergency: boolean
}

const EMPTY: ExtractedConsultationInfo = {
  diagnosis: null,
  visit_date: null,
  doctor_name: null,
  doctor_specialty: null,
  facility_name: null,
  visit_type: null,
  medications_prescribed: null,
  referred_to: null,
  is_emergency: false,
}

async function uriToBase64(uri: string): Promise<{ data: string; media_type: string }> {
  const response = await fetch(uri)
  const blob = await response.blob()
  const media_type = blob.type || 'image/jpeg'
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
  return { data, media_type }
}

export async function extractConsultationInfo(imageUris: string[]): Promise<ExtractedConsultationInfo> {
  try {
    const images = await Promise.all(imageUris.map(uriToBase64))

    const { data, error } = await supabase.functions.invoke('read-document', {
      body: { kind: 'consultation', images },
    })

    if (error || data?.error) {
      console.log('Consultation reading error:', error?.message ?? data?.error)
      return EMPTY
    }

    return { ...EMPTY, ...data }
  } catch (e) {
    console.log('Consultation reading failed:', e)
    return EMPTY
  }
}
