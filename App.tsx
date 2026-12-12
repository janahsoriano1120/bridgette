import { useEffect, useState } from 'react'
import { View, ActivityIndicator, Platform } from 'react-native'
import { useFonts } from 'expo-font'
import { supabase } from './lib/supabase'
import { useAuthStore } from './store/authStore'
import LoginScreen from './app/auth/login'
import OnboardingFlow from './app/patient/onboarding'
import PatientHome from './app/patient/home'
import ProviderDashboard from './app/provider/dashboard'

// On the web beta, the patient app renders exactly like the phone version,
// inside a phone-width column centered on the page. Providers get the full width.
function WebFrame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  if (Platform.OS !== 'web') return <>{children}</>
  if (wide) return <View style={{ flex: 1, height: '100vh' as any }}>{children}</View>
  return (
    <View style={{ flex: 1, height: '100vh' as any, backgroundColor: '#E9E4D8', alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 430, backgroundColor: '#F5F2EC', overflow: 'hidden' } as any}>{children}</View>
    </View>
  )
}

export default function App() {
  return <Root />
}

function Root() {
  const setSession = useAuthStore((state) => state.setSession)
  const fetchProfile = useAuthStore((state) => state.fetchProfile)
  const session = useAuthStore((state) => state.session)
  const profile = useAuthStore((state) => state.profile)
  const [loading, setLoading] = useState(true)

  const [fontsLoaded] = useFonts({
    'DMSans-Regular': require('./assets/fonts/DMSans_18pt-Regular.ttf'),
    'DMSans-Medium': require('./assets/fonts/DMSans_18pt-Medium.ttf'),
    'DMSans-Bold': require('./assets/fonts/DMSans_18pt-Bold.ttf'),
    'DMSans-Italic': require('./assets/fonts/DMSans_18pt-Italic.ttf'),
    'DMSerifDisplay-Regular': require('./assets/fonts/DMSerifDisplay-Regular.ttf'),
    'DMSerifDisplay-Italic': require('./assets/fonts/DMSerifDisplay-Italic.ttf'),
  })

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        setSession(data.session)
        await fetchProfile(data.session.user.id)
      }
      setLoading(false)
    })

    const { data } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session) {
        setSession(session)
        await fetchProfile(session.user.id)
      } else {
        setSession(null)
      }
    })

    return () => data.subscription.unsubscribe()
  }, [])

  if (loading || !fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FAF8F4' }}>
        <ActivityIndicator size="large" color="#C8524A" />
      </View>
    )
  }

  if (!session) {
    return <WebFrame><LoginScreen /></WebFrame>
  }

  if (profile?.role === 'provider') {
    return <WebFrame wide><ProviderDashboard /></WebFrame>
  }

  if (!profile?.onboarding_completed_at) {
    return <WebFrame><OnboardingFlow /></WebFrame>
  }

  return <WebFrame><PatientHome /></WebFrame>
}