import React, { useState, useEffect } from 'react'
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Share,
  Switch,
  Modal,
  Image,
  ImageBackground,
} from 'react-native'
import { useContext } from 'react'
import DateTimePicker from '@react-native-community/datetimepicker'
import * as ImagePicker from 'expo-image-picker'
import * as DocumentPicker from 'expo-document-picker'
import { EmbeddedCtx, ChromeInsetCtx, subBack, pendingProfile } from '../../lib/embedded'
import { BlurView } from 'expo-blur'
import Svg, { Line, Circle, Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Icon from '../../components/Icon'
import { copyText } from '../../lib/clipboard'

type ShareLink = {
  id: string
  token: string
  label: string
  includes_lifestyle: boolean
  expires_at: string
  created_at: string
  is_active: boolean
}

type Consultation = {
  conditionStatus?: string
  title: string
  date: string
  diagnosis: string[]
  summary: string
  notes: string
  actionItems: string[]
  prescriptions: { name: string; dosage: string; instructions: string }[]
  nextSteps: string[]
  referredTo: string[]
}

type IconKey = 'doctor' | 'eye' | 'diet' | 'trainer' | 'careteam'

type Doctor = {
  role: string
  name: string
  isMD: boolean
  recentConsult: string
  nextConsult: string
  icon: IconKey
  color: string
  bg: string
  consultations: Consultation[]
  fromShare?: boolean
  mine?: boolean
  creds?: string
}

// Same look as the provider Doctors' notes: terracotta for care team identity,
// green for the patient's own consent and sharing actions
const C = {
  ink: '#383A33',
  body: '#2A2B27',
  muted: '#4F5048',
  line: '#DDD7CB',
  dash: '#ECE8DE',
  cream: '#F7F5F0',
  chip: '#EFEBE2',
  canvas: '#F5F2EC',
  terra: '#C4611A',
  terraTint: '#FBEBDD',
  terraDeep: '#A4500F',
  green: '#5C7340',
  greenTint: '#EEF3E6',
  greenDeep: '#3F5229',
}

// Mockup data. All names, visits and results are fictional.
const PATIENT_CONDITIONS: { name: string; year: string }[] = [
  { name: 'Polycystic ovary syndrome (PCOS)', year: '2026' },
  { name: 'Type 2 diabetes', year: '2026' },
]
// Sample past (resolved) conditions, same demo data as the care team below.
const PAST_CONDITIONS: { name: string; year: string }[] = [
  { name: 'Gestational diabetes', year: '2022' },
  { name: 'Iron deficiency anemia', year: '2021' },
  { name: 'Vitamin D deficiency', year: '2023' },
]

// Set to true to bring back the frosted glass behind each doctor's card.
const GLASS = false

const CARE_TEAM: Doctor[] = [
  {
    role: 'Endocrinology',
    name: 'Dr. Raymond Uy',
    isMD: true,
    recentConsult: 'September 15, 2026',
    nextConsult: 'December 15, 2026',
    icon: 'doctor',
    color: '#C4611A',
    bg: '#FBEBDD',
    consultations: [
      {
        title: 'Diabetes follow up',
        date: 'September 15, 2026',
        diagnosis: ['Type 2 diabetes, improving control', 'Insulin resistance (PCOS related)'],
        summary: 'HbA1c down to 6.6% from 7.2% in March. Fasting glucose 112 mg/dL. Weight down 3 kg since starting metformin and the walking plan. No hypoglycemia episodes.',
        notes: 'Tolerating metformin XR well after the dose increase, mild bloating in the first 2 weeks that has resolved. Home glucose logs in Bridgette mostly 100 to 125 fasting. Discussed checking vitamin B12 since she has been on metformin for 6 months.',
        prescriptions: [
          { name: 'Metformin XR', dosage: '1000 mg', instructions: 'Once daily with dinner. Do not crush or chew.' },
        ],
        actionItems: [
          'Repeat HbA1c and fasting glucose in 3 months',
          'Vitamin B12 level with next blood test',
          'Keep logging fasting glucose 3 times a week',
        ],
        nextSteps: ['Return December 15, 2026 with lab results'],
        referredTo: [],
      },
      {
        title: 'New patient, diabetes diagnosis',
        date: 'March 3, 2026',
        diagnosis: ['Type 2 diabetes, newly diagnosed', 'Insulin resistance (PCOS related)'],
        summary: 'Referred by OB-GYN for abnormal OGTT. HbA1c 7.2%, fasting glucose 138 mg/dL, 2-hour OGTT 214 mg/dL. BMI 29. Acanthosis nigricans on the neck. Mother has type 2 diabetes.',
        notes: 'Explained the link between PCOS and insulin resistance. Started metformin XR at 500 mg to limit stomach upset, to increase to 1000 mg after 4 weeks if tolerated. Advised 30 minutes of walking after the largest meal and smaller rice portions.',
        prescriptions: [
          { name: 'Metformin XR', dosage: '500 mg', instructions: 'Once daily with dinner for 4 weeks, then increase to 1000 mg.' },
        ],
        actionItems: [
          'Walk 30 minutes after dinner, at least 5 days a week',
          'Half cup of rice per meal instead of one cup',
          'Log fasting glucose in Bridgette',
        ],
        nextSteps: ['Repeat HbA1c in 6 months'],
        referredTo: ['Fitness coach for an exercise plan'],
      },
    ],
  },
  {
    role: 'Obstetrics and Gynecology',
    name: 'Dr. Patricia Lim-Aquino',
    isMD: true,
    recentConsult: 'August 10, 2026',
    nextConsult: 'February 10, 2027',
    icon: 'doctor',
    color: '#C4611A',
    bg: '#FBEBDD',
    consultations: [
      {
        title: 'PCOS follow up',
        date: 'August 10, 2026',
        diagnosis: ['Polycystic ovary syndrome (PCOS)'],
        summary: 'Cycles now regular every 28 days on the combined pill. No breakthrough bleeding. BP 118/76. Hair growth on the chin slightly less noticeable.',
        notes: 'Aware she is also on spironolactone from dermatology, so contraception must stay continuous. Reviewed that metformin from endocrinology also helps ovulation and cycle regularity. No plans for pregnancy in the next year.',
        prescriptions: [
          { name: 'Drospirenone + ethinyl estradiol', dosage: '3 mg / 0.03 mg', instructions: 'One tablet daily at the same time, 21 days on then 7 days off.' },
        ],
        actionItems: [
          'Do not skip pills while on spironolactone',
          'Tell your doctor if you have leg swelling, chest pain or severe headache',
        ],
        nextSteps: ['Pelvic ultrasound and check up in 6 months'],
        referredTo: [],
      },
      {
        title: 'Irregular periods, PCOS diagnosis',
        date: 'February 10, 2026',
        diagnosis: ['Polycystic ovary syndrome (PCOS)', 'Abnormal glucose, for workup'],
        summary: 'Periods every 45 to 70 days for 2 years. Acne along the jaw and coarse hair on the chin. Transvaginal ultrasound shows more than 20 follicles in each ovary. Meets Rotterdam criteria for PCOS.',
        notes: 'Started a combined pill to regulate cycles and help with acne and hair growth. Ordered OGTT because PCOS raises diabetes risk and her mother has diabetes. OGTT came back abnormal, so referred to endocrinology.',
        prescriptions: [
          { name: 'Drospirenone + ethinyl estradiol', dosage: '3 mg / 0.03 mg', instructions: 'One tablet daily, start on the first day of your next period.' },
        ],
        actionItems: [
          'Do the 75 g OGTT this week, fasting',
          'Track your period dates in Bridgette',
        ],
        nextSteps: ['Return in 6 months'],
        referredTo: ['Dr. Raymond Uy (Endocrinology)', 'Dr. Bianca Reyes-Tan (Dermatology)'],
      },
    ],
  },
  {
    role: 'Dermatology',
    name: 'Dr. Bianca Reyes-Tan',
    isMD: true,
    recentConsult: 'April 20, 2026',
    nextConsult: 'January 20, 2027',
    icon: 'doctor',
    color: '#C4611A',
    bg: '#FBEBDD',
    consultations: [
      {
        title: 'Acne and hair growth consult',
        date: 'April 20, 2026',
        diagnosis: ['Hormonal acne', 'Hirsutism, mild', 'Acanthosis nigricans'],
        summary: 'Inflamed papules along the jawline and chin, some post-acne marks. Coarse hair on the chin and upper lip. Dark velvety patches on the back of the neck, consistent with insulin resistance.',
        notes: 'Already on a combined pill from OB-GYN and metformin from endocrinology, both of which help. Added spironolactone for hormonal acne and hair growth. Safe only while on reliable contraception. Neck patches usually fade as blood sugar control improves.',
        prescriptions: [
          { name: 'Spironolactone', dosage: '50 mg', instructions: 'Once daily in the morning. Avoid potassium supplements.' },
          { name: 'Adapalene 0.1% gel', dosage: 'Pea-sized amount', instructions: 'Apply thinly to the whole face at night. Expect some dryness for 2 weeks.' },
          { name: 'Benzoyl peroxide 2.5% wash', dosage: 'Once daily', instructions: 'Use in the morning, rinse after 1 minute.' },
        ],
        actionItems: [
          'Use SPF 50 sunscreen every morning',
          'Potassium blood test in 4 weeks',
          'Laser hair removal is an option after 6 months if needed',
        ],
        nextSteps: ['Results take 3 to 6 months, follow up in January'],
        referredTo: [],
      },
    ],
  },
  {
    role: 'Physical therapy',
    name: 'Mark Dizon, PT',
    isMD: false,
    recentConsult: 'July 14, 2026',
    nextConsult: 'November 18, 2026',
    icon: 'trainer',
    color: '#C4611A',
    bg: '#FBEBDD',
    consultations: [
      {
        title: 'Low back pain, session 6 of 8',
        date: 'July 14, 2026',
        diagnosis: ['Lumbar muscle strain, recovering'],
        summary: 'Pain down from 6/10 to 2/10. Can bend to put on shoes without pain. Still tight after sitting more than an hour.',
        notes: 'Good progress with core stabilization. Cleared to return to light strength training. Shared plan with her coach: no heavy deadlifts or jumping for 4 more weeks, bodyweight squats and glute bridges are fine.',
        prescriptions: [],
        actionItems: [
          'Bird dog and dead bug, 3 sets of 10, daily',
          'Stand up and stretch every 45 minutes at work',
          'Heat pack 15 minutes if stiff in the morning',
        ],
        nextSteps: ['2 more sessions, then home program'],
        referredTo: [],
      },
      {
        title: 'Initial assessment, low back pain',
        date: 'June 2, 2026',
        diagnosis: ['Lumbar muscle strain'],
        summary: 'Low back pain after lifting a water container at home 1 week ago. Pain 6/10, worse when bending. No numbness or leg weakness. Straight leg raise negative.',
        notes: 'Muscle strain, no signs of nerve involvement. Plan: 8 sessions over 6 weeks focusing on core stability and hip mobility. Advised to pause gym training until cleared.',
        prescriptions: [],
        actionItems: [
          'Pause gym training for now',
          'Walk daily as tolerated, short walks are fine',
          'Lift by bending the knees, not the back',
        ],
        nextSteps: ['PT twice a week for 6 weeks'],
        referredTo: [],
      },
    ],
  },
  {
    role: 'Fitness coaching',
    name: 'Coach Jessa Villareal',
    isMD: false,
    recentConsult: 'July 20, 2026',
    nextConsult: 'August 17, 2026',
    icon: 'trainer',
    color: '#C4611A',
    bg: '#FBEBDD',
    consultations: [
      {
        title: 'Training plan, back to the gym',
        date: 'July 20, 2026',
        diagnosis: ['Blood sugar support and safe return after back strain'],
        summary: 'Back in the gym after PT clearance. Averaging 6,500 steps a day. Post-dinner walks done 5 of 7 days last week according to Bridgette logs.',
        notes: 'Followed the PT plan: no deadlifts or jumping for 4 weeks. Program is 3 days of full-body strength with machines and bodyweight, plus 30-minute walks after dinner since that helps her evening glucose. Will add light hip hinges when PT clears it.',
        prescriptions: [],
        actionItems: [
          'Strength training Monday, Wednesday, Friday',
          'Walk 30 minutes after dinner',
          'Rate back pain after each session in Bridgette',
        ],
        nextSteps: ['Check in every 4 weeks'],
        referredTo: [],
      },
    ],
  },
]

type FilterType = 'all' | 'md' | 'nonmd'

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

// Parses dates like "January 12, 2026" without relying on the JS engine's date parser
function parseDate(s: string): Date | null {
  const m = s.trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/)
  if (!m) return null
  const mo = MONTHS.indexOf(m[1].toLowerCase())
  if (mo < 0) return null
  return new Date(Number(m[3]), mo, Number(m[2]))
}

