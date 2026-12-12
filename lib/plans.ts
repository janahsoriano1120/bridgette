// One place that says what each plan includes. Everything in the app asks
// hasFeature(plan, key) instead of checking plan names on its own.

// Turn the plan sandbox (the switcher in Settings) off before public launch.
export const SANDBOX_ENABLED = true

export type PlanId = 'free' | 'basic' | 'premium' | 'couple' | 'family'

export const PLAN_ORDER: PlanId[] = ['free', 'basic', 'premium', 'couple', 'family']

export const PLAN_INFO: Record<PlanId, { label: string; price: string; blurb: string }> = {
  free: { label: 'Free', price: 'P0', blurb: 'Basic features and share links. No AI.' },
  basic: { label: 'Basic', price: 'P99/mo', blurb: 'Unlimited logging and daily, weekly and monthly AI summaries.' },
  premium: { label: 'Premium', price: 'P299/mo', blurb: 'Everything in Basic plus per-meal AI analysis and the longevity tip.' },
  couple: { label: 'Couple', price: 'P499/mo', blurb: '2 linked Premium accounts, each private.' },
  family: { label: 'Family', price: 'P999/mo', blurb: 'Up to 5 Philippine members, each with Premium and a private record.' },
}

// Premium and everything above it
const PREMIUM_UP: PlanId[] = ['premium', 'couple', 'family']
const PAID: PlanId[] = ['basic', 'premium', 'couple', 'family']

export type FeatureKey =
  | 'logging'
  | 'share_link'
  | 'unlimited_logging'
  | 'live_connection'
  | 'caregivers'
  | 'ai_summaries'
  | 'per_food_ai'
  | 'longevity_tip'
  | 'screening_reminders'
  | 'adherence_nudge'
  | 'couple_link'
  | 'family_members'

export type Feature = {
  key: FeatureKey
  label: string
  note?: string
  plans: PlanId[] // plans that include it
  built: boolean // false = defined here but not enforced or built in the app yet
}

export const FEATURES: Feature[] = [
  { key: 'logging', label: 'Log food, sleep and workouts', plans: PLAN_ORDER, built: true },
  { key: 'share_link', label: 'Share link with any doctor', note: 'Point-in-time, the doctor can write back into the note.', plans: PLAN_ORDER, built: true },
  { key: 'unlimited_logging', label: 'Unlimited logging', plans: PAID, built: false },
  { key: 'live_connection', label: 'Live connection with a doctor', note: 'Ongoing, two-way. Paid plans only.', plans: PAID, built: false },
  { key: 'caregivers', label: 'Add caregivers', note: 'P99/mo add-on each, Basic and up.', plans: PAID, built: true },
  { key: 'ai_summaries', label: 'Daily, weekly and monthly AI summaries', plans: PAID, built: true },
  { key: 'per_food_ai', label: 'Per-meal AI analysis', note: 'Up to 20 meals a day.', plans: PREMIUM_UP, built: true },
  { key: 'longevity_tip', label: 'Personalized longevity tip', note: 'Refreshed weekly.', plans: PREMIUM_UP, built: false },
  { key: 'screening_reminders', label: 'Screening reminders', plans: PREMIUM_UP, built: false },
  { key: 'adherence_nudge', label: 'Adherence Nudge', note: 'Needs a live doctor connection.', plans: PREMIUM_UP, built: false },
  { key: 'couple_link', label: 'Linked partner account', plans: ['couple'], built: false },
  { key: 'family_members', label: 'Up to 5 family members', plans: ['family'], built: false },
]

export const PER_FOOD_DAILY_CAP = 20

export function normalizePlan(raw: unknown): PlanId {
  const v = String(raw || 'free').toLowerCase()
  return (PLAN_ORDER as string[]).includes(v) ? (v as PlanId) : 'free'
}

export function hasFeature(plan: PlanId, key: FeatureKey): boolean {
  const f = FEATURES.find((x) => x.key === key)
  return !!f && f.plans.includes(plan)
}

// The cheapest plan that includes a feature, for "Upgrade to ..." messages
export function planFor(key: FeatureKey): PlanId {
  const f = FEATURES.find((x) => x.key === key)
  return f ? PLAN_ORDER.find((p) => f.plans.includes(p)) || 'premium' : 'premium'
}
