import { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import Animated, { FadeIn, SlideInRight } from 'react-native-reanimated'
import DateTimePicker from '@react-native-community/datetimepicker'
import * as ImagePicker from 'expo-image-picker'
import { Check } from 'lucide-react-native'
import { useAuthStore } from '../../store/authStore'
import { supabase } from '../../lib/supabase'
import { extractConsultationInfo } from '../../lib/extractConsultationInfo'

type Step = 'basic' | 'consent' | 'last_visit' | 'upload' | 'minor_blocked'

const LAST_VISIT_OPTIONS: { key: string; label: string }[] = [
  { key: 'this_month', label: 'This month' },
  { key: 'few_months_ago', label: 'A few months ago' },
  { key: 'over_a_year', label: 'Over a year ago' },
  { key: 'never', label: 'Never' },
]

export default function OnboardingFlow() {
  const session = useAuthStore((state) => state.session)
  const fetchProfile = useAuthStore((state) => state.fetchProfile)

  const [step, setStep] = useState<Step>('basic')
  const [saving, setSaving] = useState(false)

  const [fullName, setFullName] = useState('')
  const [dob, setDob] = useState<Date | null>(null)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [sex, setSex] = useState<'male' | 'female' | null>(null)

  const [termsAccepted, setTermsAccepted] = useState(false)
  const [privacyAccepted, setPrivacyAccepted] = useState(false)

  const [lastVisit, setLastVisit] = useState<string | null>(null)

  const [uploading, setUploading] = useState(false)
  const [photoUri, setPhotoUri] = useState<string | null>(null)

  function calculateAge(birthDate: Date): number {
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--
    return age
  }

  function formatDateForDb(date: Date) {
    return date.toISOString().split('T')[0]
  }

  function handleBasicContinue() {
    if (!fullName.trim()) {
      Alert.alert('Please enter your full name')
      return
    }
    if (!dob) {
      Alert.alert('Please select your date of birth')
      return
    }
    if (!sex) {
      Alert.alert('Please select your sex assigned at birth')
      return
    }
    if (calculateAge(dob) < 18) {
      setStep('minor_blocked')
      return
    }
    setStep('consent')
  }

  async function handleMinorBlockedExit() {
    await supabase.auth.signOut()
  }

  function handleConsentContinue() {
    if (!termsAccepted || !privacyAccepted) {
      Alert.alert('Please accept both to continue')
      return
    }
    setStep('last_visit')
  }

  function handleLastVisitContinue() {
    if (!lastVisit) {
      Alert.alert('Please select an option')
      return
    }
    setStep('upload')
  }

  async function pickPhoto() {
    Alert.alert(
      'Add a Lab or Record',
      'Take a photo or choose one from your library',
      [
        { text: 'Take Photo', onPress: openCamera },
        { text: 'Choose from Library', onPress: openLibrary },
        { text: 'Cancel', style: 'cancel' },
      ]
    )
  }

  async function openCamera() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow camera access.')
      return
    }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 1 })
    if (!result.canceled) setPhotoUri(result.assets[0].uri)
  }

  async function openLibrary() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo library access.')
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
    if (!result.canceled) setPhotoUri(result.assets[0].uri)
  }

  async function finishWithUpload() {
    if (!photoUri) {
      Alert.alert('Please add a photo first, or tap Skip instead')
      return
    }
    setUploading(true)
    try {
      const extracted = await extractConsultationInfo([photoUri])
      const userId = session?.user.id!

      const { data: noteData, error: noteError } = await supabase
        .from('consultation_notes')
        .insert({
          patient_id: userId,
          doctor_id: null,
          source: 'patient',
          diagnosis: extracted.diagnosis || 'Uploaded during signup',
          chief_complaint: extracted.diagnosis || 'Uploaded during signup',
          next_steps: 'Added while creating your Bridgette account.',
          visit_date: extracted.visit_date || formatDateForDb(new Date()),
          doctor_name: extracted.doctor_name || null,
          doctor_specialty: extracted.doctor_specialty || null,
          facility_name: extracted.facility_name || null,
          visit_type: extracted.visit_type || null,
          medications_prescribed: extracted.medications_prescribed || null,
          referred_to: extracted.referred_to || null,
          is_emergency: extracted.is_emergency || false,
          ai_validation_status: 'pending',
        })
        .select()
        .single()

      if (!noteError && noteData) {
        const filePath = `${userId}/${Date.now()}_onboarding.jpg`
        const response = await fetch(photoUri)
        const blob = await response.blob()
        const { error: uploadError } = await supabase.storage
          .from('medical-records')
          .upload(filePath, blob, { contentType: 'image/jpeg' })

        if (!uploadError) {
          await supabase.from('medical_records').insert({
            patient_id: userId,
            photo_url: filePath,
            page_urls: [filePath],
            status: 'verified',
            lab_facility: `${extracted.diagnosis || 'Record'} - ${extracted.visit_date || formatDateForDb(new Date())} - ${extracted.facility_name || 'No facility noted'}`,
            record_date: extracted.visit_date || formatDateForDb(new Date()),
            consultation_id: noteData.id,
          })
        }
      }

      await completeOnboarding(85)
    } catch (e) {
      console.log('Onboarding upload error:', e)
      Alert.alert('Could not process photo', 'You can add this later from Medical History instead.')
      await completeOnboarding(55)
    } finally {
      setUploading(false)
    }
  }

  async function skipUpload() {
    await completeOnboarding(55)
  }

  async function completeOnboarding(percent: number) {
    setSaving(true)
    const userId = session?.user.id!
    try {
      const { error } = await supabase.from('profiles').upsert({
        id: userId,
        full_name: fullName.trim(),
        role: 'patient',
        date_of_birth: dob ? formatDateForDb(dob) : null,
        sex_assigned_at_birth: sex,
        last_doctor_visit: lastVisit,
        onboarding_completion_percent: percent,
        terms_accepted_at: new Date().toISOString(),
        privacy_accepted_at: new Date().toISOString(),
        onboarding_completed_at: new Date().toISOString(),
      })
      if (error) {
        Alert.alert('Could not save', error.message)
        setSaving(false)
        return
      }
      await fetchProfile(userId)
    } finally {
      setSaving(false)
    }
  }

  const progressPercent = step === 'basic' ? 15 : step === 'consent' ? 35 : step === 'last_visit' ? 55 : 70

  // ── MINOR BLOCKED ──
  if (step === 'minor_blocked') {
    return (
      <Animated.View entering={FadeIn.duration(300)} style={styles.container}>
        <View style={styles.centerContent}>
          <Text style={styles.minorTitle}>Bridgette is for adults 18 and up</Text>
          <Text style={styles.minorBody}>
            We're building support for younger patients through a parent-managed account, it's not ready yet. Please check back soon.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleMinorBlockedExit}>
            <Text style={styles.primaryBtnText}>Back to Sign In</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    )
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.progressBarTrack}>
        <View style={[styles.progressBarFill, { width: `${progressPercent}%` }]} />
      </View>

      {/* ── BASIC INFO ── */}
      {step === 'basic' && (
        <Animated.View key="basic" entering={SlideInRight.duration(280)} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.formContent}>
            <Animated.View entering={FadeIn.duration(300).delay(80)}>
              <Text style={styles.title}>Let's set up your Bridgette</Text>
              <Text style={styles.subtitle}>A few basics to get your health wallet started</Text>

              <Text style={styles.fieldLabel}>Full Name</Text>
              <TextInput
                style={styles.input}
                placeholder="Juan Dela Cruz"
                placeholderTextColor="#B0ACAA"
                value={fullName}
                onChangeText={setFullName}
              />

              <Text style={styles.fieldLabel}>Date of Birth</Text>
              <TouchableOpacity style={styles.input} onPress={() => setShowDatePicker(true)}>
                <Text style={dob ? styles.inputText : styles.inputPlaceholder}>
                  {dob ? dob.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'Select your date of birth'}
                </Text>
              </TouchableOpacity>
              {showDatePicker && (
                <DateTimePicker
                  value={dob || new Date(2000, 0, 1)}
                  mode="date"
                  display="default"
                  maximumDate={new Date()}
                  onChange={(event, selectedDate) => {
                    setShowDatePicker(false)
                    if (selectedDate) setDob(selectedDate)
                  }}
                />
              )}

              <Text style={styles.fieldLabel}>Sex Assigned at Birth</Text>
              <Text style={styles.fieldHint}>Used to interpret your lab results correctly</Text>
              <View style={styles.chipRow}>
                <TouchableOpacity
                  style={[styles.chip, sex === 'male' && styles.chipActive]}
                  onPress={() => setSex('male')}
                >
                  <Text style={[styles.chipText, sex === 'male' && styles.chipTextActive]}>Male</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, sex === 'female' && styles.chipActive]}
                  onPress={() => setSex('female')}
                >
                  <Text style={[styles.chipText, sex === 'female' && styles.chipTextActive]}>Female</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={styles.primaryBtn} onPress={handleBasicContinue}>
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </Animated.View>
      )}

      {/* ── CONSENT ── */}
      {step === 'consent' && (
        <Animated.View key="consent" entering={SlideInRight.duration(280)} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.formContent}>
            <Animated.View entering={FadeIn.duration(300).delay(80)}>
              <Text style={styles.title}>A couple agreements</Text>
              <Text style={styles.subtitle}>You control your data, always</Text>

              <TouchableOpacity
                style={styles.consentRow}
                onPress={() => setTermsAccepted(!termsAccepted)}
                activeOpacity={0.7}
              >
                <View style={[styles.checkbox, termsAccepted && styles.checkboxActive]}>
                  {termsAccepted && <Check size={14} color="#fff" />}
                </View>
                <Text style={styles.consentText}>I agree to the Bridgette User Agreement</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.consentRow}
                onPress={() => setPrivacyAccepted(!privacyAccepted)}
                activeOpacity={0.7}
              >
                <View style={[styles.checkbox, privacyAccepted && styles.checkboxActive]}>
                  {privacyAccepted && <Check size={14} color="#fff" />}
                </View>
                <Text style={styles.consentText}>I agree to the Privacy Notice and understand how my health data is used</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.primaryBtn} onPress={handleConsentContinue}>
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </Animated.View>
      )}

      {/* ── LAST DOCTOR VISIT ── */}
      {step === 'last_visit' && (
        <Animated.View key="last_visit" entering={SlideInRight.duration(280)} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.formContent}>
            <Animated.View entering={FadeIn.duration(300).delay(80)}>
              <Text style={styles.title}>When did you last see a doctor?</Text>
              <Text style={styles.subtitle}>Helps us tailor your first few weeks</Text>

              {LAST_VISIT_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.optionRow, lastVisit === opt.key && styles.optionRowActive]}
                  onPress={() => setLastVisit(opt.key)}
                >
                  <Text style={[styles.optionRowText, lastVisit === opt.key && styles.optionRowTextActive]}>
                    {opt.label}
                  </Text>
                  {lastVisit === opt.key && <Check size={18} color="#5C7340" />}
                </TouchableOpacity>
              ))}

              <TouchableOpacity style={styles.primaryBtn} onPress={handleLastVisitContinue}>
                <Text style={styles.primaryBtnText}>Continue</Text>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </Animated.View>
      )}

      {/* ── UPLOAD ── */}
      {step === 'upload' && (
        <Animated.View key="upload" entering={SlideInRight.duration(280)} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.formContent}>
            <Animated.View entering={FadeIn.duration(300).delay(80)}>
              <Text style={styles.title}>Got a lab result or record handy?</Text>
              <Text style={styles.subtitle}>Snap a photo and we'll pull the details in for you. Totally optional.</Text>

              {photoUri ? (
                <View style={styles.photoConfirmBox}>
                  <Check size={18} color="#5C7340" />
                  <Text style={styles.photoConfirmText}>Photo added</Text>
                  <TouchableOpacity onPress={pickPhoto}>
                    <Text style={styles.photoChangeText}>Change</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.uploadBox} onPress={pickPhoto} activeOpacity={0.7}>
                  <Text style={styles.uploadBoxText}>+ Add a Photo</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, (uploading || saving) && { opacity: 0.6 }]}
                onPress={finishWithUpload}
                disabled={uploading || saving}
              >
                {uploading || saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Finish Setup</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.skipBtn} onPress={skipUpload} disabled={uploading || saving}>
                <Text style={styles.skipBtnText}>Skip for now</Text>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </Animated.View>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  flex: { flex: 1 },
  centerContent: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  progressBarTrack: { height: 4, backgroundColor: '#E5DFD3', marginTop: 60 },
  progressBarFill: { height: 4, backgroundColor: '#5C7340' },
  formContent: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 60 },
  title: { fontFamily: 'DMSans-Medium', fontSize: 24, color: '#383A33', marginBottom: 6 },
  subtitle: { fontSize: 14, color: '#4F5048', marginBottom: 28, fontWeight: '300' },
  fieldLabel: { fontSize: 11, fontFamily: 'DMSans-Bold', letterSpacing: 1, textTransform: 'uppercase', color: '#4F5048', marginBottom: 8, marginTop: 16 },
  fieldHint: { fontSize: 12, color: '#4F5048', marginTop: -4, marginBottom: 8 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, padding: 14, fontSize: 15, color: '#383A33' },
  inputText: { fontSize: 15, color: '#383A33' },
  inputPlaceholder: { fontSize: 15, color: '#B0ACAA' },
  chipRow: { flexDirection: 'row', gap: 10 },
  chip: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#E5DFD3', backgroundColor: '#fff', alignItems: 'center' },
  chipActive: { backgroundColor: '#5C7340', borderColor: '#5C7340' },
  chipText: { fontSize: 14, color: '#383A33', fontFamily: 'DMSans-Bold' },
  chipTextActive: { color: '#fff' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 20 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#5C7340', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  checkboxActive: { backgroundColor: '#5C7340' },
  consentText: { flex: 1, fontSize: 14, color: '#383A33', lineHeight: 20 },
  optionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, padding: 16, marginBottom: 10 },
  optionRowActive: { borderColor: '#5C7340', backgroundColor: '#EBEFE3' },
  optionRowText: { fontSize: 15, color: '#383A33' },
  optionRowTextActive: { fontFamily: 'DMSans-Medium' },
  uploadBox: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#5C7340', borderRadius: 12, padding: 32, alignItems: 'center', marginBottom: 8 },
  uploadBoxText: { fontSize: 15, color: '#5C7340', fontFamily: 'DMSans-Medium' },
  photoConfirmBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EBEFE3', borderRadius: 10, padding: 14, marginBottom: 8 },
  photoConfirmText: { flex: 1, fontSize: 14, color: '#383A33', fontFamily: 'DMSans-Bold' },
  photoChangeText: { fontSize: 13, color: '#5C7340', fontFamily: 'DMSans-Bold' },
  primaryBtn: { backgroundColor: '#5C7340', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 24 },
  primaryBtnText: { color: '#fff', fontSize: 16, fontFamily: 'DMSans-Medium' },
  skipBtn: { marginTop: 16, alignItems: 'center' },
  skipBtnText: { fontSize: 14, color: '#4F5048', fontFamily: 'DMSans-Bold' },
  minorTitle: { fontFamily: 'DMSans-Medium', fontSize: 24, color: '#383A33', marginBottom: 12, textAlign: 'center' },
  minorBody: { fontSize: 15, color: '#4F5048', lineHeight: 22, textAlign: 'center', marginBottom: 32 },
})