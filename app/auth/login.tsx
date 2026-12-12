import { Asset } from 'expo-asset'
import { useState, useRef, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  Alert,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  ImageBackground,
  Share,
} from 'react-native'
import Animated, {
  FadeIn,
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  cancelAnimation,
  runOnJS,
  Easing,
} from 'react-native-reanimated'
import { Dna, Stethoscope } from 'lucide-react-native'
import Svg, { Line, Circle } from 'react-native-svg'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import ScreenBackground from '../../components/ScreenBackground'
import Icon from '../../components/Icon'

type Mode = 'select' | 'patient-login' | 'provider-login' | 'provider-signup'

const SPECIALTIES = [
  'Family Medicine',
  'Internal Medicine',
  'Cardiology',
  'Endocrinology',
  'Obstetrics & Gynecology',
  'Dermatology',
  'Ophthalmology',
  'Nutritionist',
  'Physical Therapist',
  'Dentist',
  'Personal Trainer',
  'Other',
]

const EMAIL_DOMAINS = ['@gmail.com', '@yahoo.com', '@icloud.com']

const NON_CLINICAL_SPECIALTIES = ['Personal Trainer', 'Nutritionist', 'Other']

const DOCTOR_COLOR = '#bf5b13'
const SUPPORT_COLOR = '#5C7340'

const CARE_TEAM_NODES = [
  { label: 'GP', angle: -135, image: require('../../assets/gp-logo.png'), color: DOCTOR_COLOR },
  { label: 'OB', angle: -90, image: require('../../assets/ob-logo.png'), color: DOCTOR_COLOR },
  { label: 'Derma', angle: -45, image: require('../../assets/derma-logo.png'), color: DOCTOR_COLOR },
  { label: 'Endo', angle: 0, image: require('../../assets/endo-logo.png'), color: DOCTOR_COLOR },
  { label: 'PT', angle: 45, image: require('../../assets/PT-logo.png'), color: SUPPORT_COLOR },
  { label: 'Coach', angle: 90, image: require('../../assets/coach-logo.png'), color: SUPPORT_COLOR },
  { label: 'Child', angle: 135, image: require('../../assets/Child-logo.png'), color: SUPPORT_COLOR },
  { label: 'Family', angle: 180, image: require('../../assets/family-logo.png'), color: SUPPORT_COLOR },
]

const SHOWCASE_HEIGHT = 220
const SHOWCASE_GAP = 14

// Wheel card sizing — the 8-node ring, scaled down to fit as one card in the strip
const WHEEL_SIZE = 200
const WHEEL_CENTER = WHEEL_SIZE / 2
const WHEEL_NODE_RADIUS = 62
const WHEEL_NODE_SIZE = { width: 38, height: 38 }
const WHEEL_RING_RADIUS = WHEEL_NODE_RADIUS + WHEEL_NODE_SIZE.width / 2 + 6
const WHEEL_CARD_WIDTH = 232

function computeOffset(radius: number, size: { width: number; height: number }, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  return {
    translateX: Math.round(radius * Math.cos(rad) - size.width / 2),
    translateY: Math.round(radius * Math.sin(rad) - size.height / 2),
  }
}

function computeCenter(center: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  return {
    x: center + radius * Math.cos(rad),
    y: center + radius * Math.sin(rad),
  }
}

function assetInfo(asset: any): { width?: number; height?: number } {
  try {
    if ((Image as any).resolveAssetSource) return (Image as any).resolveAssetSource(asset) || {}
    const a = Asset.fromModule(asset)
    return { width: a.width || undefined, height: a.height || undefined }
  } catch (e) { return {} }
}

const IMAGE_CARDS = [
  require('../../assets/bridgette-card-medical-history.png'),
  require('../../assets/bridgette-card-lab-trends.png'),
  require('../../assets/bridgette-card-vault.png'),
  require('../../assets/bridgette-card-ofw-chat.png'),
  require('../../assets/bridgette-card-food-log.png'),
  require('../../assets/bridgette-card-daily-summary.png'),
].map((asset) => {
  const info = assetInfo(asset)
  const width = info.width && info.height ? (SHOWCASE_HEIGHT / info.height) * info.width : SHOWCASE_HEIGHT
  return { type: 'image' as const, asset, width }
})

// Wheel card inserted third, roughly where "Care Team" sat in the original composite
const SHOWCASE_ITEMS = [
  IMAGE_CARDS[0],
  IMAGE_CARDS[1],
  IMAGE_CARDS[2],
  IMAGE_CARDS[3],
  IMAGE_CARDS[4],
  IMAGE_CARDS[5],
]

const SHOWCASE_SET_WIDTH = SHOWCASE_ITEMS.reduce((sum, item) => sum + item.width + SHOWCASE_GAP, 0)

const PROVIDER_CARDS = [
  require('../../assets/bridgette-provider-your-patients.png'),
  require('../../assets/bridgette-provider-health-story.png'),
  require('../../assets/bridgette-provider-patient-history.png'),
  require('../../assets/bridgette-provider-scribe-transcription.png'),
  require('../../assets/bridgette-provider-scribe-soap-note.png'),
  require('../../assets/bridgette-provider-scribe-action-items.png'),
  require('../../assets/bridgette-provider-send-notes.png'),
  require('../../assets/bridgette-provider-lab-trends-meals.png'),
  require('../../assets/bridgette-provider-care-timeline.png'),
  require('../../assets/bridgette-provider-youre-a-patient-too.png'),
].map((asset) => {
  const info = assetInfo(asset)
  const width = info.width && info.height ? (SHOWCASE_HEIGHT / info.height) * info.width : SHOWCASE_HEIGHT
  return { asset, width }
})

const PROVIDER_SET_WIDTH = PROVIDER_CARDS.reduce((sum, c) => sum + c.width + SHOWCASE_GAP, 0)

