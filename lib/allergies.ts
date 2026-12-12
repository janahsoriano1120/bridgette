import { supabase } from './supabase'
import type { Label } from './labelReader'
import { allergenGroups } from './labelReader'

// The common allergen groups. `key` matches the group names used by allergenGroups().
export const COMMON_ALLERGENS: { key: string; label: string }[] = [
  { key: 'milk', label: 'Milk' },
  { key: 'egg', label: 'Egg' },
  { key: 'soy', label: 'Soy' },
  { key: 'wheat', label: 'Wheat or gluten' },
  { key: 'peanuts', label: 'Peanuts' },
  { key: 'tree nuts', label: 'Tree nuts' },
  { key: 'fish', label: 'Fish' },
  { key: 'shellfish', label: 'Shellfish' },
  { key: 'sesame', label: 'Sesame' },
]

export const COMMON_MEDS: { key: string; label: string }[] = [
  { key: 'penicillin', label: 'Penicillin' },
  { key: 'amoxicillin', label: 'Amoxicillin' },
  { key: 'sulfa drugs', label: 'Sulfa drugs' },
  { key: 'aspirin', label: 'Aspirin' },
  { key: 'ibuprofen', label: 'Ibuprofen' },
  { key: 'mefenamic acid', label: 'Mefenamic acid' },
  { key: 'cephalosporins', label: 'Cephalosporins' },
  { key: 'local anesthetic', label: 'Local anesthetic' },
]

export async function loadMedAllergies(userId: string): Promise<string[]> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  const a = (data as any)?.settings?.med_allergies
  return Array.isArray(a) ? a.filter((x: any) => typeof x === 'string') : []
}

export async function saveMedAllergies(userId: string, list: string[]): Promise<string | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  const current = ((data as any)?.settings || {}) as Record<string, any>
  const { error } = await supabase.from('profiles').update({ settings: { ...current, med_allergies: list } }).eq('id', userId)
  return error ? (error.message || 'unknown error') : null
}

export async function loadAllergies(userId: string): Promise<string[]> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  const a = (data as any)?.settings?.allergies
  return Array.isArray(a) ? a.filter((x: any) => typeof x === 'string') : []
}

export async function saveAllergies(userId: string, list: string[]): Promise<string | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  const current = ((data as any)?.settings || {}) as Record<string, any>
  const { error } = await supabase.from('profiles').update({ settings: { ...current, allergies: list } }).eq('id', userId)
  return error ? (error.message || 'unknown error') : null
}

function nameOf(key: string) {
  return COMMON_ALLERGENS.find((c) => c.key === key)?.label.toLowerCase() || key
}

// Which of the person's own listed allergies show up on this label.
export function allergyMatches(l: Label, mine: string[]): string[] {
  if (!mine.length) return []
  const found = new Set(allergenGroups(l))
  const text = [...l.ingredients, ...l.contains_statement].join(' ; ').toLowerCase()
  const out: string[] = []
  for (const a of mine) {
    const k = a.toLowerCase()
    const isCommon = COMMON_ALLERGENS.some((c) => c.key === k)
    if (isCommon ? found.has(k) : text.includes(k)) out.push(nameOf(k))
  }
  return out
}
