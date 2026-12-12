// Label Reader helpers: call the label-reader Edge Function, and do all the label math here
// so the numbers are exact. The AI only reads what is printed, it never calculates or judges.

import { supabase } from './supabase'

export type PhotoRole = 'front' | 'nutrition' | 'ingredients'
export type Photo = { role: PhotoRole; data: string; media_type: string }

export type Label = {
  product_name: string | null
  same_product: boolean
  nutrition_readable: boolean
  ingredients_readable: boolean
  typical_use?: 'single_sitting' | 'spread_over_time' | null
  serving_size_text: string | null
  serving_pieces: number | null
  serving_piece_word: string | null
  servings_per_container: number | null
  servings_is_approximate: boolean
  reference_basis: string | null
  per_serving: {
    calories: number | null
    total_fat_g: number | null
    saturated_fat_g: number | null
    trans_fat_g: number | null
    cholesterol_mg: number | null
    sodium_mg: number | null
    total_carbohydrate_g: number | null
    dietary_fiber_g: number | null
    total_sugars_g: number | null
    added_sugars_g: number | null
    protein_g: number | null
  }
  ingredients: string[]
  contains_statement: string[]
}

export type ScanResult = { label: Label; used: number; limit: number; remaining: number; premium: boolean; counted: boolean }
export class ScanError extends Error {
  code: string
  used?: number
  limit?: number
  premium?: boolean
  constructor(message: string, code: string, extra?: { used?: number; limit?: number; premium?: boolean }) {
    super(message)
    this.code = code
    Object.assign(this, extra)
  }
}

export async function scanLabel(photos: Photo[]): Promise<ScanResult> {
  const { data, error } = await supabase.functions.invoke('label-reader', { body: { images: photos } })
  if (error) {
    // The function sends its message in the response body, read it when we can.
    let body: any = null
    try { body = await (error as any).context?.json?.() } catch (e) {}
    throw new ScanError(body?.error || 'Could not read the label. Please try again.', body?.code || 'unknown', body)
  }
  return data as ScanResult
}

// Reference amounts from published general guidance for adults.
// WHO: free sugars under 10% of energy, about 25 g (6 teaspoons) is the 5% level.
// WHO: sodium under 2,000 mg a day. WHO: saturated fat under 10% of energy.
// 2,000 calories is the standard reference diet.
export const REF = { sugarG: 25, sodiumMg: 2000, satFatG: 22, kcal: 2000 }
export const TSP_G = 4

const round1 = (n: number) => Math.round(n * 10) / 10
const pct = (n: number, of: number) => Math.round((n / of) * 100)

export type PackLine = { key: string; label: string; amount: string; sub?: string }

export function wholePack(l: Label, servings: number): PackLine[] {
  const p = l.per_serving
  const out: PackLine[] = []
  const sugarG = p.added_sugars_g ?? p.total_sugars_g
  if (sugarG !== null && sugarG !== undefined) {
    const total = sugarG * servings
    const tsp = total / TSP_G
    out.push({
      key: 'sugar',
      label: p.added_sugars_g !== null ? 'Added sugar' : 'Sugars on the label',
      amount: `${round1(total)} g, about ${round1(tsp)} teaspoon${round1(tsp) === 1 ? '' : 's'}`,
      sub: `${pct(total, REF.sugarG)}% of the WHO suggested limit for adults (about ${REF.sugarG} g, 6 teaspoons, a day)`,
    })
  }
  if (p.sodium_mg !== null) {
    const total = p.sodium_mg * servings
    out.push({ key: 'sodium', label: 'Sodium', amount: `${Math.round(total).toLocaleString()} mg`, sub: `${pct(total, REF.sodiumMg)}% of the WHO suggested limit (under ${REF.sodiumMg.toLocaleString()} mg a day)` })
  }
  if (p.saturated_fat_g !== null) {
    const total = p.saturated_fat_g * servings
    out.push({ key: 'satfat', label: 'Saturated fat', amount: `${round1(total)} g`, sub: `${pct(total, REF.satFatG)}% of the WHO suggested limit (under 10% of calories, about ${REF.satFatG} g on a 2,000 calorie diet)` })
  }
  if (p.calories !== null) {
    const total = p.calories * servings
    out.push({ key: 'kcal', label: 'Calories', amount: `${Math.round(total).toLocaleString()}`, sub: `${pct(total, REF.kcal)}% of the standard 2,000 calorie reference` })
  }
  if (p.protein_g !== null) out.push({ key: 'protein', label: 'Protein', amount: `${round1(p.protein_g * servings)} g` })
  return out
}