function WheelCard() {
  return (
    <View style={styles.wheelCard}>
      <View style={styles.wheelInner}>
        <Svg width={WHEEL_SIZE} height={WHEEL_SIZE} style={styles.wheelLines}>
          <Circle
            cx={WHEEL_CENTER}
            cy={WHEEL_CENTER}
            r={WHEEL_RING_RADIUS}
            stroke="#D9CFC0"
            strokeWidth={1}
            fill="none"
          />
          {CARE_TEAM_NODES.map((node) => {
            const point = computeCenter(WHEEL_CENTER, WHEEL_NODE_RADIUS, node.angle)
            return (
              <Line
                key={node.label}
                x1={WHEEL_CENTER}
                y1={WHEEL_CENTER}
                x2={point.x}
                y2={point.y}
                stroke="#D9CFC0"
                strokeWidth={1}
              />
            )
          })}
        </Svg>
        {CARE_TEAM_NODES.map((node) => {
          const offset = computeOffset(WHEEL_NODE_RADIUS, WHEEL_NODE_SIZE, node.angle)
          return (
            <View
              key={node.label}
              style={[
                styles.wheelNode,
                { transform: [{ translateX: offset.translateX }, { translateY: offset.translateY }] },
              ]}
            >
              <Image source={node.image} style={styles.wheelNodeImage} resizeMode="contain" />
            </View>
          )
        })}
        <View style={styles.wheelHub}>
          <Image source={require('../../assets/standalone-logo.png')} style={styles.wheelHubLogo} resizeMode="contain" />
        </View>
      </View>
    </View>
  )
}

function StaticShowcase() {
  const scrollRef = useRef<ScrollView>(null)
  const offset = useRef(0)

  function page(direction: number) {
    const next = Math.max(0, Math.min(SHOWCASE_SET_WIDTH, offset.current + direction * 240))
    offset.current = next
    scrollRef.current?.scrollTo({ x: next, animated: true })
  }

  return (
    <View style={styles.showcaseWrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.showcaseScroll}
        onScrollEndDrag={(e) => { offset.current = e.nativeEvent.contentOffset.x }}
        onMomentumScrollEnd={(e) => { offset.current = e.nativeEvent.contentOffset.x }}
      >
        <View style={styles.showcaseTrack}>
          {SHOWCASE_ITEMS.map((item, i) =>
            item.type === 'wheel' ? (
              <View key={i} style={{ marginRight: SHOWCASE_GAP }}>
                <WheelCard />
              </View>
            ) : (
              <Image
                key={i}
                source={item.asset}
                style={[styles.showcaseImage, { width: item.width, marginRight: SHOWCASE_GAP }]}
                resizeMode="contain"
              />
            )
          )}
        </View>
      </ScrollView>

      <Pressable
        style={({ pressed }) => [styles.navBtn, styles.navBtnLeft, pressed && styles.navBtnPressed]}
        onPress={() => page(-1)}
        hitSlop={8}
      >
        <Text style={styles.navBtnText}>‹</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.navBtn, styles.navBtnRight, pressed && styles.navBtnPressed]}
        onPress={() => page(1)}
        hitSlop={8}
      >
        <Text style={styles.navBtnText}>›</Text>
      </Pressable>
    </View>
  )
}

function ProviderShowcase() {
  const scrollRef = useRef<ScrollView>(null)
  const offset = useRef(0)

  function page(direction: number) {
    const next = Math.max(0, Math.min(PROVIDER_SET_WIDTH, offset.current + direction * 240))
    offset.current = next
    scrollRef.current?.scrollTo({ x: next, animated: true })
  }

  return (
    <View style={styles.showcaseWrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.showcaseScroll}
        onScrollEndDrag={(e) => { offset.current = e.nativeEvent.contentOffset.x }}
        onMomentumScrollEnd={(e) => { offset.current = e.nativeEvent.contentOffset.x }}
      >
        <View style={styles.showcaseTrack}>
          {PROVIDER_CARDS.map((card, i) => (
            <Image
              key={i}
              source={card.asset}
              style={[styles.showcaseImage, { width: card.width, marginRight: SHOWCASE_GAP }]}
              resizeMode="contain"
            />
          ))}
        </View>
      </ScrollView>

      <Pressable
        style={({ pressed }) => [styles.navBtn, styles.navBtnLeft, pressed && styles.navBtnPressed]}
        onPress={() => page(-1)}
        hitSlop={8}
      >
        <Text style={styles.navBtnText}>‹</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.navBtn, styles.navBtnRight, pressed && styles.navBtnPressed]}
        onPress={() => page(1)}
        hitSlop={8}
      >
        <Text style={styles.navBtnText}>›</Text>
      </Pressable>
    </View>
  )
}

function generateUserCode(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] || 'X'
  const last = parts.length > 1 ? parts[parts.length - 1][0] : (parts[0]?.[1] || 'X')
  const initials = (first + last).toUpperCase()
  const num = Math.floor(10000 + Math.random() * 90000)
  return `${initials}${num}`
}

async function generateUniqueUserCode(fullName: string) {
  for (let i = 0; i < 5; i++) {
    const code = generateUserCode(fullName)
    const { data } = await supabase.from('profiles').select('id').eq('user_code', code).maybeSingle()
    if (!data) return code
  }
  return generateUserCode(fullName) + Math.floor(Math.random() * 10)
}

