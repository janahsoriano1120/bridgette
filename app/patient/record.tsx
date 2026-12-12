import { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Alert,
} from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { supabase } from '../../lib/supabase'
import { asRecordType, TYPE_META } from '../../lib/recordTypes'
import Icon from '../../components/Icon'
import ScreenBackground from '../../components/ScreenBackground'

type LabValue = {
  id: string
  test_name: string
  value: number
  unit: string
  reference_low: number | null
  reference_high: number | null
  is_flagged: boolean
  record_date: string
}

type RecordRow = {
  id: string
  lab_facility: string
  record_date: string
  record_type?: string | null
  title?: string | null
  summary?: string | null
  details?: any
  page_urls?: string[] | null
  photo_url?: string | null
}

type Props = {
  record: RecordRow
  onBack: () => void
}

const CATEGORIES: Record<string, string[]> = {
  Hematology: [
    'RBC Count', 'Hemoglobin', 'HCT', 'MCV', 'MCH', 'MCHC', 'RDW-CV',
    'WBC Count', 'Neutrophils', 'Lymphocytes', 'Monocytes', 'Eosinophils',
    'Basophils', 'Platelet Count',
  ],
  'Lipid Profile': [
    'Total Cholesterol', 'HDL Cholesterol', 'Non-HDL Cholesterol',
    'Triglycerides', 'LDL Cholesterol', 'VLDL Cholesterol', 'Total Cholesterol/HDL',
  ],
  'Clinical Chemistry': ['Glucose (Fasting)', 'Creatinine', 'eGFR', 'ALT (SGPT)', 'AST (SGOT)'],
  Hormones: ['Testosterone (Total)', 'DHEA-Sulfate'],
}

function getFlag(value: number, low: number | null, high: number | null) {
  if (high !== null && value > high) return 'high'
  if (low !== null && value < low) return 'low'
  return 'normal'
}

