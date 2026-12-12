import { create } from 'zustand'
import { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

type Profile = {
  id: string
  role: 'patient' | 'provider'
  full_name: string | null
  subscription_tier: string
  specialty: string | null
  clinic: string | null
  prc_number: string | null
  date_of_birth: string | null
  sex_assigned_at_birth: 'male' | 'female' | null
  last_doctor_visit: string | null
  onboarding_completion_percent: number | null
  has_regular_doctor: boolean | null
  has_caregiver: boolean | null
  er_history: boolean | null
  based_abroad: boolean | null
  terms_accepted_at: string | null
  privacy_accepted_at: string | null
  onboarding_completed_at: string | null
}

type AuthStore = {
  session: Session | null
  profile: Profile | null
  loading: boolean
  setSession: (session: Session | null) => void
  fetchProfile: (userId: string) => Promise<void>
  signOut: () => Promise<void>
}

export const useAuthStore = create<AuthStore>((set) => ({
  session: null,
  profile: null,
  loading: true,

  setSession: (session) => set({ session }),

  fetchProfile: async (userId: string) => {
    try {
      if (!userId || userId === 'undefined') {
        console.log('fetchProfile called with invalid userId:', userId)
        set({ loading: false })
        return
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (data) {
        console.log('Profile loaded:', data.full_name, data.role)
        set({ profile: data, loading: false })
      } else {
        console.log('Profile fetch error:', error)
        set({ profile: null, loading: false })
      }
    } catch (e) {
      console.log('Profile fetch exception:', e)
      set({ loading: false })
    }
  },

  signOut: async () => {
    await supabase.auth.signOut()
    set({ session: null, profile: null })
  },
}))