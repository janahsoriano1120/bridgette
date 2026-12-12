import { usePlan } from '../../store/planStore'
import { hasFeature, PER_FOOD_DAILY_CAP } from '../../lib/plans'
import { useContext } from 'react'
import { EmbeddedCtx } from '../../lib/embedded'
import { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'
import Svg, { Circle as SvgCircle } from 'react-native-svg'
import { analyzeMeal, MealAnalysis } from '../../lib/analyzeMeal'
import { identifyMeal } from '../../lib/identifyMeal'
import AppleHealthSync from '../../components/AppleHealthSync'

const ACTIVITIES = [
  'Pilates',
  'Treadmill',
  'Yoga',
  'Strength Training',
  'Swimming',
  'Cycling',
  'Walking',
  'HIIT',
  'Dance',
  'Sports',
]

const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack']

const COOKING_METHODS = ['Fried', 'Grilled', 'Roasted', 'Steamed', 'Boiled', 'Raw']

const OIL_TYPES = ['Palm oil', 'Coconut oil', 'Olive oil', 'Lard', 'Butter', 'None']

const MEAT_TYPES = ['Fresh', 'Frozen', 'Processed', 'No meat']

const QUALITY_LABELS: Record<number, string> = {
  1: 'Very poor',
  2: 'Poor',
  3: 'Okay',
  4: 'Good',
  5: 'Great',
}


type Tab = 'food' | 'sleep' | 'workout'

type FoodEntry = {
  id: string
  meal_type: string
  description: string
  cooking_method: string
  oil_type: string
  meat_type: string
  is_fast_food: boolean
  photo_url: string | null
  health_flag: string | null
  created_at: string
  log_date: string
}

type SleepEntry = {
  id: string
  hours_slept: number
  quality_rating: number
  log_date: string
}

type ActivityEntry = {
  id: string
  activity_type: string
  duration_minutes: number
  log_date: string
}

const THEME: Record<string, { color: string; tint: string; icon: string; sub: string; prompt: string }> = {
  Breakfast: { color: '#D9A441', tint: '#FBF1D9', icon: 'breakfast', sub: 'Morning', prompt: 'What did you start the day with?' },
  Lunch: { color: '#C4611A', tint: '#FBEBDD', icon: 'lunch', sub: 'Midday', prompt: 'What was on your plate at lunch?' },
  Dinner: { color: '#7B4B94', tint: '#F0E8F4', icon: 'dinner', sub: 'Evening', prompt: 'What did you have for dinner?' },
  Snack: { color: '#5C7340', tint: '#EAF0E0', icon: 'snack', sub: 'Anytime', prompt: 'Any merienda or snacks today?' },
}

function Ring({ value, goal, color, label, display }: { value: number; goal: number; color: string; label: string; display: string }) {
  const size = 84, stroke = 8, r = (size - stroke) / 2, c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, goal ? value / goal : 0))
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <SvgCircle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.18)" strokeWidth={stroke} fill="none" />
          <SvgCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
        </Svg>
        <Text style={{ fontSize: 18, fontFamily: 'DMSans-Bold', color: '#fff' }}>{display}</Text>
      </View>
      <Text style={{ fontSize: 12.5, fontFamily: 'DMSans-Bold', color: 'rgba(255,255,255,0.9)', marginTop: 6 }}>{label}</Text>
    </View>
  )
}

export type LifestyleStart = { kind: 'food' | 'sleep' | 'workout'; mealType?: string } | null