function prettyDate(d: string) {
  const dt = new Date(d + 'T00:00:00')
  if (isNaN(dt.getTime())) return d
  return dt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

export default function RecordDetail({ record, onBack }: Props) {
  const [labValues, setLabValues] = useState<LabValue[]>([])
  const [loading, setLoading] = useState(true)
  const [opening, setOpening] = useState<number | null>(null)

  const type = asRecordType(record.record_type ?? 'lab')
  const meta = TYPE_META[type]
  const title = record.title || record.lab_facility
  const pages = (record.page_urls && record.page_urls.length > 0
    ? record.page_urls
    : record.photo_url
    ? [record.photo_url]
    : []) as string[]
  const medications: { name: string; dosage: string | null; instructions: string | null }[] =
    Array.isArray(record.details?.medications) ? record.details.medications : []
  const provider: string | null = record.details?.provider_name ?? null
  const facility: string | null = record.details?.facility ?? (record.title ? record.lab_facility : null)

  useEffect(() => {
    fetchLabValues()
  }, [])

  async function fetchLabValues() {
    const { data, error } = await supabase
      .from('lab_values')
      .select('*')
      .eq('record_id', record.id)
      .order('test_name', { ascending: true })

    if (!error && data) setLabValues(data)
    setLoading(false)
  }

  async function openOriginal(index: number) {
    setOpening(index)
    try {
      const { data, error } = await supabase.storage
        .from('medical-records')
        .createSignedUrl(pages[index], 3600)
      if (error || !data?.signedUrl) {
        Alert.alert('Could not open the file', 'Please try again.')
        return
      }
      await Linking.openURL(data.signedUrl)
    } finally {
      setOpening(null)
    }
  }

  const categorized = new Set(Object.values(CATEGORIES).flat())
  const categories: Record<string, LabValue[]> = {}
  Object.entries(CATEGORIES).forEach(([name, tests]) => {
    categories[name] = labValues.filter((v) => tests.includes(v.test_name))
  })
  const others = labValues.filter((v) => !categorized.has(v.test_name))
  if (others.length > 0) categories['Other results'] = others

  const flagged = labValues.filter((v) => v.is_flagged)
  const hasLabs = labValues.length > 0
  const hasAnyDetail = hasLabs || !!record.summary || medications.length > 0

  return (
    <View style={styles.container}>
      <ScreenBackground />
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="back" size={18} color="#383A33" />
          </TouchableOpacity>
          <View style={styles.typePill}>
            <Icon name={meta.icon} size={13} color="#3F5229" />
            <Text style={styles.typePillText}>{meta.label}</Text>
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.date}>{prettyDate(record.record_date)}</Text>
          {(facility || provider) && (
            <Text style={styles.byline}>{[facility, provider].filter(Boolean).join(', ')}</Text>
          )}
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color="#5C7340" />
        ) : (
          <View style={styles.content}>
            {!!record.summary && (
              <Animated.View entering={FadeInDown} style={styles.card}>
                <Text style={styles.cardTitle}>About this document</Text>
                <Text style={styles.bodyText}>{record.summary}</Text>
                <Text style={styles.note}>Taken from what is printed on your document.</Text>
              </Animated.View>
            )}

            {medications.length > 0 && (
              <Animated.View entering={FadeInDown.delay(60)} style={styles.card}>
                <Text style={styles.cardTitle}>Medicines listed</Text>
                {medications.map((m, i) => (
                  <View key={i} style={[styles.medRow, i === medications.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={styles.medIcon}>
                      <Icon name="medication" size={16} color="#5C7340" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.medName}>{m.name}</Text>
                      {!!m.dosage && <Text style={styles.medDose}>{m.dosage}</Text>}
                      {!!m.instructions && <Text style={styles.medInstr}>{m.instructions}</Text>}
                    </View>
                  </View>
                ))}
              </Animated.View>
            )}

            {flagged.length > 0 && (
              <Animated.View entering={FadeInDown.delay(80)} style={styles.flaggedSection}>
                <View style={styles.flaggedTitleRow}>
                  <Icon name="flagged" size={16} color="#B5451B" />
                  <Text style={styles.flaggedTitle}>
                    {flagged.length} value{flagged.length !== 1 ? 's' : ''} outside reference range
                  </Text>
                </View>
                {flagged.map((v) => (
                  <View key={v.id} style={styles.flaggedItem}>
                    <Text style={styles.flaggedName}>{v.test_name}</Text>
                    <Text style={styles.flaggedValue}>{v.value} {v.unit}</Text>
                  </View>
                ))}
              </Animated.View>
            )}

            {Object.entries(categories).map(([category, values], catIndex) =>
              values.length > 0 ? (
                <Animated.View key={category} entering={FadeInDown.delay(100 + catIndex * 60)} style={styles.card}>
                  <Text style={styles.categoryTitle}>{category}</Text>
                  {values.map((v) => {
                    const flag = getFlag(v.value, v.reference_low, v.reference_high)
                    return (
                      <View key={v.id} style={styles.labRow}>
                        <View style={styles.labLeft}>
                          <Text style={styles.labName}>{v.test_name}</Text>
                          <Text style={styles.labRef}>
                            Ref: {v.reference_low ?? '-'} to {v.reference_high ?? '-'} {v.unit}
                            {v.record_date && v.record_date !== record.record_date ? `, from ${prettyDate(v.record_date)}` : ''}
                          </Text>
                        </View>
                        <View style={styles.labRight}>
                          <Text
                            style={[
                              styles.labValue,
                              flag === 'high' && styles.valueHigh,
                              flag === 'low' && styles.valueLow,
                            ]}
                          >
                            {v.value}
                          </Text>
                          <Text style={styles.labUnit}>{v.unit}</Text>
                        </View>
                        <View
                          style={[
                            styles.flagBadge,
                            flag === 'high' && styles.flagHigh,
                            flag === 'low' && styles.flagLow,
                            flag === 'normal' && styles.flagNormal,
                          ]}
                        >
                          <Icon
                            name={flag === 'high' ? 'up' : flag === 'low' ? 'down' : 'ok'}
                            size={14}
                            color={flag === 'high' ? '#B5451B' : flag === 'low' ? '#7B4B94' : '#5C7340'}
                          />
                        </View>
                      </View>
                    )
                  })}
                </Animated.View>
              ) : null
            )}

            {!hasAnyDetail && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Original file saved</Text>
                <Text style={styles.bodyText}>
                  No details could be read from this file, but your original is safe. Open it below to view it.
                </Text>
              </View>
            )}

            {pages.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Your original</Text>
                {pages.map((_, i) => (
                  <TouchableOpacity key={i} style={styles.openBtn} onPress={() => openOriginal(i)} disabled={opening !== null}>
                    {opening === i ? (
                      <ActivityIndicator size="small" color="#2F4A1E" />
                    ) : (
                      <Icon name="attach" size={16} color="#2F4A1E" />
                    )}
                    <Text style={styles.openBtnText}>
                      {pages.length > 1 ? `Open page ${i + 1}` : 'Open original file'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={{ height: 40 }} />
          </View>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 16 },
  roundBtn: {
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
    elevation: 2,
  },
  typePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF3E6',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 16,
    marginBottom: 8,
  },
  typePillText: { fontSize: 12, fontFamily: 'DMSans-Bold', color: '#3F5229' },
  title: { fontSize: 22, fontFamily: 'DMSans-Medium', color: '#383A33', marginBottom: 4 },
  date: { fontSize: 13, color: '#4F5048' },
  byline: { fontSize: 13, color: '#4F5048', marginTop: 2 },
  content: { paddingHorizontal: 16, paddingTop: 4 },

  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#DDD7CB',
  },
  cardTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#383A33', marginBottom: 8 },
  bodyText: { fontSize: 14, color: '#383A33', lineHeight: 21 },
  note: { fontSize: 11, color: '#4F5048', marginTop: 8 },

  medRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EBE5DA',
  },
  medIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  medName: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#383A33' },
  medDose: { fontSize: 13, color: '#5C7340', fontFamily: 'DMSans-Bold', marginTop: 2 },
  medInstr: { fontSize: 12, color: '#4F5048', marginTop: 2, lineHeight: 17 },

  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#2F4A1E',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 6,
  },
  openBtnText: { fontSize: 14, fontFamily: 'DMSans-Bold', color: '#2F4A1E' },

  flaggedSection: {
    backgroundColor: '#F6EDDA',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#DCC089',
  },
  flaggedTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  flaggedTitle: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#C4922A' },
  flaggedItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#E3D2A6',
  },
  flaggedName: { fontSize: 13, color: '#383A33' },
  flaggedValue: { fontSize: 13, fontFamily: 'DMSans-Bold', color: '#C4922A' },

  categoryTitle: {
    fontSize: 11,
    fontFamily: 'DMSans-Medium',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#4F5048',
    marginBottom: 12,
  },
  labRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#EBE5DA',
  },
  labLeft: { flex: 1 },
  labName: { fontSize: 13, fontWeight: '500', color: '#383A33', marginBottom: 2 },
  labRef: { fontSize: 11, color: '#4F5048' },
  labRight: { alignItems: 'flex-end', marginRight: 10 },
  labValue: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#383A33' },
  valueHigh: { color: '#B5451B' },
  valueLow: { color: '#7B4B94' },
  labUnit: { fontSize: 10, color: '#4F5048', marginTop: 1 },
  flagBadge: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  flagHigh: { backgroundColor: '#F5E2D8' },
  flagLow: { backgroundColor: '#EFE7F2' },
  flagNormal: { backgroundColor: '#EBEFE3' },
})