export type PortionRow = { label: string; sugarG: number; tsp: number }
// Only possible when the serving is counted in pieces (for example 3 cookies) and sugar is on the label.
export function portionView(l: Label): PortionRow[] | null {
  const n = l.serving_pieces
  const sugar = l.per_serving.added_sugars_g ?? l.per_serving.total_sugars_g
  if (!n || n < 2 || sugar === null || sugar === undefined) return null
  const word = l.serving_piece_word || 'pieces'
  const one = word.replace(/s$/i, '')
  const rows: PortionRow[] = []
  for (const k of [1, 2]) {
    if (k < n) rows.push({ label: `${k} ${k === 1 ? one : word}`, sugarG: round1((sugar / n) * k), tsp: round1((sugar / n) * k / TSP_G) })
  }
  rows.push({ label: `${n} ${word} (1 serving)`, sugarG: round1(sugar), tsp: round1(sugar / TSP_G) })
  return rows
}

// Allergen groups found from the ingredient text, even when the label has no Contains line.
const GROUPS: [string, RegExp][] = [
  ['wheat', /\b(wheats?|flours?|gluten|semolina|durum)\b/i],
  ['soy', /\b(soy|soya|soybeans?|lecithin)\b/i],
  ['milk', /\b(milk|whey|casein|caseinate|lactose|butter|cream|cheese|yogurt)\b/i],
  ['egg', /\b(eggs?|albumen|albumin|mayonnaise)\b/i],
  ['fish', /\b(fish|tuna|sardine|salmon|anchovy|bangus|tilapia|mackerel)\b/i],
  ['shellfish', /\b(shrimp|prawn|crab|lobster|shellfish|krill|squid|oyster|clam|mussel)\b/i],
  ['peanuts', /\b(peanuts?|groundnuts?)\b/i],
  ['tree nuts', /\b(almonds?|cashews?|walnuts?|hazelnuts?|pecans?|pistachios?|macadamias?)\b/i],
  ['sesame', /\bsesame( seeds?)?\b/i],
]
export function allergenGroups(l: Label) {
  const text = [...l.ingredients, ...l.contains_statement].join(' ; ')
  return GROUPS.filter(([, re]) => re.test(text)).map(([g]) => g)
}


// Which amount to show first. Spreads, sauces and oils are used a little at a time, so we start
// at 1 serving. Snacks, cans and noodles are often finished in one go, so we start at the whole pack.
export function defaultServings(l: Label): number {
  const pack = Math.max(1, Math.round(l.servings_per_container || 1))
  if (l.typical_use === 'spread_over_time') return 1
  if (l.typical_use === 'single_sitting') return pack
  return pack > 6 ? 1 : pack
}

export type Tile = { key: string; label: string; big: string; small?: string; pct: number; over: boolean; perPct: number; limit: string }

export function tiles(l: Label, servings: number): Tile[] {
  const p = l.per_serving
  const out: Tile[] = []
  const sugar = p.added_sugars_g ?? p.total_sugars_g
  if (sugar !== null && sugar !== undefined) {
    const g = sugar * servings
    const tsp = round1(g / TSP_G)
    const x = pct(g, REF.sugarG)
    out.push({ key: 'sugar', label: p.added_sugars_g !== null ? 'Added sugar' : 'Sugar', big: `${tsp} tsp`, small: `${round1(g)} g`, pct: x, over: x > 100, perPct: (sugar / REF.sugarG) * 100, limit: 'about 6 tsp (25 g)' })
  }
  if (p.sodium_mg !== null) {
    const mg = p.sodium_mg * servings
    const x = pct(mg, REF.sodiumMg)
    out.push({ key: 'sodium', label: 'Sodium (salt)', big: `${Math.round(mg).toLocaleString()} mg`, pct: x, over: x > 100, perPct: (p.sodium_mg / REF.sodiumMg) * 100, limit: '2,000 mg' })
  }
  if (p.saturated_fat_g !== null) {
    const g = p.saturated_fat_g * servings
    const x = pct(g, REF.satFatG)
    out.push({ key: 'satfat', label: 'Saturated fat', big: `${round1(g)} g`, pct: x, over: x > 100, perPct: (p.saturated_fat_g / REF.satFatG) * 100, limit: 'about 22 g' })
  }
  if (p.calories !== null) {
    const k = p.calories * servings
    const x = pct(k, REF.kcal)
    out.push({ key: 'kcal', label: 'Calories', big: `${Math.round(k).toLocaleString()}`, pct: x, over: x > 100, perPct: (p.calories / REF.kcal) * 100, limit: '2,000' })
  }
  return out
}


// How many servings it takes to use up the WHO daily limit, stated as plain math.
export function servingsToLimit(perPct: number, limit?: string): string {
  const lim = limit ? ` of ${limit}` : ''
  if (perPct >= 100) return `One serving is already over the WHO daily limit${lim}.`
  const n = 100 / perPct
  const shown = n < 3 ? round1(n) : Math.round(n)
  return `About ${shown} servings use up the WHO daily limit${lim}.`
}