function ago(s: string): string {
  const d = parseDate(s)
  if (!d) return ''
  const now = new Date()
  const days = Math.round((now.getTime() - d.getTime()) / 86400000)
  if (days < 0) return 'Upcoming'
  if (days === 0) return 'Today'
  if (days < 30) return `${days}d ago`
  let months = (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth()
  if (now.getDate() < d.getDate()) months -= 1
  if (months < 12) return `${Math.max(months, 1)}mo ago`
  return `${Math.floor(months / 12)}y ago`
}

function shortDate(s: string): string {
  const d = parseDate(s)
  if (!d) return s
  const mon = MONTHS[d.getMonth()]
  return `${mon.charAt(0).toUpperCase()}${mon.slice(1, 3)} ${d.getDate()}, ${d.getFullYear()}`
}

function monthDay(dateStr: string): string {
  const d = parseDate(dateStr)
  if (!d) return dateStr
  const mon = MONTHS[d.getMonth()]
  return `${mon.charAt(0).toUpperCase()}${mon.slice(1, 3)} ${d.getDate()}`
}

// Short one-line text for the follow-up pill
function followUpText(dateStr: string): { text: string; overdue: boolean } {
  const d = parseDate(dateStr)
  if (!d) return { text: '', overdue: false }
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((d.getTime() - today.getTime()) / 86400000)
  if (days < 0) return { text: `Was due ${monthDay(dateStr)}`, overdue: true }
  if (days === 0) return { text: 'Follow up today', overdue: false }
  if (days === 1) return { text: 'Follow up tomorrow', overdue: false }
  if (days < 14) return { text: `Follow up in ${days} days`, overdue: false }
  return { text: `Follow up ${monthDay(dateStr)}`, overdue: false }
}

// Follow-up date the provider set, shown in the provider header so the patient does not forget it
function FollowUp({ doctor }: { doctor: Doctor }) {
  if (!doctor.nextConsult) return null
  const { text, overdue } = followUpText(doctor.nextConsult)
  if (!text) return null
  return (
    <View
      style={[styles.fuPill, overdue && styles.fuPillOverdue]}
      accessibilityLabel={`${text}, set by ${doctor.name}`}
    >
      <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={overdue ? C.terraDeep : C.greenDeep} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <Rect x={3} y={4} width={18} height={18} rx={2} />
        <Path d="M16 2v4M8 2v4M3 10h18" />
        <Path d="m9 16 2 2 4-4" />
      </Svg>
      <Text style={[styles.fuText, overdue && styles.fuTextOverdue]} numberOfLines={1}>{text}</Text>
    </View>
  )
}

// The same photos, hosted for the doctor's web page (the share link cannot read app assets).
const PHOTO_FILES: Record<string, string> = {
  'Dr. Raymond Uy': 'uy.jpg',
  'Dr. Patricia Lim-Aquino': 'lim-aquino.jpg',
  'Dr. Bianca Reyes-Tan': 'reyes-tan.jpg',
  'Mark Dizon, PT': 'dizon.jpg',
  'Coach Jessa Villareal': 'villareal.jpg',
}

// Mock photos, saved in the assets folder. A provider without a photo keeps the initials circle.
const PHOTOS: Record<string, any> = {
  'Dr. Raymond Uy': require('../../assets/uy.jpg'),
  'Dr. Patricia Lim-Aquino': require('../../assets/lim-aquino.jpg'),
  'Dr. Bianca Reyes-Tan': require('../../assets/reyes-tan.jpg'),
  'Mark Dizon, PT': require('../../assets/dizon.jpg'),
  'Coach Jessa Villareal': require('../../assets/villareal.jpg'),
}

function Avatar({ name }: { name: string }) {
  const photo = PHOTOS[name]
  return (
    <View style={styles.initialsCircle}>
      {photo ? (
        <Image source={photo} style={styles.avatarImg} resizeMode="cover" />
      ) : (
        <Text style={styles.initialsText}>{initials(name)}</Text>
      )}
    </View>
  )
}

function initials(name: string): string {
  return name
    .replace(/^(Dr\.|Coach)\s+/, '')
    .replace(/,.*$/, '')
    .split(' ')
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

const medKey = (name: string) => name.trim().split(' ')[0].toLowerCase()

// A medicine is "Continued" if any provider listed it at an earlier visit, otherwise "New"
function medTag(med: string, visit: Consultation, team: Doctor[]): { label: string; isNew: boolean } {
  const visitTime = parseDate(visit.date)?.getTime() ?? 0
  let first: { doctor: Doctor; time: number } | null = null
  for (const d of team) {
    for (const c of d.consultations) {
      const t = parseDate(c.date)?.getTime() ?? 0
      if (t >= visitTime) continue
      if (c.prescriptions.some(p => medKey(p.name) === medKey(med))) {
        if (!first || t < first.time) first = { doctor: d, time: t }
      }
    }
  }
  if (!first) return { label: 'New', isNew: true }
  const owner = team.find(d => d.consultations.includes(visit))
  if (owner && owner.name === first.doctor.name) return { label: 'Continued', isNew: false }
  const surname = first.doctor.name.replace(/,.*$/, '').split(' ').pop()
  return { label: `Continued from ${first.doctor.isMD ? 'Dr. ' : ''}${surname}`, isNew: false }
}

function SectionHead({ icon, label, count, color }: { icon: 'record' | 'medication' | 'notes' | 'diagnosis'; label: string; count?: number; color: string }) {
  return (
    <View style={styles.secHead}>
      <Icon name={icon} size={14} color={color} />
      <Text style={styles.secHeadText}>{label}</Text>
      {count !== undefined && (
        <View style={styles.countPill}>
          <Text style={styles.countPillText}>{count}</Text>
        </View>
      )}
    </View>
  )
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View>
      {items.map((t, i) => (
        <View key={i} style={styles.bulletRow}>
          <Text style={styles.bulletDot}>{'•'}</Text>
          <Text style={styles.bulletText}>{t}</Text>
        </View>
      ))}
    </View>
  )
}

function VisitCard({ visit, doctor, isLatest, flat }: { visit: Consultation; doctor: Doctor; isLatest: boolean; flat?: boolean }) {
  const steps = [...visit.actionItems, ...visit.nextSteps.filter(s => !visit.actionItems.includes(s))]
  return (
    <View style={[styles.visitCard, flat && { borderWidth: 0, borderRadius: 0, marginBottom: 0 }]}>
      <View style={styles.visitTop}>
        <Text style={styles.visitTitle}>{visit.title}</Text>
        <View style={styles.visitMeta}>
          <Text style={styles.visitDate}>{shortDate(visit.date)} • {ago(visit.date)}</Text>
        </View>
      </View>

      {visit.diagnosis.length > 0 && (
        <View style={styles.visitSection}>
          <SectionHead icon="diagnosis" label={doctor.isMD ? 'Diagnosis' : 'Focus'} color={C.terra} />
          <View style={styles.dxWrap}>
            {visit.diagnosis.map((d, i) => (
              <View key={i} style={styles.dxChip}>
                <Text style={styles.dxText}>{d}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={[styles.visitSection, visit.diagnosis.length > 0 && styles.sectionDivider]}>
        <SectionHead icon="record" label="Note" color={C.muted} />
        <Text style={styles.noteText}>{visit.summary}</Text>
        {!!visit.notes && <Text style={styles.noteSub}>{visit.notes}</Text>}
      </View>

      <View style={[styles.visitSection, styles.sectionDivider]}>
        <SectionHead icon="medication" label="Prescribed Meds" count={visit.prescriptions.length} color={C.green} />
        {visit.prescriptions.length === 0 ? (
          <Text style={styles.noneText}>None prescribed at this visit.</Text>
        ) : (
          visit.prescriptions.map((rx, i) => {
            const tag = medTag(rx.name, visit, CARE_TEAM)
            return (
              <View key={i} style={[styles.medItem, i > 0 && styles.medItemBorder]}>
                <View style={styles.medNameRow}>
                  <Text style={styles.medName}>{rx.name}</Text>
                  <View style={[styles.medTag, tag.isNew ? styles.medTagNew : styles.medTagCont]}>
                    <Text style={[styles.medTagText, { color: tag.isNew ? C.terraDeep : C.greenDeep }]}>{tag.label}</Text>
                  </View>
                </View>
                <Bullets items={[rx.dosage, rx.instructions]} />
              </View>
            )
          })
        )}
      </View>

      <AttachedFiles visit={visit} />

      {steps.length > 0 && (
        <View style={[styles.visitSection, styles.sectionDivider]}>
          <SectionHead icon="notes" label="Next steps" color={C.muted} />
          <Bullets items={steps} />
        </View>
      )}

      {((isLatest && !!doctor.nextConsult) || visit.referredTo.length > 0) && (
        <View style={styles.footChips}>
          {isLatest && !!doctor.nextConsult && (
            <View style={styles.followChip}>
              <Text style={styles.followLabel}>Follow up</Text>
              <Text style={styles.followValue}>{shortDate(doctor.nextConsult)}</Text>
            </View>
          )}
          {visit.referredTo.map((r, i) => (
            <View key={i} style={styles.referChip}>
              <Text style={styles.referLabel}>Referred to</Text>
              <Text style={styles.referValue}>{r}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

// Mock files a doctor attached to a visit. In the real app these are uploaded by the provider
// and saved to the patient's Vault (medical records) automatically. All fictional.
type VisitFile = { name: string; kind: string; size: string }
const VISIT_FILES: Record<string, VisitFile[]> = {
  'Diabetes follow up': [
    { name: 'Prescription, Metformin XR 1000 mg.pdf', kind: 'Prescription', size: '86 KB' },
    { name: 'Lab request, HbA1c and Vitamin B12.pdf', kind: 'Lab request', size: '64 KB' },
    { name: 'Diabetes meal plate guide.pdf', kind: 'Meal plan', size: '412 KB' },
  ],
  'New patient, diabetes diagnosis': [
    { name: 'Prescription, Metformin XR 500 mg.pdf', kind: 'Prescription', size: '82 KB' },
    { name: 'OGTT and HbA1c results.pdf', kind: 'Lab result', size: '138 KB' },
    { name: 'Walking and rice portion guide.pdf', kind: 'Care plan', size: '256 KB' },
  ],
  'PCOS follow up': [
    { name: 'Pelvic ultrasound report.pdf', kind: 'Imaging', size: '1.2 MB' },
    { name: 'Prescription, combined pill refill.pdf', kind: 'Prescription', size: '79 KB' },
  ],
  'Irregular periods, PCOS diagnosis': [
    { name: 'Prescription, combined pill.pdf', kind: 'Prescription', size: '80 KB' },
    { name: 'OGTT lab request.pdf', kind: 'Lab request', size: '61 KB' },
    { name: 'Referral letter to Endocrinology.pdf', kind: 'Referral', size: '94 KB' },
  ],
  'Acne and hair growth consult': [
    { name: 'Prescription, Spironolactone.pdf', kind: 'Prescription', size: '84 KB' },
    { name: 'Skin care routine sheet.pdf', kind: 'Care plan', size: '188 KB' },
  ],
  'Low back pain, session 6 of 8': [
    { name: 'Home exercise program, week 5 and 6.pdf', kind: 'Therapy program', size: '640 KB' },
    { name: 'Progress note, session 6.pdf', kind: 'Visit note', size: '72 KB' },
    { name: 'Clearance letter for light strength training.pdf', kind: 'Clearance', size: '58 KB' },
  ],
  'Initial assessment, low back pain': [
    { name: 'Physical therapy program, 8 sessions.pdf', kind: 'Therapy program', size: '520 KB' },
    { name: 'Initial assessment report.pdf', kind: 'Assessment', size: '210 KB' },
  ],
  'Training plan, back to the gym': [
    { name: '4-week training plan.pdf', kind: 'Training plan', size: '740 KB' },
    { name: 'Exercise swaps while recovering.pdf', kind: 'Training plan', size: '310 KB' },
  ],
}
function visitFiles(visit: Consultation): VisitFile[] {
  return VISIT_FILES[visit.title] || []
}

function AttachedFiles({ visit }: { visit: Consultation }) {
  const files = visitFiles(visit)
  if (files.length === 0) return null
  return (
    <View style={[styles.visitSection, styles.sectionDivider]}>
      <SectionHead icon="record" label="Attached files" count={files.length} color={C.green} />
      {files.map((f, i) => (
        <TouchableOpacity
          key={i}
          style={[styles.fileRow, i > 0 && { marginTop: 8 }]}
          onPress={() => Alert.alert(f.name, 'Saved in your Vault under Medical Records.')}
          accessibilityRole="button"
          accessibilityLabel={`Open ${f.name}`}
        >
          <View style={styles.fileIcon}><Icon name="record" size={18} color={C.green} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fileName} numberOfLines={2}>{f.name}</Text>
            <Text style={styles.fileMeta}>{f.kind} · {f.size}</Text>
          </View>
          <Icon name="forward" size={16} color={C.muted} />
        </TouchableOpacity>
      ))}
      <Text style={styles.fileNote}>Your doctor attached these. They are saved to your Vault.</Text>
    </View>
  )
}

// Sample Vault records created from the files each doctor attached to a visit.
const KIND_TO_TYPE: Record<string, string> = {
  'Prescription': 'prescription', 'Lab result': 'lab', 'Imaging': 'imaging',
  'Visit note': 'consultation', 'Assessment': 'consultation', 'Referral': 'consultation', 'Clearance': 'consultation',
}
export function getDoctorRecords() {
  const out: any[] = []
  CARE_TEAM.forEach((doc) => {
    doc.consultations.forEach((v) => {
      const mm = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(v.date)
      const mi = mm ? ['january','february','march','april','may','june','july','august','september','october','november','december'].indexOf(mm[1].toLowerCase()) : -1
      const iso = mm && mi >= 0 ? `${mm[3]}-${String(mi + 1).padStart(2, '0')}-${String(Number(mm[2])).padStart(2, '0')}` : ''
      visitFiles(v).forEach((f, i) => {
        out.push({
          id: `dr-${doc.name}-${v.title}-${i}`.replace(/\s+/g, '-'),
          lab_facility: doc.name,
          record_date: iso,
          status: 'done',
          created_at: iso,
          record_type: KIND_TO_TYPE[f.kind] || 'other',
          title: f.name.replace(/\.pdf$/i, ''),
          summary: `${f.kind} from your ${v.title.toLowerCase()} visit with ${doc.name}.`,
          details: { provider_name: doc.name, shared_by_doctor: true, medications: [] },
          page_urls: null,
        })
      })
    })
  })
  return out
}

function VisitRow({ visit, onOpen, grouped }: { visit: Consultation; onOpen: () => void; grouped?: boolean }) {
  return (
    <TouchableOpacity style={[styles.visitRow, grouped && styles.visitRowGrouped]} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${visit.title}, ${visit.date}`}>
      <View style={{ flex: 1 }}>
        <Text style={styles.visitTitle}>{visit.title}</Text>
        {visit.diagnosis.length > 0 && (
          <Text style={styles.rowDx} numberOfLines={1}>{visit.diagnosis.join(', ')}</Text>
        )}
        <View style={styles.visitMeta}>
          <Text style={styles.visitDate}>{shortDate(visit.date)} • {ago(visit.date)}</Text>
          {visitFiles(visit).length > 0 && (
            <View style={styles.medPill}>
              <Text style={styles.agoText}>{visitFiles(visit).length} file{visitFiles(visit).length > 1 ? 's' : ''}</Text>
            </View>
          )}
          {visit.prescriptions.length > 0 && (
            <View style={styles.medPill}>
              <Text style={styles.agoText}>{visit.prescriptions.length} med{visit.prescriptions.length > 1 ? 's' : ''}</Text>
            </View>
          )}
        </View>
      </View>
      <Icon name="forward" size={18} color={C.muted} />
    </TouchableOpacity>
  )
}

// Dark green fade on the left of the banner so the white text stays readable over the white coats.
// Measures the card so the fade always reaches the bottom, even when the text wraps to more lines.
function BannerFade() {
  const [size, setSize] = useState({ w: 0, h: 0 })
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 && (
        <Svg width={size.w} height={size.h}>
          <Defs>
            <LinearGradient id="bannerFade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#1F3A24" stopOpacity="0.92" />
              <Stop offset="0.5" stopColor="#1F3A24" stopOpacity="0.75" />
              <Stop offset="0.75" stopColor="#1F3A24" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width={size.w} height={size.h} fill="url(#bannerFade)" />
        </Svg>
      )}
    </View>
  )
}

function HeaderBar({ onBack, top }: { onBack: () => void; top?: boolean }) {
  const embedded = useContext(EmbeddedCtx) && !!top
  if (embedded) return null
  return (
    <View style={[styles.headerRow, embedded && { justifyContent: 'flex-end' }]}>
      <TouchableOpacity onPress={onBack} style={[styles.backBtn, embedded && { display: 'none' }]} accessibilityRole="button" accessibilityLabel="Back">
        <Icon name="back" size={18} color={C.ink} />
      </TouchableOpacity>
      <Text style={[styles.titleCenter, embedded && { display: 'none' }]} pointerEvents="none">Care Team</Text>
      <View style={styles.headerActions}>
        <TouchableOpacity style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Settings">
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <Circle cx={12} cy={12} r={3} />
          </Svg>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Search">
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={11} cy={11} r={8} />
            <Path d="m21 21-4.3-4.3" />
          </Svg>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const RAIL = '#5C7340'
const RAIL_LINE = '#383A33'

// Visits for one provider. Hierarchy comes from indent and spacing: visit cards sit under the doctor's card.
function LaneBody({ doctor, onOpen, children }: { doctor: Doctor; onOpen: (visit: Consultation, index: number) => void; children: React.ReactNode }) {
  return (
    <View style={styles.laneBody}>
      <View style={styles.visitBlock}>
        {doctor.consultations.map((visit, i) => (
          <View key={visit.date} style={[styles.visitWrap, i > 0 && styles.visitDivider]}>
            <View style={[styles.visitDot, i > 0 && { backgroundColor: '#B9B4A8' }]} pointerEvents="none" />
            <VisitRow grouped visit={visit} onOpen={() => onOpen(visit, i)} />
          </View>
        ))}
      </View>
      {children}
    </View>
  )
}

type Bio = { headline: string; about: string; credentials: string[]; affiliations: string[]; languages: string; years: string }
// Sample biographies for the demo care team. Replace with the provider's own Bridgette profile when live.
const BIOS: Record<string, Bio> = {
  'Dr. Raymond Uy': { headline: 'Endocrinologist, diabetes and thyroid care', about: 'Dr. Uy helps patients manage diabetes, thyroid conditions and hormone concerns with a steady, step-by-step plan. He explains lab results in plain Taglish and works closely with your other doctors.', credentials: ['Doctor of Medicine, University of the Philippines', 'Internal Medicine residency', 'Fellowship in Endocrinology, Diabetes and Metabolism', 'Diplomate, Philippine Society of Endocrinology'], affiliations: ['Makati Medical Center', 'BGC Diabetes and Endocrine Clinic'], languages: 'English, Filipino', years: '14 years in practice' },
  'Dr. Patricia Lim-Aquino': { headline: 'Obstetrician-Gynecologist, women\'s health', about: 'Dr. Lim-Aquino cares for women through every stage, from PCOS and cycle concerns to pregnancy planning and prenatal care.', credentials: ['Doctor of Medicine, University of Santo Tomas', 'Residency in Obstetrics and Gynecology', 'Diplomate, Philippine Obstetrical and Gynecological Society'], affiliations: ['St. Luke\'s Medical Center Global City', 'Women\'s Health Clinic, Taguig'], languages: 'English, Filipino', years: '11 years in practice' },
  'Dr. Bianca Reyes-Tan': { headline: 'Dermatologist, hormonal skin and hair concerns', about: 'Dr. Reyes-Tan treats acne, hair and pigmentation concerns, including those linked to hormonal and metabolic conditions, with plans that fit your daily routine.', credentials: ['Doctor of Medicine, Ateneo School of Medicine and Public Health', 'Residency in Dermatology', 'Diplomate, Philippine Dermatological Society'], affiliations: ['The Medical City', 'Skin and Hair Clinic, Ortigas'], languages: 'English, Filipino', years: '9 years in practice' },
  'Mark Dizon, PT': { headline: 'Physical therapist, movement and recovery', about: 'Mark builds safe, realistic exercise programs that help patients move better and stay consistent between visits.', credentials: ['Bachelor of Science in Physical Therapy', 'Licensed Physical Therapist, Philippines', 'Certified in therapeutic exercise for metabolic health'], affiliations: ['Active Life Rehab, Pasig'], languages: 'English, Filipino', years: '8 years in practice' },
  'Coach Jessa Villareal': { headline: 'Fitness coach, strength and everyday activity', about: 'Coach Jessa helps patients build strength and daily activity habits that work with their care plan.', credentials: ['Certified Personal Trainer', 'Women\'s strength and conditioning certification'], affiliations: ['Bridgette Founding Coach'], languages: 'English, Filipino', years: '6 years coaching' },
}

function ProviderProfileScreen({ doctor, onBack, onMessage, onShare, onBook, onRefer }: { doctor: Doctor; onBack: () => void; onMessage: () => void; onShare: () => void; onBook: () => void; onRefer: () => void }) {
  const bio = BIOS[doctor.name] || { headline: doctor.role, about: '', credentials: [], affiliations: [], languages: '', years: '' }
  const visits = doctor.consultations.length
  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={[styles.bioFlat, styles.visitBlock]}><Text style={styles.bioTitle}>{title}</Text>{children}</View>
  )
  const inset = useContext(ChromeInsetCtx)
  return (
    <View style={styles.container}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#F5F2EC' }} />
      <ScrollView style={styles.content} contentContainerStyle={{ paddingTop: inset.top, paddingBottom: 40 + inset.bottom, gap: 12 }} showsVerticalScrollIndicator={false}>
        <View style={styles.lane}>
          <View style={[styles.laneHead, styles.laneHeadGrouped, { flexDirection: 'column', alignItems: 'stretch', gap: 12 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <Avatar name={doctor.name} />
              <View style={{ flex: 1 }}>
                <Text style={styles.laneName}>{(doctor.isMD ? `${doctor.name}, MD` : doctor.name) + (doctor.creds ? `, ${doctor.creds}` : '')}</Text>
                <Text style={styles.laneRole}>{doctor.role.toUpperCase()}{doctor.isMD ? '' : ', NON-MD'}</Text>
                <Text style={styles.bioHeadline}>{bio.headline}</Text>
              </View>
            </View>
            <View style={styles.bioActionsRow}>
              {([
                ['share', 'Share', onShare],
                ['message', 'Message', onMessage],
                ['bookappt', 'Book', onBook],
                ['refer', 'Refer', onRefer],
              ] as [string, string, () => void][]).map(([icon, label, fn], i) => (
                <TouchableOpacity key={label} style={[styles.actBtn, styles.actBtnSm, i === 0 && styles.actBtnPrimary]} onPress={fn} accessibilityRole="button" accessibilityLabel={label}>
                  <Icon name={icon as any} size={18} color={i === 0 ? '#fff' : C.greenDeep} />
                  <Text style={[styles.actText, i === 0 && { color: '#fff' }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <View style={[styles.bioFlat, styles.visitBlock, { flexDirection: 'row', gap: 24 }]}>
            <View><Text style={styles.bioStatNum}>{visits}</Text><Text style={styles.bioStatLabel}>Visits with you</Text></View>
            {!!bio.years && <View><Text style={styles.bioStatNum}>{bio.years.split(' ')[0]}</Text><Text style={styles.bioStatLabel}>{bio.years.split(' ').slice(1).join(' ')}</Text></View>}
          </View>
          {!!bio.about && <Section title="About"><Text style={styles.bioBody}>{bio.about}</Text></Section>}
          {bio.credentials.length > 0 && (
            <Section title="Credentials">
              {bio.credentials.map(c => <View key={c} style={styles.bioRow}><View style={styles.bioDot} /><Text style={styles.bioBody}>{c}</Text></View>)}
            </Section>
          )}
          {bio.affiliations.length > 0 && (
            <Section title="Where they practice">
              {bio.affiliations.map(c => <View key={c} style={styles.bioRow}><View style={styles.bioDot} /><Text style={styles.bioBody}>{c}</Text></View>)}
            </Section>
          )}
          {!!bio.languages && <Section title="Languages"><Text style={styles.bioBody}>{bio.languages}</Text></Section>}
        </View>
        <Text style={[styles.sheetNote, { paddingHorizontal: 4 }]}>Sample profile for the demo. You decide what this provider can see.</Text>
      </ScrollView>
    </View>
  )
}

function VisitDetail({ visit, doctor, isLatest, onBack, onViewProfile }: { visit: Consultation; doctor: Doctor; isLatest: boolean; onBack: () => void; onViewProfile: () => void }) {
  const embedded = useContext(EmbeddedCtx)
  const inset = useContext(ChromeInsetCtx)
  return (
    <View style={styles.container}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#F5F2EC' }} />
      <ScrollView style={styles.content} contentContainerStyle={{ paddingTop: inset.top, paddingBottom: 40 + inset.bottom }} showsVerticalScrollIndicator={false}>
        <View style={styles.lane}>
        <View style={[styles.laneHead, styles.laneHeadGrouped]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={doctor.name} />
            <View style={{ flex: 1 }}>
              <Text style={styles.laneName}>{(doctor.isMD ? `${doctor.name}, MD` : doctor.name) + (doctor.creds ? `, ${doctor.creds}` : '')}</Text>
              <Text style={styles.laneRole}>{doctor.role.toUpperCase()}{doctor.isMD ? '' : ', NON-MD'}</Text>
              <View style={styles.followRow}>
                <FollowUp doctor={doctor} />
                <TouchableOpacity style={styles.profileBtnSm} onPress={onViewProfile} accessibilityRole="button" accessibilityLabel={`View ${doctor.name}'s profile`}>
                  <Text style={styles.profileBtnSmText}>View Profile</Text>
                  <Icon name="forward" size={12} color="#4F5048" />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
          <View style={styles.visitBlock}>
            <VisitCard flat visit={visit} doctor={doctor} isLatest={isLatest} />
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

// Latest visit across the whole care team. The dashboard card reads this so it always matches this page.
export function getRecentNote() {
  let best: { doctor: Doctor; visit: Consultation; time: number } | null = null
  for (const doctor of CARE_TEAM) {
    for (const visit of doctor.consultations) {
      const d = parseDate(visit.date)
      const t = d ? d.getTime() : 0
      if (!best || t > best.time) best = { doctor, visit, time: t }
    }
  }
  if (!best) return null
  return {
    doctorName: best.doctor.name,
    role: best.doctor.role,
    title: best.visit.title,
    date: best.visit.date,
    snippet: best.visit.summary || best.visit.notes,
    photo: PHOTOS[best.doctor.name] || null,
  }
}

// Follow-up reminders the care team set, soonest first. Overdue ones come first so they are not missed.
export function getFollowUps() {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return CARE_TEAM
    .filter(d => !!d.nextConsult && !!parseDate(d.nextConsult))
    .map(d => {
      const date = parseDate(d.nextConsult) as Date
      const days = Math.round((date.getTime() - today.getTime()) / 86400000)
      const last = d.consultations[0]
      return {
        doctorName: d.name,
        role: d.role,
        isMD: d.isMD,
        date: d.nextConsult,
        month: monthDay(d.nextConsult).split(' ')[0],
        day: String(date.getDate()),
        days,
        overdue: days < 0,
        when: followUpText(d.nextConsult).text,
        reason: last?.title || '',
        photo: PHOTOS[d.name] || null,
      }
    })
    .sort((a, b) => a.days - b.days)
}

// Notes a doctor wrote through a share link and the patient accepted. They join the care team as their own provider.
export function providerFullName(n: any) {
  const md = String(n?.provider_profession || '').toLowerCase() === 'physician' && !!n?.provider_prc && !/,\s*MD/i.test(n?.provider_name || '')
  return String(n?.provider_name || '') + (md ? ', MD' : '') + (n?.provider_credentials ? `, ${n.provider_credentials}` : '')
}

const NIL_LINK = '00000000-0000-0000-0000-000000000000'

const LONG_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
function parseLongDate(s: string) {
  const m = /^\s*([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(s || '')
  if (m) { const i = LONG_MONTHS.indexOf(m[1].toLowerCase()); if (i >= 0) return new Date(+m[3], i, +m[2]).getTime() }
  const p = Date.parse(s)
  return isNaN(p) ? 0 : p
}

// Conditions and visits from the Care Team, for the Medical History timeline.
export function careTeamHistory() {
  const visits: { doctor: string; role: string; title: string; date: string; ts: number; diagnosis: string[]; fromShare: boolean; status?: string }[] = []
  CARE_TEAM.forEach((d) => d.consultations.forEach((c) => visits.push({ doctor: d.name, role: d.role, title: c.title, date: c.date, ts: parseLongDate(c.date), diagnosis: c.diagnosis || [], fromShare: !!d.fromShare, status: c.conditionStatus })))
  const key = (n: string) => n.toLowerCase().split(' (')[0].trim()
  const link = (name: string) => {
    const k = key(name)
    const hits = visits.filter((v) => v.diagnosis.some((x) => x.toLowerCase().includes(k))).sort((a, b) => a.ts - b.ts)
    return hits[0]
  }
  const conditions: { name: string; year: string; status: 'current' | 'past'; doctor?: string; visitTitle?: string; doctorStatus?: string }[] = []
  const latestStatus = (name: string) => { const k = key(name); return visits.filter((v) => v.status && v.diagnosis.some((x) => x.toLowerCase().includes(k))).sort((a, b) => b.ts - a.ts)[0]?.status }
  PATIENT_CONDITIONS.forEach((c) => { const v = link(c.name); conditions.push({ ...c, status: 'current', doctor: v?.doctor, visitTitle: v?.title, doctorStatus: latestStatus(c.name) }) })
  PAST_CONDITIONS.forEach((c) => { const v = link(c.name); conditions.push({ ...c, status: 'past', doctor: v?.doctor, visitTitle: v?.title, doctorStatus: latestStatus(c.name) }) })
  // Diagnoses written by real doctors (share links and visits you added) are pulled in automatically.
  visits.filter((v) => v.fromShare).forEach((v) => v.diagnosis.forEach((dx) => {
    const k = key(dx)
    if (!k || conditions.some((c) => key(c.name) === k)) return
    conditions.push({ name: dx, year: String(new Date(v.ts || Date.now()).getFullYear()), status: 'current', doctor: v.doctor, visitTitle: v.title, doctorStatus: v.status })
  }))
  return { conditions, visits }
}

export async function syncSharedNotes(patientId: string) {
  try {
    const { data } = await supabase.from('share_notes').select('*').eq('patient_id', patientId).eq('status', 'accepted').order('created_at', { ascending: false })
    for (let i = CARE_TEAM.length - 1; i >= 0; i--) if (CARE_TEAM[i].fromShare) CARE_TEAM.splice(i, 1)
    const by: Record<string, any[]> = {}
    ;(data || []).forEach((r: any) => { (by[r.provider_name] = by[r.provider_name] || []).push(r) })
    const long = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    Object.keys(by).forEach((name) => {
      const rows = by[name]
      const r0 = rows[0]
      const mine = rows.every((r: any) => r.link_id === NIL_LINK)
      const md = /,\s*MD\.?$/i.test(name) || String(r0.provider_profession).toLowerCase() === 'physician'
      CARE_TEAM.push({
        role: r0.provider_specialty || r0.provider_profession,
        name: (md && !/^dr\.?\s/i.test(name) ? 'Dr. ' : '') + name.replace(/,\s*MD\.?$/i, ''),
        creds: r0.provider_credentials || undefined,
        isMD: md,
        recentConsult: long(r0.created_at),
        nextConsult: '',
        icon: 'doctor', color: '#C4611A', bg: '#FBEBDD',
        fromShare: true,
        mine,
        consultations: rows.map((r: any) => ({
          title: r.title || 'Note from ' + name, date: long(r.created_at),
          conditionStatus: r.condition_status || undefined, diagnosis: r.diagnosis ? [r.diagnosis + (r.condition_status ? ', ' + String(r.condition_status).toLowerCase() : '')] : [], summary: r.provider_subspecialty ? 'Subspecialty: ' + r.provider_subspecialty : '', notes: r.note,
          actionItems: [],
          prescriptions: (Array.isArray(r.meds) ? r.meds : []).map((m: any) => ({ name: m.name, dosage: m.dose || '', instructions: [m.frequency, m.until ? 'until ' + m.until : ''].filter(Boolean).join(', ') })),
          nextSteps: [], referredTo: [],
        })),
      })
    })
  } catch {}
}

export default function ShareLinkScreen({ onBack, onReviewNote }: { onBack: () => void; onReviewNote?: (note: any) => void }) {
  const inset = useContext(ChromeInsetCtx)
  const session = useAuthStore((state) => state.session)
  const [links, setLinks] = useState<ShareLink[]>([])
  const [pendingNotes, setPendingNotes] = useState<any[]>([])
  const [linkViews, setLinkViews] = useState<any[]>([])
  const [linkNotes, setLinkNotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterType>('all')
  const [condTab, setCondTab] = useState<'current' | 'past' | 'surgery'>('current')
  const [surgeryList, setSurgeryList] = useState<{ id: string; procedure: string; surgery_year: number }[]>([])
  useEffect(() => {
    const uid = session?.user.id
    if (!uid) return
    supabase.from('surgeries').select('id, procedure, surgery_year').eq('patient_id', uid).order('surgery_year', { ascending: false }).then(({ data }) => setSurgeryList((data as any) || []))
  }, [session])
  const [specialty, setSpecialty] = useState<string>('all')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [openVisit, setOpenVisit] = useState<{ doctor: Doctor; visit: Consultation; isLatest: boolean } | null>(null)

  // Bridgette share modal
  const [showBridgetteModal, setShowBridgetteModal] = useState(false)
  const [shareDoctor, setShareDoctor] = useState<Doctor | null>(null)
  const [profileDoctor, setProfileDoctor] = useState<Doctor | null>(() => {
    const n = pendingProfile.name
    pendingProfile.name = null
    return (n && CARE_TEAM.find((d) => d.name === n)) || null
  })
  // The header back arrow and swipe-back close the profile or visit first, then leave the page.
  useEffect(() => {
    subBack.current = () => {
      if (profileDoctor) { setProfileDoctor(null); return true }
      if (openVisit) { setOpenVisit(null); return true }
      return false
    }
    return () => { subBack.current = null }
  }, [profileDoctor, openVisit])
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Archived providers: hidden from the list and from sharing, notes stay saved, restorable any time
  const [archived, setArchived] = useState<string[]>([])
  useEffect(() => {
    const uid = session?.user.id
    if (!uid) return
    supabase.from('profiles').select('*').eq('id', uid).maybeSingle().then(({ data }) => {
      const a = (data as any)?.settings?.archived_providers
      if (Array.isArray(a)) setArchived(a.filter((x: any) => typeof x === 'string'))
    })
  }, [session?.user.id])
  async function saveArchived(next: string[]) {
    setArchived(next)
    const uid = session?.user.id
    if (!uid) return
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
    const current = ((data as any)?.settings || {}) as Record<string, any>
    const { error } = await supabase.from('profiles').update({ settings: { ...current, archived_providers: next } }).eq('id', uid)
    if (error) console.log('archive save failed:', error.message)
  }
  function confirmArchive(name: string) {
    Alert.alert(`Archive ${name}?`, 'They move out of your care team list and are left out of anything you share. Their notes stay saved, and you can restore them anytime from these settings.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', onPress: () => saveArchived([...archived, name]) },
    ])
  }
  const [hideNotes, setHideNotes] = useState(false)
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'specialty'>('recent')
  const [includeLifestyle, setIncludeLifestyle] = useState(false)
  const [shareMode, setShareMode] = useState<'link' | 'live'>('link')

  // External share modals
  const [showExternalModal, setShowExternalModal] = useState(false)
  const [showExternalLifestyleModal, setShowExternalLifestyleModal] = useState(false)
  const [shareDays, setShareDays] = useState(30)
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const [addOpen, setAddOpen] = useState(false)
  const [avName, setAvName] = useState('')
  const [avSpec, setAvSpec] = useState('')
  const [avDate, setAvDate] = useState(new Date())
  const [avTitle, setAvTitle] = useState('')
  const [avDx, setAvDx] = useState('')
  const [avNote, setAvNote] = useState('')
  const [avBusy, setAvBusy] = useState(false)
  const [avFiles, setAvFiles] = useState<{ uri: string; mime: string; name: string }[]>([])
  function pickVisitFile() {
    Alert.alert('Add an attachment', undefined, [
      { text: 'Take a photo', onPress: () => runPick('camera') },
      { text: 'Choose a photo', onPress: () => runPick('library') },
      { text: 'Choose a file', onPress: () => runPick('file') },
      { text: 'Cancel', style: 'cancel' },
    ])
  }
  function runPick(src: 'camera' | 'library' | 'file') {
    setAddOpen(false)
    setTimeout(async () => {
      try {
        let f: { uri: string; mime: string; name: string } | null = null
        if (src === 'file') {
          const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true })
          if (!r.canceled && r.assets?.[0]) f = { uri: r.assets[0].uri, mime: r.assets[0].mimeType || 'application/pdf', name: r.assets[0].name || 'File' }
        } else {
          const perm = src === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
          if (!perm.granted) Alert.alert('Permission needed', 'Allow access in Settings to add a photo.')
          else {
            const r = src === 'camera' ? await ImagePicker.launchCameraAsync({ quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
            if (!r.canceled && r.assets?.[0]) f = { uri: r.assets[0].uri, mime: 'image/jpeg', name: 'Photo.jpg' }
          }
        }
        if (f) { const ff = f; setAvFiles((all) => [...all, ff]) }
      } catch {}
      setTimeout(() => setAddOpen(true), 350)
    }, 400)
  }
  async function saveMyVisit() {
    const uid = session?.user.id
    const name = avName.trim(), title = avTitle.trim(), note = avNote.trim()
    if (!uid) return
    if (!name || !title) { Alert.alert('Add the details', 'Type the provider name and what the visit was for.'); return }
    setAvBusy(true)
    const { error } = await supabase.from('share_notes').insert({
      link_id: NIL_LINK, patient_id: uid, provider_name: name, provider_profession: avSpec.trim() || 'Provider', provider_specialty: avSpec.trim() || null,
      title, note: note || title, diagnosis: avDx.trim() || null, status: 'accepted', created_at: avDate.toISOString(),
    })
    if (error) { setAvBusy(false); Alert.alert('Could not save', error.message); return }
    let failed = 0
    for (let i = 0; i < avFiles.length; i++) {
      const f = avFiles[i]
      try {
        const isPdf = /pdf/i.test(f.mime)
        const ext = isPdf ? 'pdf' : 'jpg'
        const path = `${uid}/${Date.now()}_visit${i + 1}.${ext}`
        const ab = await (await fetch(f.uri)).arrayBuffer()
        const up = await supabase.storage.from('medical-records').upload(path, ab, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' })
        if (up.error) throw new Error('upload')
        const ins = await supabase.from('medical_records').insert({
          patient_id: uid, photo_url: path, page_urls: [path], status: 'verified', lab_facility: name,
          record_date: avDate.toISOString().slice(0, 10), record_type: 'other', title: f.name === 'Photo.jpg' ? `${title}` : f.name, summary: null,
          details: { added_by_patient: true, provider_name: name, kind: 'Visit attachment' },
        })
        if (ins.error) throw new Error('insert')
      } catch { failed++ }
    }
    setAvBusy(false)
    if (failed) Alert.alert('Visit saved', `${failed} file${failed > 1 ? 's' : ''} could not be added to your vault. Try adding ${failed > 1 ? 'them' : 'it'} again from Medical Records.`)
    setAvFiles([])
    setAddOpen(false); setAvName(''); setAvSpec(''); setAvTitle(''); setAvDx(''); setAvNote(''); setAvDate(new Date())
    await syncSharedNotes(uid); setTick((n) => n + 1)
  }
  const [inc, setInc] = useState({ labs: true, meds: true, records: true })
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickType, setPickType] = useState<'all' | 'md' | 'non'>('all')
  const [pickSpec, setPickSpec] = useState('all')
  const noteKey = (d: Doctor, c: Consultation) => `${d.name}|${c.title}|${c.date}`
  const isPicked = (k: string) => picked[k] !== false
  const totalNotes = CARE_TEAM.reduce((n, d) => n + d.consultations.length, 0)
  const pickedCount = CARE_TEAM.reduce((n, d) => n + d.consultations.filter((c) => isPicked(noteKey(d, c))).length, 0)
  const setMany = (keys: string[], on: boolean) => setPicked((s) => { const n = { ...s }; keys.forEach((k) => { n[k] = on }); return n })
  const [copied, setCopied] = useState(false)
  async function copyLink(url: string) {
    const ok = await copyText(url)
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); if (!linkUrl) Alert.alert('Link copied', 'You can paste it into a message or email.') }
    else Alert.alert('Could not copy', 'Tap Share instead and choose Copy.')
  }
  const copyIcon = (c: string) => (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={9} y={9} width={12} height={12} rx={2} />
      <Path d="M5 15V5a2 2 0 0 1 2-2h8" />
    </Svg>
  )
  const [consentChecked, setConsentChecked] = useState(false)
  const [includeLifestyleExternal, setIncludeLifestyleExternal] = useState(false)

  useEffect(() => {
    if (session?.user.id) {
      syncSharedNotes(session.user.id).then(() => setTick((n) => n + 1))
      supabase.from('share_notes').select('*').eq('patient_id', session.user.id).eq('status', 'pending').order('created_at', { ascending: false }).then(({ data }) => setPendingNotes(data || []))
    }
    fetchLinks()
    const timer = setInterval(() => {
      fetchLinks()
      if (session?.user.id) supabase.from('share_notes').select('*').eq('patient_id', session.user.id).eq('status', 'pending').order('created_at', { ascending: false }).then(({ data }) => setPendingNotes(data || []))
    }, 8000)
    return () => clearInterval(timer)
  }, [])

  async function fetchLinks() {
    const { data } = await supabase
      .from('share_links')
      .select('*')
      .eq('patient_id', session?.user.id)
      .order('created_at', { ascending: false })
    if (data) setLinks(data)
    if (session?.user.id) {
      const [v, n] = await Promise.all([
        supabase.from('share_link_views').select('*').eq('patient_id', session.user.id).order('created_at', { ascending: false }),
        supabase.from('share_notes').select('*').eq('patient_id', session.user.id).order('created_at', { ascending: false }),
      ])
      setLinkViews(v.data || [])
      setLinkNotes(n.data || [])
    }
    setLoading(false)
  }

  function openConsultation(doctor: Doctor) {
    setConsultationDoctor(doctor)
    setConsultationDetail(doctor.consultations[0])
    setShowConsultationScreen(true)
  }

  function openBridgetteShare(doctor: Doctor) {
    setShareDoctor(doctor)
    setIncludeLifestyle(false)
    setShareMode('link')
    setShowBridgetteModal(true)
  }

  function openExternalShare() {
    setConsentChecked(false)
    setIncludeLifestyleExternal(false)
    setShowExternalModal(true)
  }

  // What the doctor receives is frozen at the moment of sending: care team and conditions as the patient sees them now.
  // Surgeries and vaccines are read fresh each time a link is made.
  async function loadExtras() {
    const uid = session?.user.id
    const empty = { surgeries: [] as any[], vaccines: [] as any[] }
    if (!uid) return empty
    try {
      const [sg, vc] = await Promise.all([
        supabase.from('surgeries').select('procedure, surgery_year, surgery_month, hospital').eq('patient_id', uid).order('surgery_year', { ascending: false }),
        supabase.from('vaccinations').select('vaccine_name, dose_label, given_on, next_due_on, facility').eq('patient_id', uid).order('given_on', { ascending: false }),
      ])
      return { surgeries: (sg.data as any[]) || [], vaccines: (vc.data as any[]) || [] }
    } catch { return empty }
  }
  const buildSnapshot = (extra: { surgeries: any[]; vaccines: any[] } = { surgeries: [], vaccines: [] }) => ({
    surgeries: inc.meds ? extra.surgeries : [],
    vaccines: inc.meds ? extra.vaccines : [],
    conditions: inc.meds ? PATIENT_CONDITIONS.map((c) => ({ ...c, status: 'current' })).concat(PAST_CONDITIONS.map((c) => ({ ...c, status: 'past' }))) : [],
    care_team: CARE_TEAM.filter((d) => !archived.includes(d.name)).map((d) => ({
      name: d.name, creds: d.creds || null, from_share: !!d.fromShare && !d.mine, photo: PHOTO_FILES[d.name] ? `https://bridgette.com.ph/doctor-photos/${PHOTO_FILES[d.name]}` : null, role: d.role, is_md: d.isMD, last_seen: d.recentConsult, follow_up: d.nextConsult,
      visits: d.consultations.filter((c) => isPicked(noteKey(d, c))).map((c) => ({ title: c.title, date: c.date, diagnosis: c.diagnosis, summary: c.summary, notes: c.notes, prescriptions: inc.meds ? c.prescriptions : [], next_steps: c.nextSteps, actions: c.actionItems })),
    })).filter((d) => d.visits.length > 0),
  })
  // iOS drops an Alert raised while a Modal is still closing, so wait a moment.
  const showShareErr = (msg: string) => setTimeout(() => Alert.alert('Could not create the link', msg), 600)
  const expiryIso = () => new Date(Date.now() + shareDays * 86400000).toISOString()
  const expiryChips = (
    <View style={{ marginTop: 14 }}>
      <Text style={styles.toggleLabel}>Link stays open for</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {[7, 14, 30, 90].map((d) => (
          <TouchableOpacity key={d} onPress={() => setShareDays(d)} accessibilityRole="radio" accessibilityState={{ selected: shareDays === d }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, borderWidth: 1, borderColor: shareDays === d ? '#5C7340' : '#E5DFD3', backgroundColor: shareDays === d ? '#5C7340' : '#fff' }}>
            <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: shareDays === d ? '#fff' : '#45463F' }}>{d} days</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  )

  async function handleBridgetteShare() {
    if (!shareDoctor) return
    setCreating(shareDoctor.name)
    setShowBridgetteModal(false)
    try {
      const extra = await loadExtras()
      const existing = links.find(l => l.label === shareDoctor.name && l.is_active)
      let token = existing?.token
      if (!existing) {
        const { data, error } = await supabase
          .from('share_links')
          .insert({
            patient_id: session?.user.id,
            label: shareDoctor.name,
            includes_lifestyle: includeLifestyle,
            includes_diagnoses: false,
            includes_labs: inc.labs,
            includes_meds: inc.meds,
            includes_records: inc.records,
            expires_at: expiryIso(),
            snapshot: buildSnapshot(extra),
          })
          .select()
          .single()
        if (error) { console.warn('share_links insert', error); showShareErr(error.message); return }
        token = data.token
        await fetchLinks()
      }
      const url = `https://share.bridgette.com.ph/${token}`
      setTimeout(() => setLinkUrl(url), 500)
    } catch (e: any) {
      console.warn('share link', e)
      showShareErr(e?.message || 'Could not share link.')
    } finally {
      setCreating(null)
    }
  }

  function handleConsentProceed() {
    if (!consentChecked) {
      Alert.alert('Please check the box to confirm you understand and consent.')
      return
    }
    setShowExternalModal(false)
    setTimeout(() => setShowExternalLifestyleModal(true), 300)
  }

  async function handleExternalShare() {
    setCreating('external')
    setShowExternalLifestyleModal(false)
    try {
      const extra = await loadExtras()
      const { data, error } = await supabase
        .from('share_links')
        .insert({
          patient_id: session?.user.id,
          label: 'External Provider',
          includes_lifestyle: includeLifestyleExternal,
          includes_diagnoses: false,
          includes_labs: inc.labs,
          includes_meds: inc.meds,
          includes_records: inc.records,
          expires_at: expiryIso(),
          snapshot: buildSnapshot(extra),
        })
        .select()
        .single()
      if (error) { console.warn('share_links insert', error); showShareErr(error.message); return }
      await fetchLinks()
      const url = `https://share.bridgette.com.ph/${data.token}`
      setTimeout(() => setLinkUrl(url), 500)
    } catch (e: any) {
      console.warn('share link', e)
      showShareErr(e?.message || 'Could not share link.')
    } finally {
      setCreating(null)
    }
  }

  async function deactivateLink(id: string) {
    Alert.alert('Revoke access?', 'The doctor will no longer be able to view your records.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Revoke', style: 'destructive',
        onPress: async () => {
          await supabase.from('share_links').update({ is_active: false }).eq('id', id)
          fetchLinks()
        }
      }
    ])
  }

  function formatExpiry(date: string) {
    const d = new Date(date)
    const now = new Date()
    const daysLeft = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    if (daysLeft < 0) return 'Expired'
    if (daysLeft === 0) return 'Expires today'
    return `Expires in ${daysLeft} days`
  }

  function getLinkForDoctor(name: string) {
    return links.find(l => l.label === name && l.is_active)
  }

  const activeTeam = CARE_TEAM.filter(d => !archived.includes(d.name))
  const mds = activeTeam.filter(d => d.isMD)
  const nonMds = activeTeam.filter(d => !d.isMD)
  const specialties = Array.from(new Set(mds.map(d => d.role))).sort()

  const sortedTeam = [...activeTeam].sort((a, b) => {
    if (sortBy === 'name') return a.name.replace(/^(Dr\.|Coach)\s+/, '').localeCompare(b.name.replace(/^(Dr\.|Coach)\s+/, ''))
    if (sortBy === 'specialty') return a.role.localeCompare(b.role)
    const ta = parseDate(a.consultations[0]?.date ?? '')?.getTime() ?? 0
    const tb = parseDate(b.consultations[0]?.date ?? '')?.getTime() ?? 0
    return tb - ta
  })

  const q = query.trim().toLowerCase()
  const visitMatches = (c: Consultation) =>
    [c.title, c.date, c.summary, c.notes, ...c.diagnosis, ...c.actionItems, ...c.nextSteps, ...c.referredTo, ...c.prescriptions.flatMap(r => [r.name, r.dosage, r.instructions])]
      .join(' ').toLowerCase().includes(q)

  const filteredTeam = sortedTeam
    .filter(d => {
      if (filter === 'md') return d.isMD && (specialty === 'all' || d.role === specialty)
      if (filter === 'nonmd') return !d.isMD
      return true
    })
    .map(d => {
      if (!q) return d
      if (`${d.name} ${d.role}`.toLowerCase().includes(q)) return d
      const hits = d.consultations.filter(visitMatches)
      return hits.length ? { ...d, consultations: hits } : null
    })
    .filter((d): d is Doctor => !!d)

  function chooseFilter(f: FilterType) {
    setFilter(f)
    setSpecialty('all')
  }

  const shortName = (name: string) => name.split(' ').slice(0, 2).join(' ')

  if (profileDoctor) {
    return (
      <ProviderProfileScreen
        doctor={profileDoctor}
        onBack={() => setProfileDoctor(null)}
        onMessage={() => Alert.alert('Messages', 'Messaging your care team is coming soon.')}
        onBook={() => Alert.alert('Book appointment', 'Booking with your care team is coming soon. For now, message your provider to ask for a visit.')}
        onRefer={() => Share.share({ message: `I see ${profileDoctor.name} (${profileDoctor.role}) and keep my health story on Bridgette. Join me: https://bridgette.com.ph` }).catch(() => {})}
        onShare={() => { const d = profileDoctor; setProfileDoctor(null); setOpenVisit(null); openBridgetteShare(d) }}
      />
    )
  }

  if (openVisit) {
    return (
      <VisitDetail
        visit={openVisit.visit}
        doctor={openVisit.doctor}
        isLatest={openVisit.isLatest}
        onBack={() => setOpenVisit(null)}
        onViewProfile={() => setProfileDoctor(openVisit.doctor)}
      />
    )
  }

  const pickerLayer = (
        <View style={[styles.modalOverlay, StyleSheet.absoluteFill]}>
          <View style={[styles.modalCard, { maxHeight: '92%' }]}>
            <Text style={styles.modalTitle}>What to share</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {([['labs', 'Lab results', 'Trends and values'], ['meds', 'Medications and history', 'Medicines, supplements, conditions, surgeries, vaccines'], ['records', 'Uploaded records', 'Photos and files you added']] as ['labs' | 'meds' | 'records', string, string][]).map(([k, label, desc]) => (
                <View key={k} style={styles.modalToggle}>
                  <View style={styles.toggleInfo}><Text style={styles.toggleLabel}>{label}</Text><Text style={styles.toggleDesc}>{desc}</Text></View>
                  <Switch value={inc[k]} onValueChange={(v) => setInc((s) => ({ ...s, [k]: v }))} trackColor={{ false: '#E5DFD3', true: '#5C7340' }} thumbColor="#fff" />
                </View>
              ))}
              <Text style={[styles.toggleLabel, { marginTop: 18 }]}>Doctors' notes</Text>
              <Text style={styles.toggleDesc}>Choose which notes your doctor can see, and from which provider.</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {([['all', 'All'], ['md', 'MD'], ['non', 'Non-MD']] as ['all' | 'md' | 'non', string][]).map(([k, l]) => (
                  <TouchableOpacity key={k} onPress={() => { setPickType(k); setPickSpec('all') }} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: pickType === k ? '#5C7340' : '#E5DFD3', backgroundColor: pickType === k ? '#5C7340' : '#fff' }}>
                    <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: pickType === k ? '#fff' : '#45463F' }}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {pickType === 'md' && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  {['all', ...Array.from(new Set(CARE_TEAM.filter((d) => d.isMD && !archived.includes(d.name)).map((d) => d.role)))].map((s) => (
                    <TouchableOpacity key={s} onPress={() => setPickSpec(s)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: pickSpec === s ? '#EEF3E6' : '#F5F2EC', borderWidth: 1, borderColor: pickSpec === s ? '#5C7340' : 'transparent' }}>
                      <Text style={{ fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#3F5229' }}>{s === 'all' ? 'All specialties' : s}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {(() => {
                const shown = CARE_TEAM.filter((d) => !archived.includes(d.name)).filter((d) => (pickType === 'all' ? true : pickType === 'md' ? d.isMD : !d.isMD) && (pickType !== 'md' || pickSpec === 'all' || d.role === pickSpec))
                const keys = shown.flatMap((d) => d.consultations.map((c) => noteKey(d, c)))
                return (
                  <>
                    <View style={{ flexDirection: 'row', gap: 16, marginTop: 12, marginBottom: 4 }}>
                      <TouchableOpacity onPress={() => setMany(keys, true)}><Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: '#5C7340' }}>Select all</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => setMany(keys, false)}><Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: '#5C7340' }}>Select none</Text></TouchableOpacity>
                    </View>
                    {shown.map((d) => {
                      const dk = d.consultations.map((c) => noteKey(d, c))
                      const all = dk.every(isPicked)
                      return (
                        <View key={d.name} style={{ borderTopWidth: 1, borderTopColor: '#ECE8DE', paddingVertical: 10 }}>
                          <TouchableOpacity style={styles.checkboxRow} onPress={() => setMany(dk, !all)} accessibilityRole="checkbox" accessibilityState={{ checked: all }}>
                            <View style={[styles.checkbox, all && styles.checkboxChecked]}>{all && <Icon name="ok" size={13} color="#FFFFFF" />}</View>
                            <View style={{ flex: 1 }}><Text style={styles.toggleLabel}>{d.name}</Text><Text style={styles.toggleDesc}>{d.role}{d.isMD ? '' : ', non-MD'}</Text></View>
                          </TouchableOpacity>
                          {d.consultations.map((c) => {
                            const k = noteKey(d, c); const on = isPicked(k)
                            return (
                              <TouchableOpacity key={k} style={[styles.checkboxRow, { marginLeft: 34, marginBottom: 10 }]} onPress={() => setMany([k], !on)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                                <View style={[styles.checkbox, { width: 20, height: 20 }, on && styles.checkboxChecked]}>{on && <Icon name="ok" size={12} color="#FFFFFF" />}</View>
                                <View style={{ flex: 1 }}><Text style={{ fontSize: 14, color: '#2A2B27' }}>{c.title}</Text><Text style={styles.toggleDesc}>{c.date}</Text></View>
                              </TouchableOpacity>
                            )
                          })}
                        </View>
                      )
                    })}
                  </>
                )
              })()}
            </ScrollView>
            <TouchableOpacity style={[styles.modalConfirmBtn, { flex: 0, flexGrow: 0, flexShrink: 0, marginTop: 14 }]} onPress={() => setPickerOpen(false)}>
              <Text style={styles.modalConfirmText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
  )

  return (
    <View style={styles.container}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#F5F2EC' }} />
      <View style={styles.header}>
        <HeaderBar onBack={onBack} top />
      </View>

      <ScrollView style={styles.content} contentContainerStyle={{ paddingTop: Math.max(0, inset.top - 30), paddingBottom: 40 + inset.bottom }}>
        {pendingNotes.length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Text style={{ fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#9A6A12', marginBottom: 8, marginLeft: 2 }}>For your review</Text>
            {pendingNotes.map((n) => (
              <TouchableOpacity key={n.id} activeOpacity={0.85} onPress={() => onReviewNote && onReviewNote(n)} accessibilityRole="button"
                style={{ backgroundColor: '#fff', borderRadius: 16, borderWidth: 1.5, borderColor: '#E3B968', borderStyle: 'dashed', padding: 14, marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#FBEBDD', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="doctor" size={20} color="#C4611A" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15.5, fontFamily: 'DMSans-Bold', color: '#383A33' }} numberOfLines={1}>{providerFullName(n)}</Text>
                    <Text style={{ fontSize: 12.5, color: '#4F5048', marginTop: 1 }} numberOfLines={1}>{[n.provider_specialty, String(n.provider_profession).toLowerCase() === 'physician' ? '' : n.provider_profession].filter(Boolean).join(', ')}</Text>
                  </View>
                  <View style={{ backgroundColor: '#F6EDDA', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 10.5, fontFamily: 'DMSans-Bold', color: '#9A6A12' }}>Unverified</Text>
                  </View>
                </View>
                <Text style={{ fontSize: 13.5, color: '#2A2B27', lineHeight: 20, marginTop: 10 }} numberOfLines={2}>{n.title ? n.title + '. ' : ''}{n.note}</Text>
                <Text style={{ fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#5C7340', marginTop: 10 }}>Review and add to Care Team</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <ImageBackground
          source={require('../../assets/banner-careteam.jpeg')}
          style={styles.externalCard}
          imageStyle={{ borderRadius: 14 }}
          resizeMode="cover"
        >
          <BannerFade />
          <View style={styles.externalText}>
            <Text style={styles.externalTitle}>Bring in a care provider who isn't on Bridgette</Text>
            <Text style={styles.externalSub}>Share your health story and your care team's notes, so everyone is on the same page.</Text>
            <TouchableOpacity style={styles.externalBtn} onPress={openExternalShare}>
              <Icon name="share" size={14} color={C.greenDeep} />
              <Text style={styles.externalBtnText}>Share link</Text>
            </TouchableOpacity>
          </View>
        </ImageBackground>

        <View style={styles.privacyLine}>
          <Icon name="lock" size={12} color={C.green} />
          <Text style={styles.privacyText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>You control what they see. Read-only links expire in 30 days.</Text>
        </View>

        <View style={styles.condCard}>
          <View style={styles.condTabs}>
            {([['current', 'Current', PATIENT_CONDITIONS.length], ['past', 'Past', PAST_CONDITIONS.length], ['surgery', 'Surgery', surgeryList.length]] as ['current' | 'past' | 'surgery', string, number][]).map(([k, label, n]) => (
              <TouchableOpacity key={k} onPress={() => setCondTab(k)} style={[styles.condTab, k !== 'surgery' && styles.condTabDivider, condTab === k && styles.condTabOn]} accessibilityRole="tab" accessibilityState={{ selected: condTab === k }}>
                <Text style={[styles.condTabText, condTab === k && styles.condTabTextOn]}>{label}</Text>
                <Text style={[styles.condTabCount, condTab === k && styles.condTabTextOn]}>{n}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.condList}>
            {condTab === 'surgery' ? (
              surgeryList.length === 0 ? (
                <View style={styles.condLine}><Text style={styles.condLineText}>No surgeries added yet. Add them in Medical History.</Text></View>
              ) : surgeryList.map(x => (
                <View key={x.id} style={styles.condLine}>
                  <Text style={styles.condBullet}>•</Text>
                  <Text style={styles.condLineText}>{x.procedure}, {x.surgery_year}</Text>
                </View>
              ))
            ) : (condTab === 'current' ? PATIENT_CONDITIONS : PAST_CONDITIONS).map(c => (
              <View key={c.name} style={styles.condLine}>
                <Text style={styles.condBullet}>•</Text>
                <Text style={styles.condLineText}>{c.name}, {c.year}</Text>
              </View>
            ))}
          </View>
        </View>

        {searchOpen ? (
        <View style={styles.searchBar}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={11} cy={11} r={8} />
            <Path d="m21 21-4.3-4.3" />
          </Svg>
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="Search providers, diagnoses, notes, meds"
            placeholderTextColor="#8A8B83"
            returnKeyType="search"
            autoCorrect={false}
          />
          <TouchableOpacity onPress={() => { setQuery(''); setSearchOpen(false) }} accessibilityRole="button" accessibilityLabel="Close search" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Icon name="close" size={18} color={C.muted} />
          </TouchableOpacity>
        </View>
        ) : (
        <View style={styles.filterRow}>
        <View style={styles.segment}>
          {([
            ['all', 'All', activeTeam.length],
            ['md', 'MD', mds.length],
            ['nonmd', 'Non-MD', nonMds.length],
          ] as [FilterType, string, number][]).map(([val, label, n]) => {
            const on = filter === val
            return (
              <TouchableOpacity
                key={val}
                style={[styles.segBtn, on && styles.segBtnOn]}
                onPress={() => chooseFilter(val)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.segText, on && styles.segTextOn]}>{label}</Text>
                <View style={[styles.segCount, on && styles.segCountOn]}>
                  <Text style={[styles.segCountText, on && styles.segTextOn]}>{n}</Text>
                </View>
              </TouchableOpacity>
            )
          })}
        </View>
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.filterBtn} onPress={() => setSearchOpen(true)} accessibilityRole="button" accessibilityLabel="Search">
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={11} cy={11} r={8} />
            <Path d="m21 21-4.3-4.3" />
          </Svg>
        </TouchableOpacity>
        <TouchableOpacity style={styles.filterBtn} onPress={() => setAddOpen(true)} accessibilityRole="button" accessibilityLabel="Add a visit">
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 5v14M5 12h14" />
          </Svg>
        </TouchableOpacity>
        <TouchableOpacity style={styles.filterBtn} onPress={() => setSettingsOpen(true)} accessibilityRole="button" accessibilityLabel="Settings">
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <Circle cx={12} cy={12} r={3} />
          </Svg>
        </TouchableOpacity>
        </View>
        )}

        <Text style={styles.subtitle}>{q ? `${filteredTeam.length} provider${filteredTeam.length === 1 ? '' : 's'} match "${query.trim()}"` : `Grouped by who wrote them${sortBy === 'recent' ? ', newest first' : sortBy === 'name' ? ', A to Z' : ', by specialty'}.`}</Text>

        {filter === 'md' && specialties.length > 0 && (
          <View style={styles.specRow}>
            <Text style={styles.specLabel}>Specialty</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {['all', ...specialties].map(sp => {
                const on = specialty === sp
                return (
                  <TouchableOpacity key={sp} style={[styles.specChip, on && styles.specChipOn]} onPress={() => setSpecialty(sp)}>
                    <Text style={[styles.specChipText, on && styles.specChipTextOn]}>{sp === 'all' ? 'All specialties' : sp}</Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          </View>
        )}

        {loading && <ActivityIndicator color={C.green} style={{ marginTop: 16 }} />}

        {filteredTeam.length === 0 && (
          <Text style={styles.emptyText}>{q ? 'Nothing matches your search.' : 'No providers in this group yet.'}</Text>
        )}

        {filteredTeam.map((doctor, index) => {
          const activeLink = getLinkForDoctor(doctor.name)
          const isCreating = creating === doctor.name
          const isCollapsed = !!collapsed[doctor.name]
          return (
            <Animated.View key={doctor.name} entering={FadeInDown.delay(index * 60)} style={styles.lane}>
              {GLASS && <BlurView intensity={35} tint="light" style={styles.laneGlass} />}
              <TouchableOpacity
                style={[styles.laneHead, styles.laneHeadGrouped]}
                onPress={() => { if (!hideNotes) setCollapsed(c => ({ ...c, [doctor.name]: !isCollapsed })) }}
                activeOpacity={hideNotes ? 1 : 0.7}
                accessibilityRole="button"
                accessibilityState={{ expanded: !hideNotes && !isCollapsed }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={doctor.name} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.laneName}>{(doctor.isMD ? `${doctor.name}, MD` : doctor.name) + (doctor.creds ? `, ${doctor.creds}` : '')}</Text>
                  <Text style={styles.laneRole}>
                    {doctor.role.toUpperCase()}{doctor.isMD ? '' : ', NON-MD'}
                  </Text>
                  {doctor.fromShare && !doctor.mine && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <View style={{ backgroundColor: '#F6EDDA', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
                        <Text style={{ fontSize: 10.5, fontFamily: 'DMSans-Bold', color: '#9A6A12' }}>Unverified</Text>
                      </View>
                      <TouchableOpacity onPress={() => Alert.alert('Added via share link', 'This note was added through a share link. It means this doctor is not on Bridgette. You shared your health story with them and they wrote this note. Bridgette has not verified who they are.')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="What does unverified mean?" style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: '#9A6A12', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ fontSize: 11, fontFamily: 'DMSans-Bold', color: '#9A6A12', lineHeight: 13 }}>?</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  <View style={styles.followRow}>
                    <FollowUp doctor={doctor} />
                    {hideNotes && <TouchableOpacity style={styles.profileBtnSm} onPress={() => setProfileDoctor(CARE_TEAM.find(d => d.name === doctor.name) || doctor)} accessibilityRole="button" accessibilityLabel={`View ${doctor.name}'s profile`}>
                      <Text style={styles.profileBtnSmText}>View Profile</Text>
                      <Icon name="forward" size={12} color="#4F5048" />
                    </TouchableOpacity>}
                  </View>
                </View>
                {!hideNotes && (
                <View style={styles.laneCount}>
                  <Text style={styles.laneCountText}>{doctor.consultations.length} visit{doctor.consultations.length > 1 ? 's' : ''}</Text>
                  <View style={{ transform: [{ rotate: isCollapsed ? '0deg' : '90deg' }] }}>
                    <Icon name="forward" size={16} color={C.muted} />
                  </View>
                </View>
                )}
                </View>
              </TouchableOpacity>


              {!hideNotes && !isCollapsed && (
              <LaneBody doctor={doctor} onOpen={(visit, i) => setOpenVisit({ doctor, visit, isLatest: i === 0 })}>
                <View style={styles.actionCard}>
                {activeLink && (
                  <View style={styles.activeLinkBanner}>
                    <View style={styles.activeLinkRow}>
                      <Icon name="share" size={13} color={C.green} />
                      <Text style={styles.activeLinkText}>Shared. {formatExpiry(activeLink.expires_at)}</Text>
                    </View>
                    <TouchableOpacity onPress={() => deactivateLink(activeLink.id)}>
                      <Text style={styles.revokeText}>Revoke</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={styles.shareRow}>
                  <TouchableOpacity
                    style={[styles.shareBtn, isCreating && styles.shareBtnDisabled]}
                    onPress={() => openBridgetteShare(doctor)}
                    disabled={isCreating}
                  >
                    {isCreating ? (
                      <ActivityIndicator color="#000" size="small" />
                    ) : (
                      <>
                        <Icon name="share" size={14} color="#ffffff" />
                        <Text style={styles.shareBtnText} numberOfLines={1}>
                          {activeLink ? 'Share again' : 'Share'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.messageBtn}
                    onPress={() => Alert.alert('Message', `Messaging ${shortName(doctor.name)} is coming soon.`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Message ${doctor.name}`}
                  >
                    <Icon name="message" size={16} color={C.greenDeep} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.messageBtn}
                    onPress={() => Alert.alert('Book appointment', `Booking with ${shortName(doctor.name)} is coming soon.`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Book an appointment with ${doctor.name}`}
                  >
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.greenDeep} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <Rect x={3} y={4} width={18} height={18} rx={2} />
                      <Path d="M16 2v4M8 2v4M3 10h18" />
                      <Path d="m9 16 2 2 4-4" />
                    </Svg>
                  </TouchableOpacity>
                </View>
                </View>
              </LaneBody>
              )}
            </Animated.View>
          )
        })}

        {links.filter(l => l.is_active).length > 0 && (
          <View style={styles.linksSection}>
            <Text style={styles.linksTitle}>Active share links</Text>
            {links.filter(l => l.is_active).map(link => (
              <View key={link.id} style={{ marginBottom: 10 }}>
              <View style={[styles.linkRow, { marginBottom: 0 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.linkRowLabel}>{link.label}</Text>
                  <Text style={styles.linkRowExpiry}>{formatExpiry(link.expires_at)}</Text>
                </View>
                <TouchableOpacity onPress={() => copyLink(`https://share.bridgette.com.ph/${link.token}`)} style={[styles.revokePill, { marginRight: 8, paddingHorizontal: 10 }]} accessibilityRole="button" accessibilityLabel="Copy link">
                  {copyIcon('#2F4A1E')}
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setLinkUrl(`https://share.bridgette.com.ph/${link.token}`)} style={[styles.revokePill, { marginRight: 8 }]} accessibilityRole="button" accessibilityLabel="Get this link">
                  <Text style={[styles.revokeText, { color: '#2F4A1E' }]}>Get link</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => deactivateLink(link.id)} style={styles.revokePill}>
                  <Text style={styles.revokeText}>Revoke</Text>
                </TouchableOpacity>
              </View>
              {(() => {
                const vs = linkViews.filter((v) => v.link_id === link.id)
                const ns = linkNotes.filter((n) => n.link_id === link.id)
                const by: Record<string, { name: string; prof: string; count: number; last: string }> = {}
                vs.forEach((v) => { const k = v.viewer_name; if (!by[k]) by[k] = { name: k, prof: v.viewer_specialty || v.viewer_profession, count: 0, last: v.created_at }; by[k].count++ })
                const people = Object.values(by)
                const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                return (
                  <View style={{ backgroundColor: '#F8F5EE', borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderWidth: 1, borderTopWidth: 0, borderColor: '#E5DFD3', paddingHorizontal: 14, paddingVertical: 10, marginTop: -4 }}>
                    {people.length === 0 ? (
                      <Text style={{ fontSize: 12.5, color: C.muted }}>Not opened yet</Text>
                    ) : people.map((p) => {
                      const note = ns.find((n) => n.provider_name === p.name)
                      return (
                        <View key={p.name} style={{ paddingVertical: 4 }}>
                          <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: C.ink }}>{p.name}</Text>
                          <Text style={{ fontSize: 12, color: C.muted, marginTop: 1 }}>{[p.prof, `Opened ${p.count > 1 ? p.count + ' times, last ' : ''}${when(p.last)}`].filter(Boolean).join('  |  ')}</Text>
                          {note && note.status === 'pending' && (
                            <TouchableOpacity onPress={() => onReviewNote && onReviewNote(note)} accessibilityRole="button" style={{ alignSelf: 'flex-start', backgroundColor: '#5C7340', borderRadius: 99, paddingHorizontal: 14, paddingVertical: 7, marginTop: 6 }}>
                              <Text style={{ color: '#fff', fontSize: 12.5, fontFamily: 'DMSans-Bold' }}>Left a note. Review it</Text>
                            </TouchableOpacity>
                          )}
                          {note && note.status === 'accepted' && <Text style={{ fontSize: 12, color: '#5C7340', fontFamily: 'DMSans-Bold', marginTop: 4 }}>Left a note. Added to your Care Team</Text>}
                          {note && note.status === 'declined' && <Text style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>Left a note. You declined it</Text>}
                        </View>
                      )
                    })}
                  </View>
                )
              })()}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={[styles.fabRow, { bottom: 24 + inset.bottom }]} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.fab}
          onPress={() => Alert.alert('Messages', 'Messaging your care team is coming soon.')}
          accessibilityRole="button"
          accessibilityLabel="Message your care team"
          activeOpacity={0.85}
        >
          <Icon name="message" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <Modal visible={!!linkUrl} transparent animationType="fade" onRequestClose={() => setLinkUrl(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Your share link</Text>
            <Text style={styles.modalSub}>Read-only. Copy the link or tap Share to send it. You can stop sharing any time from Active share links.</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F5F2EC', borderRadius: 10, padding: 12, marginBottom: 18 }}>
              <Text selectable numberOfLines={2} style={{ flex: 1, fontSize: 14, color: '#2A2B27' }}>{linkUrl}</Text>
              <TouchableOpacity onPress={() => copyLink(linkUrl as string)} accessibilityRole="button" accessibilityLabel="Copy link" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: copied ? '#5C7340' : '#fff', borderWidth: 1, borderColor: copied ? '#5C7340' : '#E5DFD3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 }}>
                {copyIcon(copied ? '#fff' : '#2F4A1E')}
                <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: copied ? '#fff' : '#2F4A1E' }}>{copied ? 'Copied' : 'Copy'}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setLinkUrl(null)}>
                <Text style={styles.modalCancelText}>Done</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={() => { const u = linkUrl as string; Share.share({ message: `Here is my Bridgette health summary for your review: ${u}`, url: u, title: 'Bridgette Health Summary' }).catch(() => {}) }}>
                <Text style={styles.modalConfirmText}>Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>


      {/* CARE TEAM SETTINGS */}
      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Add a visit</Text>
              <Text style={{ fontSize: 13, color: '#6F7168', marginBottom: 12 }}>Add a visit you had. It stays in your Care Team and shows as added by you.</Text>
              {([['Provider name', avName, setAvName, 'Dr. Reyes'], ['Specialty (optional)', avSpec, setAvSpec, 'Cardiology'], ['What was the visit for', avTitle, setAvTitle, 'Check-up'], ['Diagnosis (optional)', avDx, setAvDx, '']] as [string, string, (v: string) => void, string][]).map(([label, val, set, ph]) => (
                <View key={label} style={{ marginBottom: 10 }}>
                  <Text style={{ fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048', marginBottom: 4 }}>{label}</Text>
                  <TextInput style={{ borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#383A33' }} value={val} onChangeText={set} placeholder={ph} placeholderTextColor="#A5A69C" />
                </View>
              ))}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <Text style={{ fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048' }}>Visit date</Text>
                <DateTimePicker value={avDate} mode="date" display="compact" maximumDate={new Date()} onChange={(_e: any, d?: Date) => { if (d) setAvDate(d) }} />
              </View>
              <Text style={{ fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048', marginBottom: 4 }}>Notes (optional)</Text>
              <TextInput style={{ borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#383A33', minHeight: 90, textAlignVertical: 'top' }} value={avNote} onChangeText={setAvNote} multiline placeholder="What the doctor said or advised" placeholderTextColor="#A5A69C" />
              <Text style={{ fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048', marginTop: 12, marginBottom: 6 }}>Attachments (optional)</Text>
              {avFiles.map((f, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
                  <Text style={{ flex: 1, fontSize: 14, color: '#383A33' }} numberOfLines={1}>{f.name}</Text>
                  <TouchableOpacity onPress={() => setAvFiles((all) => all.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel="Remove attachment" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}><Icon name="close" size={16} color={C.muted} /></TouchableOpacity>
                </View>
              ))}
              <TouchableOpacity onPress={pickVisitFile} accessibilityRole="button" style={{ borderWidth: 1, borderColor: '#E5DFD3', borderStyle: 'dashed', borderRadius: 10, paddingVertical: 11, alignItems: 'center' }}><Text style={{ fontSize: 14, fontFamily: 'DMSans-Medium', color: '#5C7340' }}>+ Add a photo or file</Text></TouchableOpacity>
              <Text style={{ fontSize: 12, color: '#8A8B83', marginTop: 6 }}>Attachments are saved to your Vault.</Text>
              <View style={[styles.modalActions, { marginTop: 14 }]}>
                <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setAddOpen(false)} accessibilityRole="button"><Text style={styles.modalCancelText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.modalConfirmBtn, avBusy && styles.modalConfirmDisabled]} onPress={saveMyVisit} disabled={avBusy} accessibilityRole="button"><Text style={styles.modalConfirmText}>{avBusy ? 'Saving' : 'Save visit'}</Text></TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <TouchableOpacity style={styles.sheetBackdrop} activeOpacity={1} onPress={() => setSettingsOpen(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.sheetGrab} />
            <Text style={styles.bioTitle}>Care Team settings</Text>
            <Text style={styles.optLabel}>Sort providers</Text>
            <View style={styles.dxWrap}>
              {([['recent', 'Newest visit'], ['name', 'Name A to Z'], ['specialty', 'Specialty']] as ['recent' | 'name' | 'specialty', string][]).map(([k, label]) => (
                <TouchableOpacity key={k} style={[styles.specChip, sortBy === k && styles.specChipOn]} onPress={() => setSortBy(k)} accessibilityRole="button" accessibilityState={{ selected: sortBy === k }}>
                  <Text style={[styles.specChipText, sortBy === k && styles.specChipTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={[styles.optRow, { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.optLabel}>Hide notes</Text>
                <Text style={styles.optSub}>Cards show only the provider and a View Profile button.</Text>
              </View>
              <Switch value={hideNotes} onValueChange={setHideNotes} trackColor={{ true: C.green, false: '#D9D5CA' }} />
            </View>
            <Text style={styles.optLabel}>Archive a provider</Text>
            <Text style={styles.optSub}>Archived providers leave your list and your shares. Notes stay saved.</Text>
            <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled showsVerticalScrollIndicator>
              {sortedTeam.map((d) => (
                <View key={d.name} style={[styles.optRow, { paddingVertical: 8 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optLabel}>{d.name}</Text>
                    <Text style={styles.optSub}>{d.role}</Text>
                  </View>
                  <TouchableOpacity style={styles.specChip} onPress={() => confirmArchive(d.name)} accessibilityRole="button" accessibilityLabel={`Archive ${d.name}`}>
                    <Text style={styles.specChipText}>Archive</Text>
                  </TouchableOpacity>
                </View>
              ))}
              {archived.length > 0 && <Text style={[styles.optSub, { marginTop: 10 }]}>Archived</Text>}
              {archived.map((n) => (
                <View key={n} style={[styles.optRow, { paddingVertical: 8 }]}>
                  <Text style={[styles.optLabel, { flex: 1, color: C.muted }]}>{n}</Text>
                  <TouchableOpacity style={styles.specChip} onPress={() => saveArchived(archived.filter((x) => x !== n))} accessibilityRole="button" accessibilityLabel={`Restore ${n}`}>
                    <Text style={styles.specChipText}>Restore</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.sheetClose} onPress={() => setSettingsOpen(false)}>
              <Text style={styles.sheetCloseText}>Done</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* BRIDGETTE SHARE MODAL */}
      <Modal visible={showBridgetteModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Share with {shareDoctor?.name}</Text>
            <Text style={styles.modalSub}>Choose how you want to share your record.</Text>

            <TouchableOpacity
              style={[styles.optCard, shareMode === 'link' && styles.optCardOn]}
              onPress={() => setShareMode('link')}
              accessibilityRole="radio"
              accessibilityState={{ selected: shareMode === 'link' }}
            >
              <View style={[styles.optDot, shareMode === 'link' && styles.optDotOn]} />
              <View style={{ flex: 1 }}>
                <Text style={styles.optTitle}>Send a link</Text>
                <Text style={styles.optDesc}>Read-only. You choose how long it stays open. Available on every plan.</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.optCard, shareMode === 'live' && styles.optCardOn]}
              onPress={() => setShareMode('live')}
              accessibilityRole="radio"
              accessibilityState={{ selected: shareMode === 'live' }}
            >
              <View style={[styles.optDot, shareMode === 'live' && styles.optDotOn]} />
              <View style={{ flex: 1 }}>
                <View style={styles.optTitleRow}>
                  <Text style={styles.optTitle}>Live connection</Text>
                  <View style={styles.optBadge}>
                    <Text style={styles.optBadgeText}>Paid plans</Text>
                  </View>
                </View>
                <Text style={styles.optDesc}>Ongoing access and two-way messages. You can disconnect anytime.</Text>
              </View>
            </TouchableOpacity>

            {shareMode === 'link' && (
              <View style={styles.modalToggle}>
                <View style={styles.toggleInfo}>
                  <Text style={styles.toggleLabel}>Include lifestyle data</Text>
                  <Text style={styles.toggleDesc}>Food logs, sleep, and workouts</Text>
                </View>
                <Switch
                  value={includeLifestyle}
                  onValueChange={setIncludeLifestyle}
                  trackColor={{ false: '#E5DFD3', true: '#5C7340' }}
                  thumbColor="#fff"
                />
              </View>
            )}
            {shareMode === 'link' && expiryChips}
            {shareMode === 'link' && (

            <TouchableOpacity onPress={() => setPickerOpen(true)} accessibilityRole="button" style={{ marginTop: 14, borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleLabel}>What to share</Text>
                <Text style={styles.toggleDesc}>{[inc.labs && 'Labs', inc.meds && 'Medications', inc.records && 'Records'].filter(Boolean).join(', ') || 'No health data'}{'. '}Doctors' notes: {pickedCount} of {totalNotes}</Text>
              </View>
              <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: '#5C7340' }}>Choose</Text>
            </TouchableOpacity>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowBridgetteModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={() => {
                  if (shareMode === 'live') {
                    setShowBridgetteModal(false)
                    Alert.alert('Live connection', 'Live connection is coming soon on paid plans.')
                  } else {
                    handleBridgetteShare()
                  }
                }}
              >
                <Text style={styles.modalConfirmText}>{shareMode === 'live' ? 'Connect live' : 'Generate & Share'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {pickerOpen && pickerLayer}
      </Modal>

      {/* EXTERNAL CONSENT MODAL */}
      <Modal visible={showExternalModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Share with External Provider</Text>
            <View style={styles.disclaimerBox}>
              <Text style={styles.disclaimerText}>By generating this link, you agree to the following:</Text>
              <Text style={styles.disclaimerPoint}>• This link will be shared with a non-Bridgette user and can be viewed in any web browser.</Text>
              <Text style={styles.disclaimerPoint}>• The link can be printed as a PDF and used externally by your doctor.</Text>
              <Text style={styles.disclaimerPoint}>• You consent to invite this provider to join Bridgette as a registered provider.</Text>
              <Text style={styles.disclaimerPoint}>• You choose how long this link stays open, and you can revoke it at any time.</Text>
            </View>
            <TouchableOpacity style={styles.checkboxRow} onPress={() => setConsentChecked(!consentChecked)}>
              <View style={[styles.checkbox, consentChecked && styles.checkboxChecked]}>
                {consentChecked && <Icon name="ok" size={13} color="#FFFFFF" />}
              </View>
              <Text style={styles.checkboxLabel}>I understand and consent to the above</Text>
            </TouchableOpacity>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowExternalModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalConfirmBtn, !consentChecked && styles.modalConfirmDisabled]}
                onPress={handleConsentProceed}
              >
                <Text style={styles.modalConfirmText}>Proceed</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* EXTERNAL LIFESTYLE MODAL */}
      <Modal visible={showExternalLifestyleModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>What to include?</Text>
            <Text style={styles.modalSub}>Choose what data to share in the external link.</Text>
            <View style={styles.modalToggle}>
              <View style={styles.toggleInfo}>
                <Text style={styles.toggleLabel}>Include lifestyle data</Text>
                <Text style={styles.toggleDesc}>Food logs, sleep, and workouts</Text>
              </View>
              <Switch
                value={includeLifestyleExternal}
                onValueChange={setIncludeLifestyleExternal}
                trackColor={{ false: '#E5DFD3', true: '#5C7340' }}
                thumbColor="#fff"
              />
            </View>
            {expiryChips}

            <TouchableOpacity onPress={() => setPickerOpen(true)} accessibilityRole="button" style={{ marginTop: 14, borderWidth: 1, borderColor: '#E5DFD3', borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleLabel}>What to share</Text>
                <Text style={styles.toggleDesc}>{[inc.labs && 'Labs', inc.meds && 'Medications', inc.records && 'Records'].filter(Boolean).join(', ') || 'No health data'}{'. '}Doctors' notes: {pickedCount} of {totalNotes}</Text>
              </View>
              <Text style={{ fontSize: 13, fontFamily: 'DMSans-Bold', color: '#5C7340' }}>Choose</Text>
            </TouchableOpacity>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowExternalLifestyleModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalConfirmBtn} onPress={handleExternalShare}>
                {creating === 'external' ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalConfirmText}>Generate & Share</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
        {pickerOpen && pickerLayer}
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  bgImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  header: {
    paddingTop: 10,
    paddingBottom: 12,
    paddingHorizontal: 16,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleCenter: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 20, fontFamily: 'DMSans-Medium', color: C.ink },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3D3229',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  title: { fontSize: 24, fontFamily: 'DMSans-Medium', color: C.ink },
  subtitle: { fontSize: 13, color: C.muted, marginBottom: 0 },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 14 },

  infoBanner: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: C.greenTint,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  infoText: { flex: 1 },
  infoTitle: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.greenDeep, marginBottom: 2 },
  infoDesc: { fontSize: 12, color: '#5A6A48', lineHeight: 17 },

  externalCard: {
    borderRadius: 14,
    overflow: 'hidden',
    padding: 16,
    marginBottom: 12,
    minHeight: 150,
    justifyContent: 'center',
  },
  externalText: { width: '52%', gap: 4 },
  externalTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#fff', lineHeight: 20, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  externalSub: { fontSize: 12, color: '#fff', lineHeight: 16, marginBottom: 8, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  externalBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  externalBtnText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.greenDeep },

  visitsBack: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, marginBottom: 8, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: C.line },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.8)', borderWidth: 1, borderColor: C.line },
  fileIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  fileName: { fontSize: 13.5, fontFamily: 'DMSans-Bold', color: C.ink },
  fileMeta: { fontSize: 12, fontFamily: 'DMSans-Medium', color: C.muted, marginTop: 2 },
  fileNote: { fontSize: 12, fontFamily: 'DMSans-Medium', color: C.muted, marginTop: 10 },
  visitsBackText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  profileBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 99, backgroundColor: C.greenTint, borderWidth: 1, borderColor: C.line },
  followRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  profileBtnSm: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 4, paddingHorizontal: 9, borderRadius: 99, backgroundColor: '#EFEBE2', borderWidth: 1, borderColor: '#DDD7CB' },
  profileBtnSmText: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  profileBtnText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, gap: 14 },
  sheetGrab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line },
  sheetRows: { borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.dash },
  sheetKey: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.muted },
  sheetVal: { fontSize: 14, fontFamily: 'DMSans-Medium', color: C.ink },
  sheetNote: { fontSize: 12, color: C.muted },
  sheetClose: { alignItems: 'center', paddingVertical: 12, borderRadius: 14, backgroundColor: C.green },
  sheetCloseText: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#fff' },
  bioCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, gap: 8 },
  bioTitle: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  bioBody: { flex: 1, fontSize: 14, lineHeight: 21, color: C.body },
  bioRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.green, marginTop: 8 },
  bioHeadline: { fontSize: 13, color: C.body, marginTop: 4 },
  bioFlat: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  bioActionsRow: { flexDirection: 'row', gap: 8 },
  actBtnSm: { paddingVertical: 8, gap: 3, borderRadius: 12 },
  bioStats: { flexDirection: 'row', gap: 10 },
  bioStat: { flex: 1, backgroundColor: C.greenTint, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12 },
  bioStatNum: { fontSize: 22, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  bioStatLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: C.muted },
  bioActions: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 24, backgroundColor: 'rgba(255,255,255,0.92)', borderTopWidth: 1, borderTopColor: C.line },
  optRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.dash },
  optIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.greenTint, alignItems: 'center', justifyContent: 'center' },
  optLabel: { fontSize: 15, fontFamily: 'DMSans-Bold', color: C.ink },
  optSub: { fontSize: 12, color: C.muted, marginTop: 1 },
  actBtn: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  actBtnPrimary: { backgroundColor: '#2F4A1E', borderColor: '#2F4A1E' },
  actText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  bioBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 14, backgroundColor: '#2F4A1E' },
  bioBtnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  bioBtnText: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#fff' },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: C.line, marginBottom: 10 },
  searchInput: { flex: 1, fontSize: 15, fontFamily: 'DMSans-Medium', color: C.ink, paddingVertical: 0 },
  filterBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.7)', borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  segment: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    flexShrink: 1,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 999,
    padding: 4,
    gap: 2,
  },
  segBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 999 },
  segBtnOn: { backgroundColor: C.green },
  segText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  segTextOn: { color: '#fff' },
  segCount: { backgroundColor: 'rgba(0,0,0,0.07)', borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1 },
  segCountOn: { backgroundColor: 'rgba(255,255,255,0.25)' },
  segCountText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#4A4B45' },

  specRow: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10, marginBottom: 6, gap: 8 },
  specLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: C.muted },
  specChip: { borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  specChipOn: { borderColor: C.green, backgroundColor: C.greenTint },
  specChipText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#3C3D38' },
  specChipTextOn: { color: C.greenDeep },

  emptyText: { fontSize: 13, color: C.muted, marginTop: 16 },

  lane: { marginTop: 12, padding: 0, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.line, backgroundColor: '#FFFFFF' },
  laneHeadGrouped: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', padding: 14 },
  laneGlass: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.35)' },
  laneHead: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10 },
  initialsCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: C.green,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.green },
  laneName: { fontSize: 17, fontFamily: 'DMSans-Medium', color: C.ink, lineHeight: 22 },
  laneRole: { fontSize: 11, fontFamily: 'DMSans-Bold', letterSpacing: 0.8, color: '#8A4B1F', marginTop: 1 },
  avatarImg: { width: '100%', height: '100%' },
  fuPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, marginTop: 6, backgroundColor: C.greenTint, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 3 },
  fuPillOverdue: { backgroundColor: C.terraTint },
  fuText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  fuTextOverdue: { color: C.terraDeep },
  laneBody: {
    marginLeft: 0,
    paddingBottom: 0,
    paddingTop: 0,
  },
  rail: { position: 'absolute', left: -6, top: 0 },
  visitBlock: { borderTopWidth: 2, borderTopColor: '#DDD7CB' },
  visitDivider: { borderTopWidth: 1, borderTopColor: '#ECE8DE' },
  visitRowGrouped: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', paddingLeft: 44 },
  visitWrap: { position: 'relative' },
  visitDot: { position: 'absolute', left: 25, top: '50%', marginTop: -5, width: 10, height: 10, borderRadius: 5, backgroundColor: RAIL },
  fabRow: { position: 'absolute', right: 20, bottom: 24, flexDirection: 'row', gap: 12, zIndex: 10 },
  fab: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#2F4A1E', alignItems: 'center', justifyContent: 'center', shadowColor: '#1F3A24', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  fabLight: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  medPill: { backgroundColor: '#DDD4C6', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },

  visitCard: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    marginBottom: 10,
    overflow: 'hidden',
  },
  visitTop: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  visitTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: C.ink },
  visitMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  visitDate: { fontSize: 12.5, color: C.muted },
  agoPill: { backgroundColor: '#E9DFCF', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  agoText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: '#3C3D38' },

  visitSection: { paddingHorizontal: 14, paddingVertical: 10 },
  sectionDivider: { borderTopWidth: 1, borderTopColor: C.line },
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  secHeadText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  countPill: { backgroundColor: C.chip, borderRadius: 99, paddingHorizontal: 7 },
  countPillText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: C.muted },
  noteText: { fontSize: 14, lineHeight: 21, color: C.body },
  noteSub: { fontSize: 13, lineHeight: 19, color: C.muted, marginTop: 6 },
  noneText: { fontSize: 13, color: '#8A8B83' },

  medItem: { paddingVertical: 6 },
  medItemBorder: { borderTopWidth: 1, borderTopColor: C.dash, borderStyle: 'dashed' },
  medNameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  medName: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.ink },
  medTag: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  medTagNew: { backgroundColor: C.terraTint },
  medTagCont: { backgroundColor: C.greenTint },
  medTagText: { fontSize: 10.5, fontFamily: 'DMSans-Bold' },

  bulletRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  bulletDot: { fontSize: 12.5, color: '#5B5C55', lineHeight: 18 },
  bulletText: { flex: 1, fontSize: 12.5, color: '#5B5C55', lineHeight: 18 },

  footChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingBottom: 12, paddingTop: 2 },
  followChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.greenTint, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4 },
  followLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  followValue: { fontSize: 12.5, color: C.ink },
  referChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.chip, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, maxWidth: '100%' },
  referLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#4A4B45' },
  referValue: { fontSize: 12.5, color: C.ink, flexShrink: 1 },

  activeLinkBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: C.greenTint,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  activeLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  activeLinkText: { fontSize: 12, color: C.greenDeep, fontFamily: 'DMSans-Bold' },
  revokeText: { fontSize: 12, color: '#B5451B', fontFamily: 'DMSans-Bold' },
  actionCard: { backgroundColor: 'transparent', borderTopWidth: 1, borderTopColor: '#ECE8DE', padding: 12, gap: 8 },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveBtn: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent' },
  messageBtn: { flexShrink: 0, width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.green },
  liveBtnText: { fontSize: 11, fontFamily: 'DMSans-Bold', color: C.greenDeep },
  condCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 10, gap: 0, marginBottom: 14 },
  condTabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line },
  condTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingBottom: 6, marginBottom: -1, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  condTabDivider: { borderRightWidth: 1, borderRightColor: C.line },
  condTabOn: { borderBottomColor: '#383A33' },
  condTabText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.muted },
  condTabTextOn: { color: '#383A33' },
  condTabCount: { fontSize: 11, fontFamily: 'DMSans-Bold', color: C.muted },
  condWrap: { marginBottom: 14, gap: 8 },
  privacyLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4, marginBottom: 14, paddingHorizontal: 2 },
  privacyText: { flex: 1, fontSize: 11.5, color: C.muted },
  shareBtn: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 8,
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F4A1E',
    borderRadius: 10,
    paddingVertical: 12,
    marginBottom: 0,
  },
  shareBtnDisabled: { opacity: 0.6 },
  shareBtnText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#ffffff' },

  linksSection: { marginTop: 22 },
  linksTitle: { fontSize: 14, fontFamily: 'DMSans-Bold', color: C.ink, marginBottom: 8 },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.line,
  },
  linkRowLabel: { fontSize: 13, fontFamily: 'DMSans-Bold', color: C.ink, marginBottom: 2 },
  linkRowExpiry: { fontSize: 11.5, color: C.muted },
  revokePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: C.line },

  visitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  laneCount: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  laneCountText: { fontSize: 12, color: C.muted },

  dxWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dxChip: { backgroundColor: C.terraTint, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  dxText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: C.terraDeep },
  rowDx: { fontSize: 12.5, color: '#A9824F', marginTop: 2 },
  condLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: C.muted },
  condList: { gap: 6, marginTop: 2 },
  condLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  condBullet: { fontSize: 15, lineHeight: 21, color: '#383A33' },
  condLineText: { flex: 1, fontSize: 14.5, lineHeight: 21, fontFamily: 'DMSans-Medium', color: '#383A33' },
  condChip: { backgroundColor: C.greenTint, borderWidth: 1, borderColor: C.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  pastChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.chip, borderWidth: 1, borderColor: C.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 },
  pastText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: C.ink },
  pastYear: { fontSize: 11, color: C.muted },
  condText: { fontSize: 12.5, fontFamily: 'DMSans-Bold', color: C.ink },
  condSub: { fontSize: 12, color: C.muted },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', paddingHorizontal: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 22, maxHeight: '88%' },
  modalTitle: { fontFamily: 'DMSans-Medium', fontSize: 20, color: '#383A33', marginBottom: 8 },
  modalSub: { fontSize: 13, color: '#4F5048', lineHeight: 19, marginBottom: 20 },
  modalToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0EBE1',
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
  },
  toggleInfo: { flex: 1 },
  toggleLabel: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33', marginBottom: 2 },
  toggleDesc: { fontSize: 12, color: '#4F5048' },
  optCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1.5, borderColor: '#E5DFD3', borderRadius: 12, padding: 14, marginBottom: 10, backgroundColor: '#fff' },
  optCardOn: { borderColor: '#2F4A1E', backgroundColor: '#EEF3E6' },
  optDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#C9C2B4', marginTop: 1 },
  optDotOn: { borderColor: '#2F4A1E', borderWidth: 6 },
  optTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  optTitle: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33', marginBottom: 2 },
  optDesc: { fontSize: 12, color: '#4F5048', lineHeight: 17 },
  optBadge: { backgroundColor: '#E9DFCF', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  optBadgeText: { fontSize: 10.5, fontFamily: 'DMSans-Bold', color: '#3C3D38' },
  modalActions: { flexDirection: 'row', gap: 10 },
  modalCancelBtn: { flex: 1, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: '#E5DFD3', alignItems: 'center' },
  modalCancelText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#4F5048' },
  modalConfirmBtn: { flex: 2, backgroundColor: '#5C7340', padding: 14, borderRadius: 10, alignItems: 'center' },
  modalConfirmDisabled: { opacity: 0.4 },
  modalConfirmText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#fff' },
  disclaimerBox: { backgroundColor: '#F0EBE1', borderRadius: 12, padding: 16, marginBottom: 16 },
  disclaimerText: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#383A33', marginBottom: 10 },
  disclaimerPoint: { fontSize: 12, color: '#4F5048', lineHeight: 20, marginBottom: 6 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: '#E5DFD3', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  checkboxChecked: { backgroundColor: '#5C7340', borderColor: '#5C7340' },
  checkboxLabel: { fontSize: 13, color: '#383A33', flex: 1, lineHeight: 18 },
})