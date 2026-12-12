import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useAuthStore } from './authStore'
import { PlanId, SANDBOX_ENABLED, normalizePlan } from '../lib/plans'

const KEY = 'bridgette.plan_sandbox'

type PlanStore = {
  override: PlanId | null // null = use the real plan
  ready: boolean
  setOverride: (p: PlanId | null) => void
  load: () => Promise<void>
}

export const usePlanStore = create<PlanStore>((set) => ({
  override: null,
  ready: false,
  setOverride: (p) => {
    set({ override: p })
    try { if (p) AsyncStorage.setItem(KEY, p); else AsyncStorage.removeItem(KEY) } catch {}
  },
  load: async () => {
    try {
      const v = await AsyncStorage.getItem(KEY)
      if (v) set({ override: normalizePlan(v), ready: true })
      else set({ ready: true })
    } catch { set({ ready: true }) }
  },
}))

// Loads the saved sandbox choice once, the first time any screen asks for the plan
let started = false
function startOnce() {
  if (started) return
  started = true
  usePlanStore.getState().load()
}

// The plan this account really has
export function useRealPlan(): PlanId {
  const profile = useAuthStore((s) => s.profile) as any
  return normalizePlan(profile?.subscription_tier || profile?.plan)
}

// The plan the app should act on: the sandbox choice if one is set, else the real plan
export function usePlan(): PlanId {
  startOnce()
  const real = useRealPlan()
  const override = usePlanStore((s) => s.override)
  return SANDBOX_ENABLED && override ? override : real
}