export default function LifestyleScreen({ onBack, initialAdd }: { onBack: () => void; initialAdd?: LifestyleStart }) {
  const embedded = useContext(EmbeddedCtx)
  const session = useAuthStore((state) => state.session)
  const [sheet, setSheet] = useState<Tab | null>(null)
  const [identifying, setIdentifying] = useState(false)
  const [section, setSection] = useState<'food' | 'sleep' | 'exercise'>(initialAdd?.kind === 'sleep' ? 'sleep' : initialAdd?.kind === 'workout' ? 'exercise' : 'food')
  const [showMore, setShowMore] = useState(false)
  const [recent, setRecent] = useState<FoodEntry[]>([])
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
  const plan = usePlan()

  // Food state
  const [mealType, setMealType] = useState('Breakfast')
  const [foodDescription, setFoodDescription] = useState('')
  const [cookingMethod, setCookingMethod] = useState('')
  const [oilType, setOilType] = useState('')
  const [meatType, setMeatType] = useState('')
  const [isFastFood, setIsFastFood] = useState(false)
  const [mealPhoto, setMealPhoto] = useState<string | null>(null)
  const [foodLoading, setFoodLoading] = useState(false)
  const [foodEntries, setFoodEntries] = useState<FoodEntry[]>([])
  const [editingFood, setEditingFood] = useState<FoodEntry | null>(null)
  const [mealAnalysis, setMealAnalysis] = useState<MealAnalysis | null>(null)

  // Sleep state
  const [hoursSlept, setHoursSlept] = useState('7')
  const [sleepQuality, setSleepQuality] = useState(3)
  const [sleepLoading, setSleepLoading] = useState(false)
  const [sleepEntries, setSleepEntries] = useState<SleepEntry[]>([])
  const [editingSleep, setEditingSleep] = useState<SleepEntry | null>(null)

  // Workout state
  const [selectedActivity, setSelectedActivity] = useState('')
  const [duration, setDuration] = useState('30')
  const [workoutLoading, setWorkoutLoading] = useState(false)
  const [activityEntries, setActivityEntries] = useState<ActivityEntry[]>([])
  const [editingActivity, setEditingActivity] = useState<ActivityEntry | null>(null)

  useEffect(() => {
    fetchRecent()
    if (initialAdd) {
      if (initialAdd.kind === 'food') openFood(initialAdd.mealType)
      else setSheet(initialAdd.kind)
    }
  }, [])

  useEffect(() => {
    fetchEntries()
  }, [selectedDate])


  async function fetchRecent() {
    const userId = session?.user.id
    if (!userId) return
    const { data } = await supabase.from('food_logs').select('*').eq('patient_id', userId).order('created_at', { ascending: false }).limit(60)
    if (!data) return
    const seen = new Set<string>()
    const uniq: FoodEntry[] = []
    for (const e of data as FoodEntry[]) {
      const k = (e.description || '').trim().toLowerCase()
      if (!k || seen.has(k)) continue
      seen.add(k)
      uniq.push(e)
      if (uniq.length >= 8) break
    }
    setRecent(uniq)
  }

  function resetFood() {
    setEditingFood(null)
    setFoodDescription('')
    setCookingMethod('')
    setOilType('')
    setMeatType('')
    setIsFastFood(false)
    setMealPhoto(null)
    setShowMore(false)
  }

  function openFood(meal?: string) {
    resetFood()
    if (meal) setMealType(meal)
    setSheet('food')
  }

  function openSleep() {
    setEditingSleep(null)
    setHoursSlept('7')
    setSleepQuality(3)
    setSheet('sleep')
  }

  function openWorkout() {
    setEditingActivity(null)
    setSelectedActivity('')
    setDuration('30')
    setSheet('workout')
  }

  function closeSheet() {
    setSheet(null)
    resetFood()
    setEditingSleep(null)
    setEditingActivity(null)
  }

  function useRecent(e: FoodEntry) {
    setFoodDescription(e.description)
    setCookingMethod(e.cooking_method || '')
    setOilType(e.oil_type || '')
    setMeatType(e.meat_type || '')
    setIsFastFood(e.is_fast_food || false)
  }

  async function fetchEntries() {
    const userId = session?.user.id
    if (!userId) return

    const [foodRes, sleepRes, activityRes] = await Promise.all([
      supabase.from('food_logs').select('*').eq('patient_id', userId).eq('log_date', selectedDate).order('created_at', { ascending: false }),
      supabase.from('sleep_logs').select('*').eq('patient_id', userId).eq('log_date', selectedDate),
      supabase.from('activity_logs').select('*').eq('patient_id', userId).eq('log_date', selectedDate),
    ])

    if (foodRes.data) setFoodEntries(foodRes.data)
    if (sleepRes.data) setSleepEntries(sleepRes.data)
    if (activityRes.data) setActivityEntries(activityRes.data)
  }

  function changeDate(days: number) {
    const d = new Date(selectedDate)
    d.setDate(d.getDate() + days)
    setSelectedDate(d.toISOString().split('T')[0])
  }

  function formatDisplayDate(date: string) {
    const today = new Date().toISOString().split('T')[0]
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]
    if (date === today) return 'Today'
    if (date === yesterday) return 'Yesterday'
    const d = new Date(date)
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  }

  // Photo first: take or choose a photo, Bridgette names the food, the person checks it and saves.
  async function useMealPhoto(result: ImagePicker.ImagePickerResult) {
    if (result.canceled) return
    const asset = result.assets[0]
    setMealPhoto(asset.uri)
    if (!asset.base64) return
    setIdentifying(true)
    try {
      const found = await identifyMeal(asset.base64, asset.mimeType || 'image/jpeg')
      if (found.description) {
        setFoodDescription(found.description)
        if (found.isFastFood) handleFastFood()
      } else {
        Alert.alert('No food found', 'We could not see a meal in that photo. Try again, or type what you ate.')
      }
    } catch (e) {
      console.log('identifyMeal failed:', e)
      Alert.alert('Could not read the photo', 'Your photo is attached. Type what you ate and save.')
    } finally {
      setIdentifying(false)
    }
  }

  async function pickMealPhoto() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (status !== 'granted') return
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.5,
      base64: true,
    })
    await useMealPhoto(result)
  }

  async function takeMealPhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync()
    if (status !== 'granted') return
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.5, base64: true })
    await useMealPhoto(result)
  }

  function handleFastFood() {
    setIsFastFood(true)
    setCookingMethod('Fried')
    setOilType('Palm oil')
    setMeatType('Processed')
  }

  async function handleFoodLog() {
    if (!foodDescription.trim()) {
      Alert.alert('Please describe what you ate')
      return
    }
    setFoodLoading(true)
    const mealText = foodDescription
    try {
      let photoUrl = null

      if (mealPhoto) {
        const userId = session?.user.id!
        const filePath = `${userId}/meals/${Date.now()}.jpg`
        const response = await fetch(mealPhoto)
        const blob = await response.blob()
        const { error: uploadError } = await supabase.storage
          .from('medical-records')
          .upload(filePath, blob, { contentType: 'image/jpeg' })
        if (!uploadError) photoUrl = filePath
      }

      const insertData = {
        patient_id: session?.user.id,
        log_date: selectedDate,
        meal_type: mealType,
        description: foodDescription,
        cooking_method: cookingMethod || null,
        oil_type: oilType || null,
        meat_type: meatType || null,
        is_fast_food: isFastFood,
        photo_url: photoUrl,
        health_flag: null,
        quality: null,
      }

      let rowId = editingFood?.id ?? null
      if (editingFood) {
        const { error } = await supabase.from('food_logs').update(insertData).eq('id', editingFood.id)
        if (error) { Alert.alert('Update failed', error.message); return }
        setEditingFood(null)
      } else {
        const { data, error } = await supabase.from('food_logs').insert(insertData).select().single()
        if (error) { Alert.alert('Save failed', error.message); return }
        rowId = data.id
      }

      // Clear the form
      setFoodDescription('')
      setCookingMethod('')
      setOilType('')
      setMeatType('')
      setIsFastFood(false)
      setMealPhoto(null)
      setShowMore(false)
      setSheet(null)
      await fetchEntries()
      fetchRecent()

      // Per-food AI analysis: Premium plans only, runs server-side
      const analyzedToday = foodEntries.filter((e) => e.health_flag).length
      const isPremium = hasFeature(plan, 'per_food_ai') && analyzedToday < PER_FOOD_DAILY_CAP
      if (isPremium && rowId) {
        try {
          const analysis = await analyzeMeal(mealText, '') // context: optional doctor note, wired later
          setMealAnalysis(analysis)
          const quality = analysis.flag === 'moderate' ? 'okay' : analysis.flag
          await supabase.from('food_logs').update({ health_flag: analysis.flag, quality }).eq('id', rowId)
          await fetchEntries()
        } catch (e) {
          console.log('Meal analysis skipped:', e)
        }
      }

    } catch (e) {
      Alert.alert('Error', 'Could not save meal.')
      console.log(e)
    } finally {
      setFoodLoading(false)
    }
  }

  function startEditFood(entry: FoodEntry) {
    setEditingFood(entry)
    setMealType(entry.meal_type)
    setFoodDescription(entry.description)
    setCookingMethod(entry.cooking_method || '')
    setOilType(entry.oil_type || '')
    setMeatType(entry.meat_type || '')
    setIsFastFood(entry.is_fast_food || false)
    setSheet('food')
  }

  async function deleteFood(id: string) {
    Alert.alert('Delete entry?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('food_logs').delete().eq('id', id)
        fetchEntries()
      }},
    ])
  }

  async function handleSleepLog() {
    const hours = parseFloat(hoursSlept)
    if (isNaN(hours) || hours < 0 || hours > 24) {
      Alert.alert('Please enter valid hours')
      return
    }
    setSleepLoading(true)
    try {
      if (editingSleep) {
        await supabase.from('sleep_logs').update({ hours_slept: hours, quality_rating: sleepQuality }).eq('id', editingSleep.id)
        setEditingSleep(null)
      } else {
        await supabase.from('sleep_logs').insert({
          patient_id: session?.user.id,
          log_date: selectedDate,
          hours_slept: hours,
          quality_rating: sleepQuality,
        })
      }
      setSheet(null)
      await fetchEntries()
    } catch (e) {
      Alert.alert('Error', 'Could not save sleep log.')
    } finally {
      setSleepLoading(false)
    }
  }

  async function deleteSleep(id: string) {
    Alert.alert('Delete entry?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('sleep_logs').delete().eq('id', id)
        fetchEntries()
      }},
    ])
  }

  async function handleWorkoutLog() {
    if (!selectedActivity) {
      Alert.alert('Please select an activity')
      return
    }
    const mins = parseInt(duration)
    if (isNaN(mins) || mins < 1) {
      Alert.alert('Please enter a valid duration')
      return
    }
    setWorkoutLoading(true)
    try {
      if (editingActivity) {
        await supabase.from('activity_logs').update({ activity_type: selectedActivity, duration_minutes: mins }).eq('id', editingActivity.id)
        setEditingActivity(null)
      } else {
        await supabase.from('activity_logs').insert({
          patient_id: session?.user.id,
          log_date: selectedDate,
          activity_type: selectedActivity,
          duration_minutes: mins,
        })
      }
      setSelectedActivity('')
      setDuration('30')
      setSheet(null)
      await fetchEntries()
    } catch (e) {
      Alert.alert('Error', 'Could not save workout.')
    } finally {
      setWorkoutLoading(false)
    }
  }

  async function deleteActivity(id: string) {
    Alert.alert('Delete entry?', '', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('activity_logs').delete().eq('id', id)
        fetchEntries()
      }},
    ])
  }

  function formatTime(ts: string) {
    return new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  }

  function AnalysisCard({ a }: { a: MealAnalysis }) {
    return (
      <Animated.View entering={FadeInDown} style={styles.insightCard}>
        <View style={styles.insightHead}>
          <View style={styles.insightHeadLeft}>
            <Icon name="insight" size={18} color="#C4611A" />
            <Text style={styles.insightTitle}>Meal Insight</Text>
          </View>
          <TouchableOpacity onPress={() => setMealAnalysis(null)}>
            <Icon name="close" size={18} color="#4F5048" />
          </TouchableOpacity>
        </View>
        <Text style={styles.insightMeal}>{a.meal}</Text>

        <View style={styles.insightSection}>
          <View style={styles.insightLabelRow}>
            <View style={[styles.insightDot, { backgroundColor: '#5C7340' }]} />
            <Text style={styles.insightLabel}>What's working</Text>
          </View>
          <View style={[styles.insightBox, { backgroundColor: '#EBEFE3' }]}>
            {a.working.map((w, i) => <Text key={i} style={[styles.insightText, { color: '#3F4A30' }]}>{w}</Text>)}
          </View>
        </View>

        <View style={styles.insightSection}>
          <View style={styles.insightLabelRow}>
            <View style={[styles.insightDot, { backgroundColor: '#C4922A' }]} />
            <Text style={styles.insightLabel}>Worth noting</Text>
          </View>
          <View style={[styles.insightBox, { backgroundColor: '#F6EDDA' }]}>
            {a.noting.map((n, i) => <Text key={i} style={[styles.insightText, { color: '#5A4A22' }]}>{n}</Text>)}
          </View>
        </View>

        <View style={styles.insightSection}>
          <View style={styles.insightLabelRow}>
            <View style={[styles.insightDot, { backgroundColor: '#C4611A' }]} />
            <Text style={styles.insightLabel}>A small swap</Text>
          </View>
          <View style={[styles.insightBox, { backgroundColor: '#F6E8DD' }]}>
            <Text style={[styles.insightText, { color: '#5A3418' }]}>{a.swap}</Text>
          </View>
        </View>

        <View style={styles.insightSection}>
          <View style={styles.insightLabelRow}>
            <View style={[styles.insightDot, { backgroundColor: '#7B4B94' }]} />
            <Text style={styles.insightLabel}>Worth asking your doctor</Text>
          </View>
          <View style={[styles.insightBox, { backgroundColor: '#EFE7F2' }]}>
            <Text style={[styles.insightText, { color: '#4A2E58' }]}>{a.askDoctor}</Text>
          </View>
        </View>

        <Text style={styles.insightFooter}>
          General wellness information, not medical advice. Your doctor knows your full picture.
        </Text>
      </Animated.View>
    )
  }

  const today = new Date().toISOString().split('T')[0]
  const isToday = selectedDate >= today
  const totalSleep = sleepEntries.reduce((s, e) => s + (e.hours_slept || 0), 0)
  const totalActive = activityEntries.reduce((s, e) => s + (e.duration_minutes || 0), 0)
  const flagCounts = {
    healthy: foodEntries.filter(e => e.health_flag === 'healthy').length,
    moderate: foodEntries.filter(e => e.health_flag === 'moderate').length,
    unhealthy: foodEntries.filter(e => e.health_flag === 'unhealthy').length,
  }
  const hasFlags = flagCounts.healthy + flagCounts.moderate + flagCounts.unhealthy > 0
  const QUICK_PICKS = ['Sinangag at itlog', 'Tapsilog', 'Chicken adobo with rice', 'Sinigang na baboy', 'Pandesal at kape', 'Lugaw', 'Pancit', 'Banana']
  const loggedMeals = MEAL_TYPES.filter(m => foodEntries.some(e => e.meal_type === m)).length
  const weekDays = (() => {
    const sel = new Date(selectedDate + 'T00:00:00')
    const end = new Date(Math.min(new Date(today + 'T00:00:00').getTime(), sel.getTime() + 3 * 86400000))
    const days: { iso: string; dow: string; num: number; label: string }[] = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date(end.getTime() - i * 86400000)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      days.push({ iso, dow: d.toLocaleDateString('en-US', { weekday: 'short' }), num: d.getDate(), label: d.toDateString() })
    }
    return days
  })()
  const mealLabel = (m: string) => (m === 'Snack' ? 'Snacks' : m)
  const sheetMeal = mealType.toLowerCase()

  const FoodRow = ({ entry }: { entry: FoodEntry }) => {
    const meta = [entry.is_fast_food ? 'Fast food' : '', entry.cooking_method, entry.oil_type, entry.meat_type].filter(Boolean).join('  |  ')
    const flagColor = entry.health_flag === 'healthy' ? '#5C7340' : entry.health_flag === 'unhealthy' ? '#B5451B' : '#C4922A'
    return (
      <TouchableOpacity style={styles.row} onPress={() => startEditFood(entry)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`Edit ${entry.description}`}>
        {entry.photo_url ? <View style={styles.rowThumb}><Icon name="photo" size={16} color="#4F5048" /></View> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.rowTitle} numberOfLines={2}>{entry.description}</Text>
          {!!meta && <Text style={styles.rowMeta} numberOfLines={1}>{meta}</Text>}
        </View>
        {entry.health_flag && <View style={[styles.flagDot, { backgroundColor: flagColor }]} />}
        <Text style={styles.rowTime}>{formatTime(entry.created_at)}</Text>
        <TouchableOpacity onPress={() => deleteFood(entry.id)} style={styles.rowDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Delete entry">
          <Icon name="delete" size={16} color="#B5451B" />
        </TouchableOpacity>
      </TouchableOpacity>
    )
  }

  const Stepper = ({ value, onMinus, onPlus, unit }: { value: string; onMinus: () => void; onPlus: () => void; unit: string }) => (
    <View style={styles.stepper}>
      <TouchableOpacity onPress={onMinus} style={styles.stepBtn} accessibilityLabel="Decrease"><Text style={styles.stepBtnText}>-</Text></TouchableOpacity>
      <View style={{ alignItems: 'center', minWidth: 90 }}>
        <Text style={styles.stepValue}>{value}</Text>
        <Text style={styles.stepUnit}>{unit}</Text>
      </View>
      <TouchableOpacity onPress={onPlus} style={styles.stepBtn} accessibilityLabel="Increase"><Text style={styles.stepBtnText}>+</Text></TouchableOpacity>
    </View>
  )

  const sheetTitle = sheet === 'food'
    ? (editingFood ? 'Edit meal' : `Add ${sheetMeal}`)
    : sheet === 'sleep' ? (editingSleep ? 'Edit sleep' : 'Log sleep')
    : (editingActivity ? 'Edit exercise' : 'Log exercise')

  const hoursNum = parseFloat(hoursSlept) || 0
  const durNum = parseInt(duration) || 0

  return (
    <View style={styles.container}>
      <ScreenBackground />

      <ScrollView style={styles.content} contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        {!embedded && (
          <TouchableOpacity onPress={onBack} style={styles.backChip}>
            <Icon name="back" size={16} color="#2F4A1E" />
            <Text style={styles.backChipText}>Back</Text>
          </TouchableOpacity>
        )}

        {/* Date */}
        <Text style={styles.dateTitle}>{formatDisplayDate(selectedDate)}</Text>
        <Text style={styles.dateSub}>{new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.weekRow} style={{ marginHorizontal: -16 }}>
          <View style={{ width: 4 }} />
          {weekDays.map((d) => {
            const on = d.iso === selectedDate
            return (
              <TouchableOpacity key={d.iso} onPress={() => setSelectedDate(d.iso)} style={[styles.dayChip, on && styles.dayChipOn]} accessibilityRole="button" accessibilityLabel={d.label}>
                <Text style={[styles.dayName, on && { color: 'rgba(255,255,255,0.85)' }]}>{d.dow}</Text>
                <Text style={[styles.dayNum, on && { color: '#fff' }]}>{d.num}</Text>
                {d.iso === today && <View style={[styles.todayDot, on && { backgroundColor: '#fff' }]} />}
              </TouchableOpacity>
            )
          })}
          <View style={{ width: 4 }} />
        </ScrollView>

        {/* Hero */}
        <View style={styles.hero}>
          <View style={styles.heroRings}>
            <Ring value={loggedMeals} goal={4} color="#F2C66D" label="Meals" display={`${loggedMeals}/4`} />
            <Ring value={totalSleep} goal={8} color="#B9A6E8" label="Sleep" display={totalSleep ? `${Math.round(totalSleep * 10) / 10}h` : '0h'} />
            <Ring value={totalActive} goal={30} color="#9BD08A" label="Exercise" display={`${totalActive}m`} />
          </View>
          <Text style={styles.heroNote}>
            {hasFlags
              ? [flagCounts.healthy ? `${flagCounts.healthy} healthy` : '', flagCounts.moderate ? `${flagCounts.moderate} okay` : '', flagCounts.unhealthy ? `${flagCounts.unhealthy} to watch` : ''].filter(Boolean).join('   |   ')
              : foodEntries.length + totalSleep + totalActive === 0 ? 'Nothing logged yet. Tap a meal below to start.' : 'Nice, keep logging through the day.'}
          </Text>
        </View>

        <AppleHealthSync />

        {/* Section tabs */}
        <View style={styles.segRow}>
          {([['food', 'Food', 'breakfast'], ['sleep', 'Sleep', 'sleep'], ['exercise', 'Exercise', 'trainer']] as const).map(([key, label, icon]) => {
            const on = section === key
            return (
              <TouchableOpacity key={key} style={[styles.segBtn, on && styles.segBtnOn]} onPress={() => setSection(key)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label}>
                <Icon name={icon as any} size={16} color={on ? '#FFFFFF' : '#2F4A1E'} />
                <Text style={[styles.segText, on && { color: '#FFFFFF' }]}>{label}</Text>
              </TouchableOpacity>
            )
          })}
        </View>

        {section === 'food' && mealAnalysis && <View style={{ marginTop: 12 }}><AnalysisCard a={mealAnalysis} /></View>}

        {/* Meals */}
        {section === 'food' && MEAL_TYPES.map((meal) => {
          const list = foodEntries.filter(e => e.meal_type === meal)
          const th = THEME[meal]
          return (
            <View key={meal} style={styles.card}>
              <View style={styles.cardHead}>
                <View style={[styles.badge, { backgroundColor: th.tint }]}><Icon name={th.icon as any} size={22} color={th.color} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitleBig}>{mealLabel(meal)}</Text>
                  <Text style={styles.cardSub}>{th.sub}</Text>
                </View>
                {list.length > 0 && <View style={[styles.countPill, { backgroundColor: th.tint }]}><Text style={[styles.countPillText, { color: th.color }]}>{list.length}</Text></View>}
              </View>
              {list.length === 0 && <Text style={styles.emptyPrompt}>{th.prompt}</Text>}
              {list.map((e) => <FoodRow key={e.id} entry={e} />)}
              <TouchableOpacity style={[styles.addFull, { backgroundColor: th.tint, borderColor: th.color + '55' }]} onPress={() => openFood(meal)} accessibilityRole="button" accessibilityLabel={`Add ${meal}`}>
                <Icon name="add" size={16} color={th.color} />
                <Text style={[styles.addFullText, { color: th.color }]}>Add {mealLabel(meal).toLowerCase()}</Text>
              </TouchableOpacity>
            </View>
          )
        })}

        {/* Exercise */}
        {section === 'exercise' && <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={[styles.badge, { backgroundColor: '#E2EDD8' }]}><Icon name="trainer" size={22} color="#2F4A1E" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitleBig}>Exercise</Text>
              <Text style={styles.cardSub}>{activityEntries.length === 0 ? 'Any movement counts' : `${totalActive} minutes today`}</Text>
            </View>
          </View>
          {activityEntries.map((e) => (
            <TouchableOpacity key={e.id} style={styles.row} activeOpacity={0.7} onPress={() => { setEditingActivity(e); setSelectedActivity(e.activity_type); setDuration(String(e.duration_minutes)); setSheet('workout') }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{e.activity_type}</Text>
                <Text style={styles.rowMeta}>{e.duration_minutes} minutes</Text>
              </View>
              <TouchableOpacity onPress={() => deleteActivity(e.id)} style={styles.rowDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Delete entry">
                <Icon name="delete" size={16} color="#B5451B" />
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={[styles.addFull, { backgroundColor: '#E2EDD8', borderColor: '#2F4A1E55' }]} onPress={openWorkout} accessibilityRole="button" accessibilityLabel="Add exercise">
            <Icon name="add" size={16} color="#2F4A1E" />
            <Text style={[styles.addFullText, { color: '#2F4A1E' }]}>Add exercise</Text>
          </TouchableOpacity>
        </View>}

        {/* Sleep */}
        {section === 'sleep' && <View style={styles.card}>
          <View style={styles.cardHead}>
            <View style={[styles.badge, { backgroundColor: '#ECE8F4' }]}><Icon name="sleep" size={22} color="#4B3F72" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitleBig}>Sleep</Text>
              <Text style={styles.cardSub}>{sleepEntries.length === 0 ? 'How did you rest last night?' : `${Math.round(totalSleep * 10) / 10} hours`}</Text>
            </View>
          </View>
          {sleepEntries.map((e) => (
            <TouchableOpacity key={e.id} style={styles.row} activeOpacity={0.7} onPress={() => { setEditingSleep(e); setHoursSlept(String(e.hours_slept)); setSleepQuality(e.quality_rating); setSheet('sleep') }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{e.hours_slept} hours, {QUALITY_LABELS[e.quality_rating]}</Text>
                <View style={styles.sleepBarSmall}>
                  <View style={[styles.sleepBarFillSmall, { width: `${Math.min((e.hours_slept / 9) * 100, 100)}%`, backgroundColor: e.hours_slept >= 7 ? '#5C7340' : '#C4922A' }]} />
                </View>
              </View>
              <TouchableOpacity onPress={() => deleteSleep(e.id)} style={styles.rowDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Delete entry">
                <Icon name="delete" size={16} color="#B5451B" />
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
          {sleepEntries.length === 0 && (
            <TouchableOpacity style={[styles.addFull, { backgroundColor: '#ECE8F4', borderColor: '#4B3F7255' }]} onPress={openSleep} accessibilityRole="button" accessibilityLabel="Add sleep">
              <Icon name="add" size={16} color="#4B3F72" />
              <Text style={[styles.addFullText, { color: '#4B3F72' }]}>Log sleep</Text>
            </TouchableOpacity>
          )}
        </View>}
      </ScrollView>

      {/* Add / edit sheet */}
      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={closeSheet}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetBackdrop}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={closeSheet} />
          <View style={styles.sheet}>
            <View style={styles.sheetGrab} />
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{sheetTitle}</Text>
              <TouchableOpacity onPress={closeSheet} accessibilityLabel="Close"><Icon name="close" size={20} color="#4F5048" /></TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }}>
              {sheet === 'food' && (
                <View>
                  {!editingFood && (
                    <View style={styles.photoFirst}>
                      {mealPhoto ? (
                        <View>
                          <Image source={{ uri: mealPhoto }} style={styles.photoFirstImg} />
                          {identifying && (
                            <View style={styles.photoFirstBusy}>
                              <ActivityIndicator color="#FFFFFF" />
                              <Text style={styles.photoFirstBusyText}>Looking at your meal</Text>
                            </View>
                          )}
                          <TouchableOpacity onPress={() => { setMealPhoto(null); setFoodDescription('') }} style={styles.removePhoto}>
                            <Text style={styles.removePhotoText}>Retake</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View>
                          <TouchableOpacity style={styles.photoPrimary} onPress={takeMealPhoto} accessibilityRole="button" accessibilityLabel="Take a photo of your meal">
                            <Icon name="camera" size={22} color="#FFFFFF" />
                            <Text style={styles.photoPrimaryText}>Take a photo of your meal</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.photoSecondary} onPress={pickMealPhoto} accessibilityRole="button" accessibilityLabel="Choose a photo from your library">
                            <Icon name="photo" size={16} color="#2F4A1E" />
                            <Text style={styles.photoBtnText}>Choose from library</Text>
                          </TouchableOpacity>
                          <Text style={styles.orText}>or type it instead</Text>
                        </View>
                      )}
                    </View>
                  )}
                  <View style={styles.chipRow}>
                    {MEAL_TYPES.map((type) => (
                      <TouchableOpacity key={type} style={[styles.chip, mealType === type && styles.chipActive]} onPress={() => setMealType(type)}>
                        <Text style={[styles.chipText, mealType === type && styles.chipTextActive]}>{mealLabel(type)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <TextInput
                    style={styles.textArea}
                    placeholder="What did you eat? e.g. Sinangag, fried egg, hotdog"
                    placeholderTextColor="#8A8B83"
                    value={foodDescription}
                    onChangeText={setFoodDescription}
                    multiline
                  />

                  {!editingFood && (
                    <View>
                      <Text style={styles.fieldLabel}>{recent.length > 0 ? 'Recent, tap to reuse' : 'Quick picks'}</Text>
                      <View style={styles.chipRow}>
                        {recent.length > 0
                          ? recent.map((r) => (
                              <TouchableOpacity key={r.id} style={styles.chip} onPress={() => useRecent(r)}>
                                <Text style={styles.chipText} numberOfLines={1}>{r.description.length > 28 ? r.description.slice(0, 28) + '...' : r.description}</Text>
                              </TouchableOpacity>
                            ))
                          : QUICK_PICKS.map((q) => (
                              <TouchableOpacity key={q} style={styles.chip} onPress={() => setFoodDescription(q)}>
                                <Text style={styles.chipText}>{q}</Text>
                              </TouchableOpacity>
                            ))}
                      </View>
                    </View>
                  )}

                  <TouchableOpacity
                    style={[styles.toggleRow, isFastFood && styles.toggleRowOn]}
                    onPress={() => {
                      if (isFastFood) { setIsFastFood(false); setCookingMethod(''); setOilType(''); setMeatType('') } else handleFastFood()
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.toggleText, isFastFood && { color: '#fff' }]}>{isFastFood ? 'Marked as fast food' : 'This was fast food'}</Text>
                    {isFastFood && <Icon name="ok" size={16} color="#fff" />}
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.moreRow} onPress={() => setShowMore(!showMore)} accessibilityRole="button">
                    <Text style={styles.moreText}>{showMore ? 'Hide details' : 'Add details (cooking, oil, protein, photo)'}</Text>
                    <View style={{ transform: [{ rotate: showMore ? '90deg' : '0deg' }] }}><Icon name="forward" size={16} color="#2F4A1E" /></View>
                  </TouchableOpacity>

                  {showMore && (
                    <View>
                      <Text style={styles.fieldLabel}>Cooking method</Text>
                      <View style={styles.chipRow}>
                        {COOKING_METHODS.map((m) => (
                          <TouchableOpacity key={m} style={[styles.chip, cookingMethod === m && styles.chipActive]} onPress={() => setCookingMethod(cookingMethod === m ? '' : m)}>
                            <Text style={[styles.chipText, cookingMethod === m && styles.chipTextActive]}>{m}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.fieldLabel}>Oil or fat used</Text>
                      <View style={styles.chipRow}>
                        {OIL_TYPES.map((o) => (
                          <TouchableOpacity key={o} style={[styles.chip, oilType === o && styles.chipActive]} onPress={() => setOilType(oilType === o ? '' : o)}>
                            <Text style={[styles.chipText, oilType === o && styles.chipTextActive]}>{o}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.fieldLabel}>Meat or protein</Text>
                      <View style={styles.chipRow}>
                        {MEAT_TYPES.map((m) => (
                          <TouchableOpacity key={m} style={[styles.chip, meatType === m && styles.chipActive]} onPress={() => setMeatType(meatType === m ? '' : m)}>
                            <Text style={[styles.chipText, meatType === m && styles.chipTextActive]}>{m}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.fieldLabel}>Photo (optional)</Text>
                      <View style={styles.chipRow}>
                        <TouchableOpacity style={styles.photoBtn} onPress={takeMealPhoto}><Icon name="camera" size={16} color="#2F4A1E" /><Text style={styles.photoBtnText}>Camera</Text></TouchableOpacity>
                        <TouchableOpacity style={styles.photoBtn} onPress={pickMealPhoto}><Icon name="photo" size={16} color="#2F4A1E" /><Text style={styles.photoBtnText}>Library</Text></TouchableOpacity>
                      </View>
                      {mealPhoto && (
                        <View style={styles.photoPreview}>
                          <Image source={{ uri: mealPhoto }} style={styles.previewImage} />
                          <TouchableOpacity onPress={() => setMealPhoto(null)} style={styles.removePhoto}><Text style={styles.removePhotoText}>Remove photo</Text></TouchableOpacity>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              )}

              {sheet === 'sleep' && (
                <View>
                  <Text style={styles.fieldLabel}>How long did you sleep?</Text>
                  <Stepper
                    value={String(hoursNum)}
                    unit="hours"
                    onMinus={() => setHoursSlept(String(Math.max(0, hoursNum - 0.5)))}
                    onPlus={() => setHoursSlept(String(Math.min(24, hoursNum + 0.5)))}
                  />
                  <View style={styles.sleepBar}>
                    <View style={[styles.sleepBarFill, { width: `${Math.min((hoursNum / 9) * 100, 100)}%`, backgroundColor: hoursNum >= 7 ? '#5C7340' : hoursNum >= 5 ? '#C4922A' : '#B5451B' }]} />
                    <View style={styles.sleepBarTarget} />
                  </View>
                  <Text style={styles.hint}>Target: 7 to 9 hours, {hoursNum >= 7 ? 'on track' : 'below target'}</Text>
                  <Text style={styles.fieldLabel}>How did you sleep?</Text>
                  <View style={styles.chipRow}>
                    {[1, 2, 3, 4, 5].map((q) => (
                      <TouchableOpacity key={q} style={[styles.chip, sleepQuality === q && styles.chipActive]} onPress={() => setSleepQuality(q)}>
                        <Text style={[styles.chipText, sleepQuality === q && styles.chipTextActive]}>{QUALITY_LABELS[q]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

              {sheet === 'workout' && (
                <View>
                  <Text style={styles.fieldLabel}>What did you do?</Text>
                  <View style={styles.chipRow}>
                    {ACTIVITIES.map((a) => (
                      <TouchableOpacity key={a} style={[styles.chip, selectedActivity === a && styles.chipActive]} onPress={() => setSelectedActivity(a)}>
                        <Text style={[styles.chipText, selectedActivity === a && styles.chipTextActive]}>{a}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.fieldLabel}>How long?</Text>
                  <Stepper
                    value={String(durNum)}
                    unit="minutes"
                    onMinus={() => setDuration(String(Math.max(5, durNum - 5)))}
                    onPlus={() => setDuration(String(durNum + 5))}
                  />
                  <View style={[styles.chipRow, { justifyContent: 'center', marginTop: 10 }]}>
                    {[15, 30, 45, 60].map((m) => (
                      <TouchableOpacity key={m} style={[styles.chip, durNum === m && styles.chipActive]} onPress={() => setDuration(String(m))}>
                        <Text style={[styles.chipText, durNum === m && styles.chipTextActive]}>{m} min</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>

            <TouchableOpacity
              style={[styles.saveBtn, (sheet === 'food' ? foodLoading : sheet === 'sleep' ? sleepLoading : workoutLoading) && { opacity: 0.6 }]}
              onPress={sheet === 'food' ? handleFoodLog : sheet === 'sleep' ? handleSleepLog : handleWorkoutLog}
              disabled={sheet === 'food' ? foodLoading : sheet === 'sleep' ? sleepLoading : workoutLoading}
              accessibilityRole="button"
            >
              {(sheet === 'food' ? foodLoading : sheet === 'sleep' ? sleepLoading : workoutLoading) ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.saveBtnText}>{sheet === 'food' && hasFeature(plan, 'per_food_ai') ? 'Analyzing...' : 'Saving...'}</Text>
                </View>
              ) : (
                <Text style={styles.saveBtnText}>{(editingFood && sheet === 'food') || (editingSleep && sheet === 'sleep') || (editingActivity && sheet === 'workout') ? 'Save changes' : sheet === 'food' ? `Add to ${mealLabel(mealType).toLowerCase()}` : 'Save'}</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const CARD = { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDD7CB', borderRadius: 16 } as const

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  content: { flex: 1 },
  backChip: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: '#DDD7CB', marginBottom: 8 },
  backChipText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },

  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  dateArrow: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: '#DDD7CB', alignItems: 'center', justifyContent: 'center' },
  datePill: { flex: 1, alignItems: 'center' },
  dateText: { fontSize: 18, fontFamily: 'DMSans-Bold', color: '#383A33' },
  dateHint: { fontSize: 11.5, fontFamily: 'DMSans-Bold', color: '#4F5048' },

  summary: { ...CARD, flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  sumCol: { flex: 1, alignItems: 'center', gap: 2 },
  sumLabel: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#4F5048', letterSpacing: 0.6 },
  sumNum: { fontSize: 24, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  sumDivider: { width: 1, height: 34, backgroundColor: '#ECE8DE' },
  flagStrip: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginTop: 8 },
  flagItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagDot: { width: 9, height: 9, borderRadius: 5 },
  flagText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#383A33' },

  segRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  segBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#DDD7CB' },
  segBtnOn: { backgroundColor: '#2F4A1E', borderColor: '#2F4A1E' },
  segText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  photoFirst: { marginBottom: 14 },
  photoPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#2F4A1E', borderRadius: 16, paddingVertical: 18 },
  photoPrimaryText: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  photoSecondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: '#2F4A1E55', backgroundColor: '#EEF3E6' },
  orText: { textAlign: 'center', fontSize: 13, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 12 },
  photoFirstImg: { width: '100%', height: 190, borderRadius: 16 },
  photoFirstBusy: { position: 'absolute', top: 0, left: 0, right: 0, height: 190, borderRadius: 16, backgroundColor: 'rgba(31,42,23,0.55)', alignItems: 'center', justifyContent: 'center', gap: 8 },
  photoFirstBusyText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#FFFFFF' },
  dateTitle: { fontSize: 28, fontFamily: 'DMSans-Bold', color: '#383A33' },
  dateSub: { fontSize: 14, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 2, marginBottom: 10 },
  weekRow: { gap: 8, paddingVertical: 4, paddingRight: 8 },
  dayChip: { width: 52, alignItems: 'center', paddingVertical: 10, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: '#DDD7CB', gap: 2 },
  dayChipOn: { backgroundColor: '#2F4A1E', borderColor: '#2F4A1E' },
  dayName: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  dayNum: { fontSize: 18, fontFamily: 'DMSans-Bold', color: '#383A33' },
  todayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#C4611A', marginTop: 1 },
  hero: { marginTop: 12, borderRadius: 24, backgroundColor: '#2F4A1E', paddingVertical: 18, paddingHorizontal: 12, shadowColor: '#1F3A24', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  heroRings: { flexDirection: 'row' },
  heroNote: { textAlign: 'center', color: 'rgba(255,255,255,0.92)', fontSize: 13.5, fontFamily: 'DMSans-Medium', marginTop: 14 },
  card: { ...CARD, marginTop: 14, paddingTop: 14, paddingBottom: 12, overflow: 'hidden', borderRadius: 22 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingBottom: 8 },
  badge: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  cardTitleBig: { fontSize: 18, fontFamily: 'DMSans-Bold', color: '#383A33' },
  cardSub: { fontSize: 12.5, fontFamily: 'DMSans-Medium', color: '#4F5048', marginTop: 1 },
  countPill: { minWidth: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  countPillText: { fontSize: 13, fontFamily: 'DMSans-Bold' },
  emptyPrompt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: '#4F5048', paddingHorizontal: 14, paddingBottom: 10 },
  addFull: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: 12, marginTop: 8, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  addFullText: { fontSize: 14.5, fontFamily: 'DMSans-Bold' },
  _unusedCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 6 },
  cardTitle: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#2F4A1E', letterSpacing: 0.8 },
  cardCount: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: '#ECE8DE' },
  rowThumb: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#EFEBE2', alignItems: 'center', justifyContent: 'center' },
  rowIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#383A33' },
  rowMeta: { fontSize: 12.5, color: '#4F5048', marginTop: 1 },
  rowTime: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  rowDelete: { padding: 4 },
  addRow: { alignItems: 'flex-end', paddingHorizontal: 12, paddingVertical: 10 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#EEF3E6', borderWidth: 1, borderColor: '#DDD7CB' },
  addBtnText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#2F4A1E', letterSpacing: 0.4 },

  sleepBarSmall: { height: 6, borderRadius: 3, backgroundColor: '#ECE8DE', marginTop: 6, overflow: 'hidden' },
  sleepBarFillSmall: { height: '100%', borderRadius: 3 },
  sleepBar: { height: 10, borderRadius: 5, backgroundColor: '#ECE8DE', marginTop: 14, overflow: 'hidden', position: 'relative' },
  sleepBarFill: { height: '100%', borderRadius: 5 },
  sleepBarTarget: { position: 'absolute', left: '77.7%', top: 0, bottom: 0, width: 2, backgroundColor: '#2F4A1E' },
  hint: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#4F5048', marginTop: 6 },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 30 },
  sheetGrab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#DDD7CB', marginBottom: 10 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 20, fontFamily: 'DMSans-Bold', color: '#383A33', textTransform: 'capitalize' },
  fieldLabel: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048', marginTop: 14, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 99, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DDD7CB' },
  chipActive: { backgroundColor: '#2F4A1E', borderColor: '#2F4A1E' },
  chipText: { fontSize: 13.5, fontFamily: 'DMSans-Bold', color: '#383A33' },
  chipTextActive: { color: '#fff' },
  textArea: { marginTop: 12, minHeight: 84, borderWidth: 1, borderColor: '#DDD7CB', borderRadius: 14, padding: 12, fontSize: 15, fontFamily: 'DMSans-Medium', color: '#383A33', textAlignVertical: 'top', backgroundColor: '#FBFAF6' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: '#DDD7CB', backgroundColor: '#fff' },
  toggleRowOn: { backgroundColor: '#B5451B', borderColor: '#B5451B' },
  toggleText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33' },
  moreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingVertical: 4 },
  moreText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  photoBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#EEF3E6', borderWidth: 1, borderColor: '#DDD7CB' },
  photoBtnText: { fontSize: 13.5, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },
  photoPreview: { marginTop: 10 },
  previewImage: { width: '100%', height: 160, borderRadius: 14 },
  removePhoto: { marginTop: 8, alignSelf: 'flex-start' },
  removePhotoText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#B5451B' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22 },
  stepBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EEF3E6', borderWidth: 1, borderColor: '#DDD7CB', alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontSize: 26, fontFamily: 'DMSans-Bold', color: '#2F4A1E', lineHeight: 30 },
  stepValue: { fontSize: 36, fontFamily: 'DMSans-Bold', color: '#383A33' },
  stepUnit: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  saveBtn: { marginTop: 14, backgroundColor: '#2F4A1E', borderRadius: 16, paddingVertical: 15, alignItems: 'center' },
  saveBtnText: { fontSize: 16, fontFamily: 'DMSans-Bold', color: '#fff' },

  insightCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#DDD7CB' },
  insightHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  insightHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  insightTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#383A33' },
  insightMeal: { fontSize: 14, color: '#383A33', marginBottom: 10 },
  insightSection: { marginTop: 10 },
  insightLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  insightDot: { width: 8, height: 8, borderRadius: 4 },
  insightLabel: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#383A33' },
  insightBox: { borderRadius: 12, padding: 12, gap: 4 },
  insightText: { fontSize: 13.5, lineHeight: 20 },
  insightFooter: { fontSize: 11.5, color: '#4F5048', marginTop: 12, lineHeight: 16 },
})