export default function LoginScreen() {
  const fetchProfile = useAuthStore((state) => state.fetchProfile)
  const profile = useAuthStore((state) => state.profile)

  const marqueeX = useSharedValue(0)

  function runMarquee(from: number) {
    const remaining = SHOWCASE_SET_WIDTH + from
    const duration = Math.max(1, (remaining / SHOWCASE_SET_WIDTH) * 26000)
    marqueeX.value = from
    marqueeX.value = withSequence(
      withTiming(-SHOWCASE_SET_WIDTH, { duration, easing: Easing.linear }),
      withTiming(0, { duration: 0 }),
      withRepeat(
        withTiming(-SHOWCASE_SET_WIDTH, { duration: 26000, easing: Easing.linear }),
        -1,
        false
      )
    )
  }

  useEffect(() => {
    runMarquee(0)
  }, [])

  function nudge(direction: number) {
    cancelAnimation(marqueeX)
    let next = marqueeX.value + direction * 240
    if (next > 0) next = -SHOWCASE_SET_WIDTH + next
    if (next < -SHOWCASE_SET_WIDTH) next = next + SHOWCASE_SET_WIDTH
    marqueeX.value = withTiming(next, { duration: 320, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(resume)(next)
    })
  }

  function resume(from: number) {
    runMarquee(from)
  }

  const marqueeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: marqueeX.value }],
  }))

  const providerMarqueeX = useSharedValue(0)

  function runProviderMarquee(from: number) {
    const remaining = PROVIDER_SET_WIDTH + from
    const duration = Math.max(1, (remaining / PROVIDER_SET_WIDTH) * 22000)
    providerMarqueeX.value = from
    providerMarqueeX.value = withSequence(
      withTiming(-PROVIDER_SET_WIDTH, { duration, easing: Easing.linear }),
      withTiming(0, { duration: 0 }),
      withRepeat(
        withTiming(-PROVIDER_SET_WIDTH, { duration: 22000, easing: Easing.linear }),
        -1,
        false
      )
    )
  }

  useEffect(() => {
    runProviderMarquee(0)
  }, [])

  function nudgeProvider(direction: number) {
    cancelAnimation(providerMarqueeX)
    let next = providerMarqueeX.value + direction * 240
    if (next > 0) next = -PROVIDER_SET_WIDTH + next
    if (next < -PROVIDER_SET_WIDTH) next = next + PROVIDER_SET_WIDTH
    providerMarqueeX.value = withTiming(next, { duration: 320, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(resumeProvider)(next)
    })
  }

  function resumeProvider(from: number) {
    runProviderMarquee(from)
  }

  const providerMarqueeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: providerMarqueeX.value }],
  }))

  const [mode, setMode] = useState<Mode>('select')
  const [loading, setLoading] = useState(false)
  const [patientLoginMethod, setPatientLoginMethod] = useState<'email' | 'code'>('email')
  const [providerLoginMethod, setProviderLoginMethod] = useState<'email' | 'code'>('email')
  const [userCodeInput, setUserCodeInput] = useState('')

  // Patient login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showProviderPassword, setShowProviderPassword] = useState(false)
  const [isSignUp, setIsSignUp] = useState(false)

  // Provider signup
  const [providerEmail, setProviderEmail] = useState('')
  const [providerPassword, setProviderPassword] = useState('')
  const [providerName, setProviderName] = useState('')
  const [providerSpecialty, setProviderSpecialty] = useState('')
  const [providerSubSpecialty, setProviderSubSpecialty] = useState('')
  const [providerAdditionalClinics, setProviderAdditionalClinics] = useState('')
  const [offersTelemedicine, setOffersTelemedicine] = useState<boolean | null>(null)
  const [providerClinic, setProviderClinic] = useState('')
  const [providerPRC, setProviderPRC] = useState('')
  const [showSpecialtyPicker, setShowSpecialtyPicker] = useState(false)

  async function handlePatientAuth() {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Please enter your email and password')
      return
    }
    setLoading(true)
    try {
      if (isSignUp) {
        const { data: signUpData, error } = await supabase.auth.signUp({ email, password })
        if (error) { Alert.alert('Sign up failed', error.message); return }
        if (signUpData.user) {
          await supabase.from('profiles').upsert({ id: signUpData.user.id, email })
        }
        Alert.alert('Check your email', 'We sent you a confirmation link.')
      } else {
        let signInEmail = email
        if (patientLoginMethod === 'code') {
          const resolved = await resolveEmailFromCode(userCodeInput)
          if (!resolved) { Alert.alert('User ID not found', 'Double-check your User ID and try again.'); return }
          signInEmail = resolved
        }
        const { error } = await supabase.auth.signInWithPassword({ email: signInEmail, password })
        if (error) { Alert.alert('Login failed', error.message); return }
        await fetchProfile()
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleProviderSignup() {
    if (!providerEmail.trim() || !providerPassword.trim()) {
      Alert.alert('Please enter your email and password')
      return
    }
    if (!providerName.trim()) {
      Alert.alert('Please enter your full name')
      return
    }
    if (!providerSpecialty) {
      Alert.alert('Please select your specialty')
      return
    }
    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: providerEmail,
        password: providerPassword,
      })
      if (error) { Alert.alert('Sign up failed', error.message); return }
      if (data.user) {
        const userCode = await generateUniqueUserCode(providerName)
        await supabase.from('profiles').upsert({
          id: data.user.id,
          full_name: providerName,
          email: providerEmail,
          user_code: userCode,
          role: 'provider',
          specialty: providerSpecialty,
          sub_specialty: providerSubSpecialty.trim() || null,
          clinic: providerClinic || null,
          additional_clinics: providerAdditionalClinics.trim() || null,
          offers_telemedicine: offersTelemedicine,
          prc_number: providerPRC || null,
        })
        await fetchProfile()
      }
      Alert.alert('Welcome to Bridgette!', 'Check your email to confirm your account.')
    } finally {
      setLoading(false)
    }
  }

  async function handleInviteFamily() {
    try {
      await Share.share({
        message: 'I\'ve been using Bridgette to track my labs, lifestyle, and stay connected with my care team. Thought you\'d find it useful too. https://bridgette.com.ph',
      })
    } catch {}
  }

  async function handleInviteProvider() {
    try {
      await Share.share({
        message: 'I\'m using Bridgette to manage my health records and share them with my care team. It has a DPA-compliant provider dashboard with an AI scribe for SOAP notes too, thought you might want to check it out for your practice. https://bridgette.com.ph',
      })
    } catch {}
  }

  async function handleInviteColleague() {
    try {
      await Share.share({
        message: 'Hey, I found a DPA-compliant app that helps with patient management with a built-in AI scribe to generate SOAP notes. Now I also see my patients\' full history and read their other doctors\' notes. https://bridgette.com.ph',
      })
    } catch {}
  }

  async function handleInvitePatient() {
    if (!profile?.id) {
      Alert.alert('Sign in required', 'Sign in to your provider account first, then share your invite link so new patients join under your care.')
      return
    }
    const providerRef = profile.user_code || profile.id
    try {
      await Share.share({
        message: `I'd like to add you to my care team on Bridgette, a DPA-compliant app where you can track your labs, log your health story, and share it directly with me. Join here: https://bridgette.com.ph/join?provider=${providerRef}`,
      })
    } catch {}
  }

  async function resolveEmailFromCode(code: string): Promise<string | null> {
    const { data, error } = await supabase.rpc('get_email_by_user_code', { code: code.trim().toUpperCase() })
    if (error || !data) return null
    return data as string
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      Alert.alert('Enter your email first', 'Type your email address above, then tap Forgot password.')
      return
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim())
    if (error) { Alert.alert('Could not send reset link', error.message); return }
    Alert.alert('Check your email', 'We sent you a link to reset your password.')
  }

  async function handleProviderLogin() {
    const identifier = providerLoginMethod === 'code' ? userCodeInput : email
    if (!identifier.trim() || !password.trim()) {
      Alert.alert(`Please enter your ${providerLoginMethod === 'code' ? 'User ID' : 'email'} and password`)
      return
    }
    setLoading(true)
    try {
      let signInEmail = email
      if (providerLoginMethod === 'code') {
        const resolved = await resolveEmailFromCode(userCodeInput)
        if (!resolved) { Alert.alert('User ID not found', 'Double-check your User ID and try again.'); return }
        signInEmail = resolved
      }
      const { error } = await supabase.auth.signInWithPassword({ email: signInEmail, password })
      if (error) { Alert.alert('Login failed', error.message); return }
      await fetchProfile()
    } finally {
      setLoading(false)
    }
  }

  function renderContent() {
    // ── ROLE SELECTION ──
    if (mode === 'select') {
      return (
        <ScrollView contentContainerStyle={styles.selectOuter} showsVerticalScrollIndicator={false}>
          <Animated.View key="select" entering={FadeIn.duration(220)}>
            <View style={styles.logoRow}>
              <Image source={require('../../assets/bridgette-logo.png')} style={styles.logoImage} resizeMode="contain" />
              <View style={styles.betaBadge}>
                <Text style={styles.betaBadgeText}>BETA</Text>
              </View>
            </View>
            <Text style={styles.selectTagline}>
              <Text style={{ fontFamily: 'DMSerifDisplay-Regular', color: '#5C7340' }}>Own your health story.</Text>
              {'\n'}
              <Text style={{ fontFamily: 'DMSerifDisplay-Italic', fontSize: 20, letterSpacing: -0.4, color: '#C4611A' }}>Connect everyone caring for you.</Text>
            </Text>

            <View style={styles.simpleWrap}>
              <Text style={styles.simpleTitle}>Welcome</Text>
              <Text style={styles.simpleSub}>Choose how you will use the app</Text>

              <Animated.View entering={FadeInDown.duration(320).delay(60)}>
                <Pressable
                  style={({ pressed }) => [styles.simpleBtn, styles.simpleBtnFilled, pressed && styles.cardPressed]}
                  onPress={() => setMode('patient-login')}
                  accessibilityRole="button"
                >
                  <Text style={styles.simpleBtnFilledText}>I'm a Patient</Text>
                </Pressable>
              </Animated.View>

              <Animated.View entering={FadeInDown.duration(320).delay(140)}>
                <Pressable
                  style={({ pressed }) => [styles.simpleBtn, styles.simpleBtnOutline, pressed && styles.cardPressed]}
                  onPress={() => setMode('provider-login')}
                  accessibilityRole="button"
                >
                  <Text style={styles.simpleBtnOutlineText}>I'm a Provider</Text>
                </Pressable>
              </Animated.View>
            </View>
          </Animated.View>

          <Text style={styles.showcaseLabel}>See what Bridgette can do</Text>

          <View style={styles.showcaseWrap}>
            <View style={styles.showcaseScroll} pointerEvents="none">
              <Animated.View style={[styles.showcaseTrack, marqueeStyle]}>
              {[...SHOWCASE_ITEMS, ...SHOWCASE_ITEMS].map((item, i) =>
                item.type === 'wheel' ? (
                  <View key={i} style={{ marginRight: SHOWCASE_GAP }}>
                    <WheelCard />
                  </View>
                ) : (
                  <Image
                    key={i}
                    source={item.asset}
                    style={[styles.showcaseImage, { width: item.width, marginRight: SHOWCASE_GAP }]}
                    resizeMode="contain"
                  />
                )
              )}
              </Animated.View>
            </View>

            <Pressable
              style={({ pressed }) => [styles.navBtn, styles.navBtnLeft, pressed && styles.navBtnPressed]}
              onPress={() => nudge(1)}
              hitSlop={8}
            >
              <Text style={styles.navBtnText}>‹</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.navBtn, styles.navBtnRight, pressed && styles.navBtnPressed]}
              onPress={() => nudge(-1)}
              hitSlop={8}
            >
              <Text style={styles.navBtnText}>›</Text>
            </Pressable>
          </View>

          <View style={styles.providerSection}>
            <View style={styles.providerSectionHeader}>
            <Stethoscope size={13} color="#C4611A" />
            <Text style={[styles.showcaseLabelProvider, { marginTop: 0 }]}>For providers</Text>
            </View>

            <View style={styles.showcaseWrap}>
              <View style={styles.showcaseScroll} pointerEvents="none">
                <Animated.View style={[styles.showcaseTrack, providerMarqueeStyle]}>
                  {[...PROVIDER_CARDS, ...PROVIDER_CARDS].map((card, i) => (
                    <Image
                      key={i}
                      source={card.asset}
                      style={[styles.showcaseImage, { width: card.width, marginRight: SHOWCASE_GAP }]}
                      resizeMode="contain"
                    />
                  ))}
                </Animated.View>
              </View>

              <Pressable
                style={({ pressed }) => [styles.navBtn, styles.navBtnLeft, pressed && styles.navBtnPressed]}
                onPress={() => nudgeProvider(1)}
                hitSlop={8}
              >
                <Text style={styles.navBtnText}>‹</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.navBtn, styles.navBtnRight, pressed && styles.navBtnPressed]}
                onPress={() => nudgeProvider(-1)}
                hitSlop={8}
              >
                <Text style={styles.navBtnText}>›</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.footerText}>© {new Date().getFullYear()} Bridgette Health Inc. All rights reserved.</Text>
        </ScrollView>
      )
    }

    // ── PROVIDER SIGNUP ──
    if (mode === 'provider-signup') {
      return (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <Animated.View key="provider-signup" entering={FadeIn.duration(220)}>
              <Pressable
                onPress={() => setMode('select')}
                style={({ pressed }) => [styles.backBtn, pressed && styles.linkPressed]}
              >
                    <View style={styles.backBadge}><Text style={styles.backBadgeText}>‹</Text></View>
                    <Text style={styles.backText}>Back</Text>
              </Pressable>

              <Image source={require('../../assets/bridgette-logo.png')} style={styles.formLogoImage} resizeMode="contain" />
              <Text style={styles.formTitleProvider}>Provider Sign Up</Text>
              <Text style={styles.formSub}>Join Bridgette as a health provider</Text>

              <Text style={styles.fieldLabel}>Full Name</Text>
              <TextInput
                style={styles.input}
                placeholder="Dr. Juan dela Cruz"
                placeholderTextColor="#9AA48E"
                value={providerName}
                onChangeText={setProviderName}
              />

              <Text style={styles.fieldLabel}>Specialty</Text>
              <Pressable
                style={({ pressed }) => [styles.input, styles.selectInput, pressed && styles.inputPressed]}
                onPress={() => setShowSpecialtyPicker(!showSpecialtyPicker)}
              >
                <Text style={[styles.selectInputText, !providerSpecialty && { color: '#B0ACAA' }]}>
                  {providerSpecialty || 'Select your specialty'}
                </Text>
                <Text style={styles.selectArrow}>{showSpecialtyPicker ? '▲' : '▼'}</Text>
              </Pressable>

              {showSpecialtyPicker && (
                <Animated.View entering={FadeIn.duration(180)} style={styles.specialtyDropdown}>
                  {SPECIALTIES.map((s) => (
                    <Pressable
                      key={s}
                      style={({ pressed }) => [
                        styles.specialtyItem,
                        providerSpecialty === s && styles.specialtyItemActive,
                        pressed && styles.inputPressed,
                      ]}
                      onPress={() => { setProviderSpecialty(s); setShowSpecialtyPicker(false) }}
                    >
                      <Text style={[styles.specialtyItemText, providerSpecialty === s && styles.specialtyItemTextActive]}>{s}</Text>
                    </Pressable>
                  ))}
                </Animated.View>
              )}

              <Text style={styles.fieldLabel}>Additional Specialty / Credentials <Text style={styles.optional}>(optional)</Text></Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Nutritionist-Dietitian, MD (Emergency Medicine)"
                placeholderTextColor="#9AA48E"
                value={providerSubSpecialty}
                onChangeText={setProviderSubSpecialty}
              />

              <Text style={styles.fieldLabel}>
                {NON_CLINICAL_SPECIALTIES.includes(providerSpecialty) ? (
                  <>Gym / Studio / Affiliation <Text style={styles.optional}>(optional)</Text></>
                ) : (
                  'Clinic / Hospital'
                )}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={
                  NON_CLINICAL_SPECIALTIES.includes(providerSpecialty)
                    ? 'e.g. Gold\'s Gym Ortigas, or Freelance'
                    : 'e.g. Makati Medical Center'
                }
                placeholderTextColor="#9AA48E"
                value={providerClinic}
                onChangeText={setProviderClinic}
              />

              <Text style={styles.fieldLabel}>
                {NON_CLINICAL_SPECIALTIES.includes(providerSpecialty) ? (
                  <>Additional Gyms / Studios <Text style={styles.optional}>(optional)</Text></>
                ) : (
                  <>Additional Hospitals / Clinics <Text style={styles.optional}>(optional)</Text></>
                )}
              </Text>
              <TextInput
                style={styles.input}
                placeholder={
                  NON_CLINICAL_SPECIALTIES.includes(providerSpecialty)
                    ? 'e.g. Fitness First Alabang, Anytime Fitness Makati'
                    : 'e.g. Cardinal Santos, St. Luke\'s BGC'
                }
                placeholderTextColor="#9AA48E"
                value={providerAdditionalClinics}
                onChangeText={setProviderAdditionalClinics}
              />

<Text style={styles.fieldLabel}>
                {providerSpecialty === 'Personal Trainer' ? 'Do you offer online sessions?' : 'Do you offer telemedicine?'}
              </Text>
              <View style={styles.toggleRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.toggleOption,
                    offersTelemedicine === true && styles.toggleOptionActive,
                    pressed && styles.inputPressed,
                  ]}
                  onPress={() => setOffersTelemedicine(true)}
                >
                  <Text style={[styles.toggleOptionText, offersTelemedicine === true && styles.toggleOptionTextActive]}>Yes</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    styles.toggleOption,
                    offersTelemedicine === false && styles.toggleOptionActive,
                    pressed && styles.inputPressed,
                  ]}
                  onPress={() => setOffersTelemedicine(false)}
                >
                  <Text style={[styles.toggleOptionText, offersTelemedicine === false && styles.toggleOptionTextActive]}>No</Text>
                </Pressable>
              </View>

              <Text style={styles.fieldLabel}>PRC License Number <Text style={styles.optional}>(optional)</Text></Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 0123456"
                placeholderTextColor="#9AA48E"
                value={providerPRC}
                onChangeText={setProviderPRC}
                keyboardType="number-pad"
              />

              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                placeholder="your@email.com"
                placeholderTextColor="#9AA48E"
                value={providerEmail}
                onChangeText={setProviderEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              {providerEmail.length > 0 && !providerEmail.includes('@') && (
                <View style={styles.domainRow}>
                  {EMAIL_DOMAINS.map((d) => (
                    <Pressable
                      key={d}
                      style={({ pressed }) => [styles.domainChip, pressed && styles.inputPressed]}
                      onPress={() => setProviderEmail(providerEmail + d)}
                    >
                      <Text style={styles.domainChipText}>{d}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={styles.fieldLabel}>Password</Text>
              <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="Minimum 6 characters"
                placeholderTextColor="#9AA48E"
                value={providerPassword}
                onChangeText={setProviderPassword}
                secureTextEntry={!showProviderPassword}
              />
                <Pressable onPress={() => setShowProviderPassword(!showProviderPassword)} style={styles.eyeBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={showProviderPassword ? 'Hide password' : 'Show password'}>
                  <Icon name="eye" size={20} color={showProviderPassword ? '#C4611A' : '#8A9580'} />
                </Pressable>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtnDark,
                  pressed && styles.btnPressed,
                  loading && styles.primaryBtnDisabled,
                ]}
                onPress={handleProviderSignup}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Create Provider Account</Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => setMode('provider-login')}
                style={({ pressed }) => [styles.switchLink, pressed && styles.linkPressed]}
              >
                <Text style={styles.switchLinkText}>Already have an account? Sign in</Text>
              </Pressable>

              <Text style={styles.showcaseLabelProvider}>Built for your practice</Text>
              <ProviderShowcase />

              <View style={{ height: 40 }} />
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      )
    }

    // ── PROVIDER LOGIN ──
    if (mode === 'provider-login') {
      return (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <Animated.View key="provider-login" entering={FadeIn.duration(220)}>
              <Pressable
                onPress={() => setMode('select')}
                style={({ pressed }) => [styles.backBtn, pressed && styles.linkPressed]}
              >
                <Text style={styles.backText}>← Back</Text>
              </Pressable>

              <Image source={require('../../assets/bridgette-logo.png')} style={styles.formLogoImage} resizeMode="contain" />
              <Text style={styles.formTitleProvider}>Welcome to Bridgette.</Text>
              <Text style={styles.formSub}>Login to access your provider dashboard.</Text>

              {providerLoginMethod === 'email' ? (
                <>
                  <Text style={styles.fieldLabel}>Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="your@email.com"
                    placeholderTextColor="#9AA48E"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />

                  {email.length > 0 && !email.includes('@') && (
                    <View style={styles.domainRow}>
                      {EMAIL_DOMAINS.map((d) => (
                        <Pressable
                          key={d}
                          style={({ pressed }) => [styles.domainChip, pressed && styles.inputPressed]}
                          onPress={() => setEmail(email + d)}
                        >
                          <Text style={styles.domainChipText}>{d}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>User ID</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. JD73920"
                    placeholderTextColor="#9AA48E"
                    value={userCodeInput}
                    onChangeText={setUserCodeInput}
                    autoCapitalize="characters"
                  />
                </>
              )}

              <Pressable
                onPress={() => setProviderLoginMethod(providerLoginMethod === 'email' ? 'code' : 'email')}
                style={({ pressed }) => [styles.methodSwitchLink, pressed && styles.linkPressed]}
              >
                <Text style={styles.methodSwitchTextProvider}>
                  {providerLoginMethod === 'email' ? 'Sign in using User ID' : 'Sign in using email'}
                </Text>
              </Pressable>

              <Text style={styles.fieldLabel}>Password</Text>
              <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="Your password"
                placeholderTextColor="#9AA48E"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showProviderPassword}
              />
                <Pressable onPress={() => setShowProviderPassword(!showProviderPassword)} style={styles.eyeBtn} hitSlop={8} accessibilityRole="button" accessibilityLabel={showProviderPassword ? 'Hide password' : 'Show password'}>
                  <Icon name="eye" size={20} color={showProviderPassword ? '#C4611A' : '#8A9580'} />
                </Pressable>
              </View>

              <Pressable
                onPress={handleForgotPassword}
                style={({ pressed }) => [styles.forgotLink, pressed && styles.linkPressed]}
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtnDark,
                  pressed && styles.btnPressed,
                  loading && styles.primaryBtnDisabled,
                ]}
                onPress={handleProviderLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Sign In as Provider</Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => setMode('provider-signup')}
                style={({ pressed }) => [styles.switchLink, pressed && styles.linkPressed]}
              >
                <Text style={styles.switchLinkText}>New provider? Create an account</Text>
              </Pressable>

              <View style={styles.inviteRow}>
                <Pressable
                  onPress={handleInviteColleague}
                  style={({ pressed }) => [styles.inviteChipProvider, pressed && styles.inputPressed]}
                >
                  <Text style={styles.inviteChipTextProvider}>Invite a colleague</Text>
                </Pressable>
                <Pressable
                  onPress={handleInvitePatient}
                  style={({ pressed }) => [styles.inviteChip, pressed && styles.inputPressed]}
                >
                  <Text style={styles.inviteChipText}>Invite patient</Text>
                </Pressable>
              </View>

              <Text style={[styles.showcaseLabelProvider, { marginTop: 60 }]}>Built for your practice</Text>
              <ProviderShowcase />
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      )
    }

    // ── PATIENT LOGIN ──
    return (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          <Animated.View key="patient-login" entering={FadeIn.duration(220)}>
            <Pressable
              onPress={() => setMode('select')}
              style={({ pressed }) => [styles.backBtn, pressed && styles.linkPressed]}
            >
              <Text style={styles.backText}>← Back</Text>
            </Pressable>

            <Image source={require('../../assets/bridgette-logo.png')} style={styles.formLogoImage} resizeMode="contain" />
            <Text style={styles.formTitle}>{isSignUp ? 'Create Account' : 'Welcome to Bridgette.'}</Text>
            <Text style={styles.formSub}>Login to access your account.</Text>

            <View style={styles.formCard}>
            {patientLoginMethod === 'email' ? (
              <>
                <Text style={styles.fieldLabel}>Email</Text>
                <TextInput
                  style={styles.input}
                  placeholder="your@email.com"
                  placeholderTextColor="#9AA48E"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                {email.length > 0 && !email.includes('@') && (
                  <View style={styles.domainRow}>
                    {EMAIL_DOMAINS.map((d) => (
                      <Pressable
                        key={d}
                        style={({ pressed }) => [styles.domainChip, pressed && styles.inputPressed]}
                        onPress={() => setEmail(email + d)}
                      >
                        <Text style={styles.domainChipText}>{d}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>User ID</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. MS48213"
                  placeholderTextColor="#9AA48E"
                  value={userCodeInput}
                  onChangeText={setUserCodeInput}
                  autoCapitalize="characters"
                />
              </>
            )}

            <Pressable
              onPress={() => setPatientLoginMethod(patientLoginMethod === 'email' ? 'code' : 'email')}
              style={({ pressed }) => [styles.methodSwitchLink, pressed && styles.linkPressed]}
            >
              <Text style={styles.methodSwitchText}>
                {patientLoginMethod === 'email' ? 'Sign in using User ID' : 'Sign in using email'}
              </Text>
            </Pressable>

            <Text style={styles.fieldLabel}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="Your password"
                placeholderTextColor="#9AA48E"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Icon name="eye" size={20} color={showPassword ? '#2F4A1E' : '#8A9580'} />
              </Pressable>
            </View>

            <Pressable
              onPress={handleForgotPassword}
              style={({ pressed }) => [styles.forgotLink, pressed && styles.linkPressed]}
            >
              <Text style={styles.forgotText}>Forgot password?</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                styles.primaryBtnGreen,
                pressed && styles.btnPressed,
                loading && styles.primaryBtnDisabled,
              ]}
              onPress={handlePatientAuth}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{isSignUp ? 'Create Account' : 'Sign In'}</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => setIsSignUp(!isSignUp)}
              style={({ pressed }) => [styles.switchLink, pressed && styles.linkPressed]}
            >
              <Text style={styles.switchLinkText}>
                {isSignUp ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}
              </Text>
            </Pressable>

            </View>

            <View style={styles.inviteRow}>
              <Pressable
                onPress={handleInviteFamily}
                style={({ pressed }) => [styles.inviteChip, pressed && styles.inputPressed]}
              >
                <Text style={styles.inviteChipText}>Invite family</Text>
              </Pressable>
              <Pressable
                onPress={handleInviteProvider}
                style={({ pressed }) => [styles.inviteChip, pressed && styles.inputPressed]}
              >
                <Text style={styles.inviteChipText}>Invite your doctor</Text>
              </Pressable>
            </View>

            <Text style={[styles.showcaseLabel, { marginTop: 60 }]}>See what Bridgette can do</Text>
            <StaticShowcase />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  return (
    <View style={styles.container}>
      <ScreenBackground />
      {renderContent()}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  flex: { flex: 1 },
  bgImage: {
    position: 'absolute',
    top: '0%',
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  bgOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(245,242,236,0.15)',
  },

  // Press states
  cardPressed: { transform: [{ scale: 0.975 }], opacity: 0.92 },
  btnPressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  linkPressed: { opacity: 0.55 },
  inputPressed: { opacity: 0.8 },

  roleCardNew: {
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 18,
    marginBottom: 14,
  },
  roleCardPatient: { borderColor: 'rgba(47,74,30,0.4)' },
  roleCardProviderNew: { borderColor: 'rgba(196,97,26,0.45)' },
  roleTop: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  roleTile: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  roleTitleNew: { fontFamily: 'DMSans-Medium', fontSize: 20 },
  roleDescNew: { fontFamily: 'DMSans-Regular', fontSize: 14, color: '#6F7A63', lineHeight: 20, marginTop: 4 },
  roleBtn: { marginTop: 16, height: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  roleBtnText: { fontFamily: 'DMSans-Medium', fontSize: 15, color: '#FFFFFF' },
  roleBtnArrow: { fontSize: 16, color: '#FFFFFF', fontWeight: '500' },

  tintCard: { borderRadius: 20, borderWidth: 1, padding: 20, marginBottom: 14 },
  tintPatient: { backgroundColor: 'rgba(226,236,212,0.85)', borderColor: 'rgba(59,84,40,0.18)' },
  tintProvider: { backgroundColor: 'rgba(250,228,210,0.85)', borderColor: 'rgba(169,84,15,0.18)' },
  tintTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tintTitle: { fontFamily: 'DMSans-Medium', fontSize: 20 },
  tintDesc: { fontFamily: 'DMSans-Regular', fontSize: 14, color: '#5E6853', lineHeight: 20, marginTop: 6 },
  tintLink: { fontFamily: 'DMSans-Medium', fontSize: 14, marginTop: 14 },

  simpleWrap: { marginTop: 36, alignItems: 'stretch' },
  simpleTitle: { fontFamily: 'DMSans-Medium', fontSize: 26, color: '#34402B', textAlign: 'center' },
  simpleSub: { fontFamily: 'DMSans-Regular', fontSize: 14, color: '#6F7A63', textAlign: 'center', lineHeight: 20, marginTop: 8, marginBottom: 28, paddingHorizontal: 20 },
  simpleBtn: { height: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  simpleBtnFilled: { backgroundColor: '#2F4A1E' },
  simpleBtnFilledText: { fontFamily: 'DMSans-Medium', fontSize: 16, color: '#FFFFFF' },
  simpleBtnOutline: { borderWidth: 1.5, borderColor: '#C4611A', backgroundColor: 'rgba(255,255,255,0.6)' },
  simpleBtnOutlineText: { fontFamily: 'DMSans-Medium', fontSize: 16, color: '#A9540F' },

  // Role selection
  selectOuter: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 56,
    paddingBottom: 24,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  logo: {
    fontFamily: 'DMSans-Medium',
    fontSize: 32,
    color: '#C4611A',
    marginBottom: 8,
  },
  logoImage: {
    width: 260,
    height: 66,
  },
  formLogoImage: {
    width: 200,
    height: 44,
    marginBottom: 8,
  },
  betaBadge: {
    backgroundColor: '#EBEFE3',
    borderWidth: 1,
    borderColor: '#5C7340',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 20,
  },
  betaBadgeText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 10,
    letterSpacing: 1,
    color: '#5C7340',
  },
  selectTagline: {
    fontFamily: 'DMSerifDisplay-Regular',
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.6,
    paddingHorizontal: 12,
    marginBottom: 28,
    textAlign: 'center',
  },
  roleCards: { gap: 11, paddingRight: 10 },
  roleCardSnap: { width: 280 },
  roleCardWrap: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#b3a276',
    overflow: 'hidden',
  },
  roleCardProviderBorder: {
    borderColor: '#bfa380',
  },
  roleCard: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    position: 'relative',
    minHeight: 0,
  },
  cornerIcon: {
    position: 'absolute',
    top: 12,
    right: 12,
  },
  roleCardImage: {
    borderRadius: 14,
  },
  roleTitle: {
    fontFamily: 'DMSans-Medium',
    fontSize: 17,
    marginBottom: 3,
  },
  roleDesc: {
    fontFamily: 'DMSans-Regular',
    fontSize: 12,
    color: '#090d01',
    lineHeight: 16,
    marginBottom: 8,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#1A1C1E',
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 5,
    paddingVertical: 5,
    marginTop: 4,
  },
  ctaPillText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 13,
    color: '#fff',
    marginRight: 10,
  },
  ctaPillBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#C4611A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPillBadgeText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 14,
    lineHeight: 18,
    color: '#fff',
  },
  providerLoginLink: {
    marginTop: 24,
    alignItems: 'center',
  },
  providerLoginLinkText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 13,
    color: '#8A7E72',
  },
  footerText: {
    fontFamily: 'DMSans-Regular',
    fontSize: 11,
    color: '#8A7E72',
    textAlign: 'center',
    marginTop: 8,
  },
  showcaseLabel: {
    fontFamily: 'DMSans-Medium',
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#5C7340',
    textAlign: 'center',
    marginTop: 14,
  },
  showcaseLabelProvider: {
    fontFamily: 'DMSans-Medium',
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#C4611A',
    textAlign: 'center',
    marginTop: 28,
  },
  providerSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5DFD3',
  },
  providerSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  showcaseWrap: {
    position: 'relative',
    marginTop: 10,
  },
  showcaseScroll: {
    marginHorizontal: -24,
    height: SHOWCASE_HEIGHT,
    overflow: 'hidden',
  },
  navBtn: {
    position: 'absolute',
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: '#E5DFD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnLeft: { left: -8 },
  navBtnRight: { right: -8 },
  navBtnPressed: { opacity: 0.6, transform: [{ scale: 0.94 }] },
  navBtnText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 20,
    lineHeight: 24,
    color: '#5C7340',
  },
  showcaseTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  showcaseImage: {
    height: SHOWCASE_HEIGHT,
  },
  wheelCard: {
    width: WHEEL_CARD_WIDTH,
    height: SHOWCASE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelInner: {
    width: WHEEL_SIZE,
    height: WHEEL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  wheelLines: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  wheelNode: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: WHEEL_NODE_SIZE.width,
    height: WHEEL_NODE_SIZE.height,
    borderRadius: WHEEL_NODE_SIZE.width / 2,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5DFD3',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  wheelNodeImage: {
    width: 26,
    height: 26,
  },
  wheelHub: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5DFD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelHubLogo: {
    width: 22,
    height: 22,
  },

  // Forms
  formContent: {
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(47,74,30,0.15)',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 40,
    marginBottom: 20,
  },
  backBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#C4611A',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  backBadgeText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 16,
    lineHeight: 19,
    color: '#fff',
  },
  backText: { fontFamily: 'DMSans-Medium', fontSize: 14, color: '#2F4A1E' },
  formTitle: {
    fontFamily: 'DMSans-Medium',
    fontSize: 26,
    color: '#34402B',
    marginBottom: 6,
    marginTop: 16,
  },
  formTitleProvider: { fontFamily: 'DMSans-Medium', fontSize: 26, color: '#34402B', marginBottom: 6, marginTop: 16 },
  domainRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  domainChip: {
    backgroundColor: '#EBEFE3',
    borderWidth: 1,
    borderColor: '#D5DFC8',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  domainChipText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 12,
    color: '#5C7340',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 10,
  },
  forgotText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 12,
    color: '#2F4A1E',
    textDecorationLine: 'underline',
  },
  methodSwitchLink: {
    alignSelf: 'flex-end',
    marginTop: 6,
  },
  methodSwitchText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 12,
    color: '#2F4A1E',
    textDecorationLine: 'underline',
  },
  methodSwitchTextProvider: {
    fontFamily: 'DMSans-Medium',
    fontSize: 12,
    color: '#C4611A',
    textDecorationLine: 'underline',
  },
  formSub: {
    fontFamily: 'DMSans-Regular',
    fontSize: 14,
    color: '#6F7A63',
    marginBottom: 16,
  },
  fieldLabel: {
    fontFamily: 'DMSans-Medium',
    fontSize: 12,
    color: '#6F7A63',
    marginBottom: 6,
    marginTop: 14,
  },
  optional: { fontFamily: 'DMSans-Regular', textTransform: 'none', letterSpacing: 0 },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleOption: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#E5DFD3',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  toggleOptionActive: {
    backgroundColor: '#EBEFE3',
    borderColor: '#5C7340',
  },
  toggleOptionText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 14,
    color: '#8A7E72',
  },
  toggleOptionTextActive: {
    fontFamily: 'DMSans-Medium',
    color: '#5C7340',
  },
  input: {
    fontFamily: 'DMSans-Regular',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(47,74,30,0.2)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    color: '#383A33',
  },
  formCard: { marginTop: 4 },
  passwordRow: { justifyContent: 'center' },
  passwordInput: { paddingRight: 48 },
  eyeBtn: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 48, alignItems: 'center', justifyContent: 'center' },
  primaryBtnGreen: { backgroundColor: '#2F4A1E', borderRadius: 999, height: 52, padding: 0, justifyContent: 'center' },
  selectInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectInputText: { fontFamily: 'DMSans-Regular', fontSize: 15, color: '#383A33' },
  selectArrow: { fontSize: 11, color: '#8A7E72' },
  specialtyDropdown: {
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DFD3',
    marginTop: 4,
    overflow: 'hidden',
  },
  specialtyItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F2EC',
  },
  specialtyItemActive: { backgroundColor: '#F5F2EC' },
  specialtyItemText: { fontFamily: 'DMSans-Regular', fontSize: 14, color: '#8A7E72' },
  specialtyItemTextActive: { fontFamily: 'DMSans-Medium', color: '#383A33' },
  primaryBtn: {
    backgroundColor: '#5C7340',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryBtnDark: { backgroundColor: '#C4611A', borderRadius: 999, height: 52, padding: 0, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  primaryBtnDisabled: { opacity: 0.6 },
  primaryBtnText: { fontFamily: 'DMSans-Medium', color: '#fff', fontSize: 16 },
  switchLink: { marginTop: 20, alignItems: 'center' },
  switchLinkText: { fontFamily: 'DMSans-Medium', fontSize: 13, color: '#4A4A4A', textDecorationLine: 'underline' },  inviteRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  inviteChip: {
    backgroundColor: '#EBEFE3',
    borderWidth: 1,
    borderColor: '#D5DFC8',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inviteChipText: {
    fontFamily: 'DMSans-Medium',
    fontSize: 11,
    color: '#5C7340',
  },
  inviteChipProvider: {
    backgroundColor: '#FBEDE3',
    borderWidth: 1,
    borderColor: '#F0D5C0',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inviteChipTextProvider: {
    fontFamily: 'DMSans-Medium',
    fontSize: 11,
    color: '#C4611A',
  },
  inviteLinkTextProvider: {
    fontFamily: 'DMSans-Medium',
    fontSize: 13,
    color: '#C4611A',
    textDecorationLine: 'underline',
  },
})