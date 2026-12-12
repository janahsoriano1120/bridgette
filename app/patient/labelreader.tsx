import { usePlan } from '../../store/planStore'
import { hasFeature } from '../../lib/plans'
import { useContext, useEffect, useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Alert, ActivityIndicator, Modal, useWindowDimensions } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { EmbeddedCtx } from '../../lib/embedded'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import { tick } from '../../lib/haptics'
import { loadAllergies, allergyMatches } from '../../lib/allergies'
import { scanLabel, ScanError, ScanResult, Label, Photo, PhotoRole, portionView, allergenGroups, tiles, defaultServings, servingsToLimit } from '../../lib/labelReader'
import { explain, SHOW_UNREVIEWED_CLAIMS, flagsFor, FLAGS_ON, FLAG_RULES } from '../../lib/ingredientGlossary'
import Icon from '../../components/Icon'
import Example from '../../components/LabelExamples'

const GREEN = '#2F4A1E'
const INK = '#383A33'
const MUTED = '#4F5048'
const LINE = '#DDD7CB'
const RED = '#C8524A'
const AMBER = '#D99A1E'
const GREEN_OK = '#5C7340'

const SLOTS: { role: PhotoRole; title: string; hint: string; tip: string }[] = [
  { role: 'front', title: 'Front of the pack', hint: 'Shows which product it is', tip: 'Show the whole front, with the brand and product name easy to read.' },
  { role: 'nutrition', title: 'Nutrition facts', hint: 'The whole table, flat and sharp', tip: 'Fill the frame with the whole table, from the title to the last line. Hold the pack flat and avoid glare.' },
  { role: 'ingredients', title: 'Ingredients', hint: 'The full list, every line', tip: 'Get every line of the list, and the Contains line if there is one. Move closer if the text is small.' },
]

type Picked = { uri: string; data: string }

export default function LabelReaderScreen({ onBack, onOpenGrocery, onOpenAllergies, initialLabel }: { onBack: () => void; onOpenGrocery?: () => void; onOpenAllergies?: () => void; initialLabel?: Label | null }) {
  const embedded = useContext(EmbeddedCtx)
  const userId = useAuthStore((st) => st.session)?.user.id
  const premium = hasFeature(usePlan(), 'per_food_ai')

  const [photos, setPhotos] = useState<Partial<Record<PhotoRole, Picked>>>({})
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ScanResult | null>(initialLabel ? { label: initialLabel, used: 0, limit: 0, remaining: 0, premium, counted: false } : null)
  const [servings, setServings] = useState(initialLabel ? defaultServings(initialLabel) : 1)
  const [added, setAdded] = useState(!!initialLabel)
  const [limitMsg, setLimitMsg] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [example, setExample] = useState<PhotoRole | null>(null)
  const [showFull, setShowFull] = useState(false)
  const { width: screenW } = useWindowDimensions()
  const [mine, setMine] = useState<string[]>([])
  useEffect(() => { let alive = true; if (userId) loadAllergies(userId).then((a) => { if (alive) setMine(a) }).catch(() => {}); return () => { alive = false } }, [userId])
  const [showIng, setShowIng] = useState(false)

  const ready = SLOTS.every((sl) => photos[sl.role])

  async function take(role: PhotoRole, camera: boolean): Promise<boolean> {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (perm.status !== 'granted') { Alert.alert('Permission needed', camera ? 'Allow camera access to take the photo.' : 'Allow photo access to pick the photo.'); return false }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.5, base64: true, allowsEditing: false }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts)
    const a = !r.canceled ? r.assets?.[0] : null
    if (a?.base64) { tick(); setPhotos((p) => ({ ...p, [role]: { uri: a.uri, data: a.base64! } })); setProblem(null); return true }
    return false
  }
  const [guide, setGuide] = useState<number | null>(null)

  async function guideShoot() {
    if (guide === null) return
    const ok = await take(SLOTS[guide].role, true)
    if (!ok) return
    if (guide >= SLOTS.length - 1) setGuide(null)
    else setGuide(guide + 1)
  }

  async function pickThree() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (perm.status !== 'granted') { Alert.alert('Permission needed', 'Allow photo access to pick the photos.'); return }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.5, base64: true, allowsMultipleSelection: true, selectionLimit: 3, orderedSelection: true } as any)
    if (r.canceled) return
    const a = r.assets || []
    if (a.length !== 3 || a.some((x) => !x.base64)) { Alert.alert('Pick 3 photos', 'Select all three in this order: front of the pack, nutrition facts, then ingredients.'); return }
    tick()
    setPhotos({ front: { uri: a[0].uri, data: a[0].base64! }, nutrition: { uri: a[1].uri, data: a[1].base64! }, ingredients: { uri: a[2].uri, data: a[2].base64! } })
    setProblem(null)
  }

  function choose(role: PhotoRole) {
    Alert.alert('Add photo', undefined, [
      { text: 'Take a photo', onPress: () => take(role, true) },
      { text: 'Choose from library', onPress: () => take(role, false) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  async function scan() {
    if (!ready || busy) return
    setBusy(true); setProblem(null); setLimitMsg(null)
    try {
      const payload: Photo[] = SLOTS.map((sl) => ({ role: sl.role, data: photos[sl.role]!.data, media_type: 'image/jpeg' }))
      const res = await scanLabel(payload)
      const l = res.label
      if (l.same_product === false) { setProblem('These photos look like different products. Retake them from the same pack.'); setBusy(false); return }
      if (!l.nutrition_readable || !l.ingredients_readable) {
        setProblem(`${!l.nutrition_readable ? 'The nutrition facts' : 'The ingredients'} could not be read. Retake that photo closer, flat and in good light. This scan was not counted.`)
        setBusy(false); return
      }
      setServings(defaultServings(l)); setShowFull(false); setShowIng(false)
      setAdded(false)
      setResult(res)
    } catch (e: any) {
      if (e instanceof ScanError && (e.code === 'monthly_limit' || e.code === 'trial_over')) setLimitMsg(e.code)
      else setProblem(`${e?.message || 'Could not read the label. Please try again.'}${(e as any)?.detail ? ` (${(e as any).detail})` : ''}`)
    }
    setBusy(false)
  }

  async function addToList() {
    if (!result || !userId || added) return
    const { error } = await supabase.from('grocery_items').insert({ user_id: userId, product_name: result.label.product_name || 'Scanned product', label: result.label })
    if (error) { Alert.alert('Could not add', String(error.message || '').includes('grocery_items') ? 'Run supabase/grocery_items.sql in the Supabase SQL editor first.' : 'Please try again in a moment.'); return }
    tick(); setAdded(true)
  }

  function reset() { setPhotos({}); setResult(null); setAdded(false); setProblem(null); setLimitMsg(null) }

  const header = (
    <View style={[s.header, embedded && { display: 'none' }]}>
      <TouchableOpacity onPress={onBack} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Back"><Icon name="back" size={20} color={GREEN} /></TouchableOpacity>
      <Text style={s.title}>Label Reader</Text>
      <View style={{ width: 40 }} />
    </View>
  )

  if (result) {
    const l = result.label
    const pack = Math.max(1, Math.round(l.servings_per_container || 1))
    const t = tiles(l, servings)
    const portions = portionView(l)
    const groups = allergenGroups(l)
    const hits = allergyMatches(l, mine)
    const chips = Array.from(new Set([...groups, ...l.contains_statement.map((c) => c.toLowerCase())])).filter((c, i, arr) => !arr.some((o, j) => j !== i && o.length > c.length && o.includes(c)))
    const items = explain(l.ingredients)
    const flags = FLAGS_ON ? flagsFor(l.ingredients) : []
    const levelOf = (raw: string): 'limit' | 'watch' | null => {
      if (!FLAGS_ON) return null
      const hit = FLAG_RULES.filter((r) => r.match.test(raw.replace(/\(.*?\)|\{.*?\}/g, ' ')) || r.match.test(raw))
      return hit.some((h) => h.level === 'limit') ? 'limit' : hit.length ? 'watch' : null
    }
    const p = l.per_serving
    const rows: [string, string | null][] = [
      ['Calories', p.calories !== null ? String(p.calories) : null],
      ['Total fat', p.total_fat_g !== null ? `${p.total_fat_g} g` : null],
      ['Saturated fat', p.saturated_fat_g !== null ? `${p.saturated_fat_g} g` : null],
      ['Cholesterol', p.cholesterol_mg !== null ? `${p.cholesterol_mg} mg` : null],
      ['Sodium', p.sodium_mg !== null ? `${p.sodium_mg} mg` : null],
      ['Total carbohydrate', p.total_carbohydrate_g !== null ? `${p.total_carbohydrate_g} g` : null],
      ['Dietary fiber', p.dietary_fiber_g !== null ? `${p.dietary_fiber_g} g` : null],
      ['Total sugars', p.total_sugars_g !== null ? `${p.total_sugars_g} g` : null],
      ['Added sugars', p.added_sugars_g !== null ? `${p.added_sugars_g} g` : null],
      ['Protein', p.protein_g !== null ? `${p.protein_g} g` : null],
    ]
    // Our own cutoffs: one food using up 40% or more of a day's limit is flagged red.
    const barColor = (x: number) => (x >= 40 ? RED : x >= 15 ? AMBER : GREEN_OK)
    const worst = t.filter((x) => x.key !== 'kcal' && x.perPct >= 40).sort((a, b) => b.perPct - a.perPct)[0]
    const sugarT = t.find((x) => x.key === 'sugar')
    const others = t.filter((x) => x.key !== 'sugar')
    const sugarG = (p.added_sugars_g ?? p.total_sugars_g) !== null && (p.added_sugars_g ?? p.total_sugars_g) !== undefined ? ((p.added_sugars_g ?? p.total_sugars_g) as number) * servings : null
    const tsp = sugarG !== null ? sugarG / 4 : 0
    const slots = Math.min(12, Math.max(6, Math.ceil(tsp)))
    const hot = !!sugarT && sugarT.pct >= 40
    return (
      <View style={s.root}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
          <View style={s.hero}>
            <Text style={s.heroName}>{l.product_name || 'Scanned product'}</Text>
            <Text style={s.heroSub}>{l.serving_size_text ? `1 serving = ${l.serving_size_text}` : 'Serving size not shown'}{pack > 1 ? `  |  ${l.servings_is_approximate ? 'about ' : ''}${pack} servings per pack` : ''}</Text>
          </View>

          {hits.length > 0 && (
            <View style={s.allergyBox}>
              <Icon name="flagged" size={26} color="#FFFFFF" />
              <View style={{ flex: 1 }}>
                <Text style={s.allergyHead}>Contains {hits.join(', ')}</Text>
                <Text style={s.allergyBody}>{hits.length > 1 ? 'These are' : 'This is'} on your allergy list. Best to skip this product.</Text>
              </View>
            </View>
          )}
          {hits.length === 0 && mine.length === 0 && onOpenAllergies && (
            <TouchableOpacity onPress={onOpenAllergies} style={{ marginTop: 12, marginHorizontal: 4 }}><Text style={s.link}>Add your allergies to get a warning on products like this</Text></TouchableOpacity>
          )}

          <View style={s.intake}>
            <View style={s.intakeTop}>
              <Text style={s.intakeTitle}>Select intake</Text>
              {pack > 1 && (
                <View style={s.seg}>
                  <TouchableOpacity style={[s.segBtn, servings !== pack && s.segOn]} onPress={() => { tick(); if (servings === pack) setServings(1) }}><Text style={[s.segTxt, servings !== pack && s.segTxtOn]}>By serving</Text></TouchableOpacity>
                  <TouchableOpacity style={[s.segBtn, servings === pack && s.segOn]} onPress={() => { tick(); setServings(pack) }}><Text style={[s.segTxt, servings === pack && s.segTxtOn]}>Whole pack</Text></TouchableOpacity>
                </View>
              )}
            </View>
            <View style={s.stepRow2}>
              <TouchableOpacity style={s.stepSq} onPress={() => { tick(); setServings((n) => Math.max(1, n - 1)) }} accessibilityLabel="Fewer servings"><Text style={s.stepSqTxt}>-</Text></TouchableOpacity>
              <Text style={s.stepBig}>{servings} {servings === 1 ? 'serving' : 'servings'}</Text>
              <TouchableOpacity style={s.stepSq} onPress={() => { tick(); setServings((n) => n + 1) }} accessibilityLabel="More servings"><Text style={s.stepSqTxt}>+</Text></TouchableOpacity>
            </View>
          </View>

          {sugarT && sugarG !== null && (
            <View style={[s.sugarCard, hot && s.sugarCardHot]}>
              <View style={s.sugarTitleRow}>
                <Text style={s.sugarTitle}>Sugar impact</Text>
                {hot && <View style={s.alertDot}><Icon name="flagged" size={14} color="#FFFFFF" /></View>}
              </View>
              <View style={s.sugarHead}>
                <Text style={[s.sugarBig, hot && { color: RED }, { flex: 1 }]}>{Math.round(tsp * 10) / 10} teaspoons of sugar</Text>
              </View>
              <View style={s.subRow}>
                <Text style={s.sugarSub}>{Math.round(sugarG * 10) / 10} g in {servings} {servings === 1 ? 'serving' : 'servings'}</Text>
                <View style={s.pillSoft}><Text style={s.pillSoftTxt}>{sugarT.pct}% of the WHO daily limit</Text></View>
              </View>
              <View style={s.spoons}>
                {Array.from({ length: slots }).map((_, i) => {
                  const f = Math.max(0, Math.min(1, tsp - i))
                  const w = Math.floor((screenW - 32 - 32 - 2 - 5 * 6) / 6)
                  const h = Math.round(w * 0.503)
                  return (
                    <View key={i} style={{ width: w, height: h }}>
                      <Image source={require('../../assets/sugar-spoon.png')} style={{ width: w, height: h, opacity: 0.16, position: 'absolute' }} resizeMode="contain" />
                      {f > 0 && (
                        <View style={{ width: w * f, height: h, overflow: 'hidden', position: 'absolute' }}>
                          <Image source={require('../../assets/sugar-spoon.png')} style={{ width: w, height: h }} resizeMode="contain" />
                        </View>
                      )}
                    </View>
                  )
                })}
              </View>
              <Text style={s.cubeCaption}>Each spoon is 1 teaspoon. The first 6 are the WHO daily limit.{tsp > slots ? `  Plus ${Math.round(tsp - slots)} more.` : ''}</Text>
            </View>
          )}

          {worst && (
            <View style={s.alertBox}>
              <Icon name="flagged" size={26} color={RED} />
              <Text style={s.alertTxt}>{worst.key === 'sugar' ? '' : `${worst.label}: `}{servingsToLimit(worst.perPct, worst.limit)}</Text>
            </View>
          )}

          {others.map((x) => (
            <View key={x.key} style={s.factCard}>
              <View style={s.tileTop}>
                <Text style={s.factLabel}>{x.label}</Text>
                <Text style={[s.factBig2, x.pct >= 40 && { color: RED }]}>{x.big}</Text>
              </View>
              <View style={s.trackThin}><View style={[s.fillThin, { width: `${Math.min(100, x.pct)}%`, backgroundColor: barColor(x.pct) }]} /></View>
              <Text style={[s.factNote, x.pct >= 40 && { color: RED }]}>{x.over ? `Over the WHO daily limit (${x.pct}%)` : `${x.pct}% of the WHO daily limit`} ({x.limit})</Text>
            </View>
          ))}
          <Text style={s.small}>WHO limits are general guidance for adults, with 2,000 calories as the reference. They are not a personal limit.</Text>

          <Text style={s.heading}>What is in it</Text>
          <View style={s.block}>
            <Text style={s.listText}>
              {l.ingredients.map((raw, i) => {
                const lvl = levelOf(raw)
                return (
                  <Text key={raw + i} style={lvl === 'limit' ? s.hiRed : lvl === 'watch' ? s.hiAmber : undefined}>
                    {raw.replace(/\s+/g, ' ').trim()}{i < l.ingredients.length - 1 ? ', ' : ''}
                  </Text>
                )
              })}
            </Text>
            {flags.length > 0 && (
              <View style={s.notes}>
                {flags.map((f) => (
                  <View key={f.group} style={s.noteRow}>
                    <View style={[s.dot, { backgroundColor: f.level === 'limit' ? RED : AMBER }]} />
                    <Text style={s.noteText}>
                      <Text style={s.noteTitle}>{f.title}. </Text>
                      {f.group === 'sugar' ? `Sugar goes by ${f.found.length} ${f.found.length === 1 ? 'name' : 'names'} in this list: ${f.found.map((x) => x.replace(/\s+/g, ' ').trim()).join(', ')}. They all count as added sugar. ` : ''}
                      {f.group === 'sugar' && (p.added_sugars_g === 0 || p.total_sugars_g === 0) ? 'The label shows 0 g of sugar, but sugar names are in the ingredients. ' : ''}
                      {f.text}<Text style={s.noteSrc}> {f.source}.</Text>
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {chips.length > 0 && (
            <>
              <Text style={s.heading}>Contains</Text>
              <View style={s.chipRowWrap}>{chips.map((c) => <View key={c} style={s.allergen}><Text style={s.allergenTxt}>{c}</Text></View>)}</View>
            </>
          )}

          {portions && (
            <>
              <Text style={s.heading}>By the piece</Text>
              <View style={s.block}>
                {portions.map((r, i) => (
                  <View key={r.label} style={[s.portion, i > 0 && s.divider]}>
                    <Text style={s.portionLabel}>{r.label}</Text>
                    <Text style={s.portionVal}>{r.sugarG} g sugar, {r.tsp} tsp</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          <TouchableOpacity style={s.fold} onPress={() => setShowFull((v) => !v)} accessibilityRole="button">
            <Text style={s.foldTxt}>Full label numbers (per serving)</Text>
            <Icon name={showFull ? 'up' : 'down'} size={18} color={GREEN} />
          </TouchableOpacity>
          {showFull && (
            <View style={s.block}>
              {rows.filter((r) => r[1] !== null).map(([k, v], i) => (
                <View key={k} style={[s.portion, i > 0 && s.divider]}><Text style={s.portionLabel}>{k}</Text><Text style={s.portionVal}>{v}</Text></View>
              ))}
              {l.reference_basis ? <Text style={s.small}>Percent values on the pack use {l.reference_basis}.</Text> : null}
            </View>
          )}

          <TouchableOpacity style={s.fold} onPress={() => setShowIng((v) => !v)} accessibilityRole="button">
            <Text style={s.foldTxt}>Each ingredient in plain words ({items.length})</Text>
            <Icon name={showIng ? 'up' : 'down'} size={18} color={GREEN} />
          </TouchableOpacity>
          {showIng && (
            <View style={s.block}>
              {items.map(({ raw, entry }, i) => (
                <View key={raw + i} style={[s.ing, i > 0 && s.divider]}>
                  <Text style={s.ingName}>{entry ? entry.name : raw}{entry ? <Text style={s.ingKind}>{`  ${entry.kind}`}</Text> : null}</Text>
                  <Text style={s.ingWhat}>{entry ? entry.what : 'Not in our list yet. Shown as printed on the label.'}</Text>
                  {entry?.claim && (entry.reviewed || SHOW_UNREVIEWED_CLAIMS) ? <Text style={s.ingClaim}>{entry.claim}{entry.source ? ` Source: ${entry.source}.` : ''}</Text> : null}
                </View>
              ))}
            </View>
          )}

          <Text style={s.small}>Read from your photos. Check the numbers against the pack. {result.limit > 0 ? `${result.remaining} scan${result.remaining === 1 ? '' : 's'} left${premium ? ' this month' : ' in your free trial'}. ` : 'Saved from your earlier scan. '}Not medical advice. Ask your doctor how food fits your plan.</Text>

          <View style={s.linkRow}>
            {added && onOpenGrocery ? <TouchableOpacity onPress={onOpenGrocery}><Text style={s.link}>View grocery list</Text></TouchableOpacity> : <View />}
            <TouchableOpacity onPress={reset}><Text style={s.link}>Scan another product</Text></TouchableOpacity>
          </View>
        </ScrollView>

        <View style={s.dock}>
          <TouchableOpacity style={[s.dockBtn, added && { backgroundColor: '#EEF3E6' }]} onPress={addToList} disabled={added} accessibilityRole="button">
            <Icon name={added ? 'ok' : 'add'} size={18} color={added ? GREEN : '#FFFFFF'} />
            <Text style={[s.primaryText, added && { color: GREEN }]}>{added ? 'Added to cart' : 'Add to cart'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  return (
    <View style={s.root}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 60 }} showsVerticalScrollIndicator={false}>
        <View style={s.banner}>
          <Image source={require('../../assets/label-banner.jpg')} style={s.bannerImg} resizeMode="cover" accessibilityElementsHidden />
          <View style={s.bannerText}>
            <Text style={s.bannerTitle}>Read the label before it goes in your cart</Text>
          </View>
        </View>
        <View style={s.intro}>
          <Text style={s.introBody}>Take three photos of a packaged food. Bridgette reads what is printed and shows it in plain words, with the whole-pack total.</Text>
          <Text style={s.introSmall}>{premium ? '15 scans a month on your plan.' : '3 free trial scans. Premium gets 15 a month.'}</Text>
        </View>

        {limitMsg && (
          <View style={s.limit}>
            <Text style={s.limitTitle}>{limitMsg === 'monthly_limit' ? 'No scans left this month' : 'Your free trial scans are used'}</Text>
            <Text style={s.limitBody}>{limitMsg === 'monthly_limit' ? 'Your scans renew on the 1st.' : 'Upgrade to Premium to scan 15 products a month.'}</Text>
          </View>
        )}

        {!ready && (
          <>
            <TouchableOpacity style={s.primary} onPress={() => { setGuide(0) }} accessibilityRole="button">
              <Icon name="camera" size={18} color="#FFFFFF" />
              <Text style={s.primaryText}>Take the 3 photos</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.secondary} onPress={pickThree} accessibilityRole="button">
              <Text style={s.secondaryText}>Or choose all 3 from your library</Text>
            </TouchableOpacity>
            <Text style={[s.small, { marginBottom: 14 }]}>Library: select them in this order, front, nutrition facts, ingredients.</Text>
          </>
        )}
        {SLOTS.map((sl, i) => {
          const pk = photos[sl.role]
          return (
            <TouchableOpacity key={sl.role} style={s.slot} onPress={() => choose(sl.role)} accessibilityRole="button" accessibilityLabel={`Add photo: ${sl.title}`}>
              {pk ? <Image source={{ uri: pk.uri }} style={s.thumb} /> : <Example role={sl.role} size={64} />}
              <View style={{ flex: 1 }}>
                <Text style={s.slotTitle}>{i + 1}. {sl.title}</Text>
                <Text style={s.slotHint}>{pk ? 'Tap to retake' : sl.hint}</Text>
                <TouchableOpacity onPress={() => setExample(sl.role)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={`See an example of ${sl.title}`}><Text style={s.exLink}>See example</Text></TouchableOpacity>
              </View>
              {pk && <Icon name="ok" size={20} color={GREEN} />}
            </TouchableOpacity>
          )
        })}
        <Text style={s.small}>All three photos are needed. The front tells us which product it is, and the ingredients are hard to read on the pack.</Text>

        {problem && <Text style={s.problem}>{problem}</Text>}

        <TouchableOpacity style={[s.primary, (!ready || busy) && { opacity: 0.45 }]} onPress={scan} disabled={!ready || busy} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Read the label</Text>}
        </TouchableOpacity>
        {onOpenAllergies && <TouchableOpacity style={s.secondary} onPress={onOpenAllergies}><Text style={s.secondaryText}>{mine.length ? `My allergies (${mine.length})` : 'Set my allergies'}</Text></TouchableOpacity>}
        {onOpenGrocery && <TouchableOpacity style={s.secondary} onPress={onOpenGrocery}><Text style={s.secondaryText}>Open grocery list</Text></TouchableOpacity>}
      </ScrollView>

      <Modal visible={guide !== null} transparent animationType="slide" onRequestClose={() => setGuide(null)}>
        <View style={s.exBackdrop}>
          <View style={s.exCard}>
            {guide !== null && (
              <>
                <Text style={s.exStep}>Step {guide + 1} of {SLOTS.length}</Text>
                <Example role={SLOTS[guide].role} size={170} />
                <Text style={s.exTitle}>{SLOTS[guide].title}</Text>
                <Text style={s.exTip}>{SLOTS[guide].tip}</Text>
                <TouchableOpacity style={s.exBtn} onPress={guideShoot} accessibilityRole="button"><Text style={s.exBtnText}>Open camera</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => setGuide(null)} style={{ marginTop: 12, padding: 6 }}><Text style={s.exLink}>Cancel</Text></TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!example} transparent animationType="fade" onRequestClose={() => setExample(null)}>
        <TouchableOpacity style={s.exBackdrop} activeOpacity={1} onPress={() => setExample(null)}>
          <View style={s.exCard}>
            {example && <Example role={example} size={200} />}
            <Text style={s.exTitle}>{SLOTS.find((x) => x.role === example)?.title}</Text>
            <Text style={s.exTip}>{SLOTS.find((x) => x.role === example)?.tip}</Text>
            <Text style={s.exNote}>A drawing, not a real product.</Text>
            <TouchableOpacity style={s.exBtn} onPress={() => setExample(null)}><Text style={s.exBtnText}>Got it</Text></TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F5F2EC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, paddingBottom: 10, paddingHorizontal: 16 },
  roundBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: 'rgba(47,74,30,0.12)', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  intake: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: LINE, padding: 14, marginTop: 14 },
  intakeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  intakeTitle: { fontSize: 15, fontFamily: 'DMSans-Bold', color: INK },
  seg: { flexDirection: 'row', backgroundColor: '#EFE9DD', borderRadius: 20, padding: 3 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 17 },
  segOn: { backgroundColor: GREEN },
  segTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: MUTED },
  segTxtOn: { color: '#FFFFFF' },
  stepRow2: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  stepSq: { width: 62, height: 54, borderRadius: 14, backgroundColor: '#DCE6D3', alignItems: 'center', justifyContent: 'center' },
  stepSqTxt: { fontSize: 22, fontFamily: 'DMSans-Medium', color: GREEN, lineHeight: 26},
  stepBig: { fontSize: 20, fontFamily: 'DMSans-Bold', color: INK },
  sugarCard: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1.5, borderColor: LINE, padding: 16, marginTop: 14 },
  sugarCardHot: { borderColor: RED },
  sugarTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sugarTitle: { fontSize: 16, fontFamily: 'DMSans-Bold', color: GREEN },
  alertDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' },
  pillSoft: { backgroundColor: '#EFE9DD', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  pillSoftTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: INK },
  spoons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16 },
  alertBox: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FBE9E6', borderWidth: 1, borderColor: '#F0C9C3', borderRadius: 18, padding: 16, marginTop: 14 },
  alertTxt: { flex: 1, fontSize: 15, fontFamily: 'DMSans-Medium', color: '#8E2F27', lineHeight: 21},
  factCard: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16, marginTop: 12 },
  factLabel: { fontSize: 17, color: INK },
  factBig2: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  allergyBox: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: RED, borderRadius: 18, padding: 16, marginTop: 14 },
  allergyHead: { fontSize: 15, fontFamily: 'DMSans-Bold', color: '#FFFFFF', textTransform: 'capitalize' },
  allergyBody: { fontSize: 13, color: '#FFFFFF', marginTop: 2, lineHeight: 19},
  heading: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK, marginTop: 26, marginBottom: 10, marginLeft: 4 },
  amountRow: { marginTop: 16, gap: 10 },
  sugarBlock: { marginTop: 22, marginHorizontal: 4 },
  sugarHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  sugarArt: { width: 120, height: 96 },
  sugarBig: { fontSize: 24, fontFamily: 'DMSans-Bold', color: INK, lineHeight: 30},
  sugarSub: { fontSize: 13, color: INK },
  cubes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16 },
  cube: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#EEE9DE', overflow: 'hidden', justifyContent: 'flex-end' },
  cubeBeyond: { borderWidth: 1.5, borderColor: '#C8524A' },
  cubeFill: { width: '100%' },
  cubeCaption: { fontSize: 13, color: INK, marginTop: 12, lineHeight: 19 },
  facts: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, marginTop: 22, paddingHorizontal: 16 },
  factRow: { paddingVertical: 14 },
  factBig: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK },
  trackThin: { height: 6, borderRadius: 3, backgroundColor: '#EEE9DE', marginTop: 8, overflow: 'hidden' },
  fillThin: { height: 6, borderRadius: 3 },
  factNote: { fontSize: 12, color: MUTED, marginTop: 6 },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, marginHorizontal: 4 },
  link: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN, textDecorationLine: 'underline' },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, backgroundColor: 'rgba(245,242,236,0.96)', borderTopWidth: 1, borderTopColor: '#E5DFD3' },
  dockBtn: { height: 52, borderRadius: 26, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  takeaway: { fontSize: 14, fontFamily: 'DMSans-Bold', color: RED, lineHeight: 20, marginTop: 14, marginHorizontal: 4 },
  takeawaySub: { fontSize: 12, fontFamily: 'DMSans-Regular', color: MUTED, lineHeight: 18 },
  askBlock: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16, marginTop: 16 },
  hero: { marginTop: 10, paddingHorizontal: 4 },
  heroName: { fontSize: 22, fontFamily: 'DMSans-Bold', color: GREEN, lineHeight: 28},
  heroSub: { fontSize: 13, color: MUTED, marginTop: 4, lineHeight: 19 },
  heroAsk: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED, marginBottom: 10 },
  heroRow: { gap: 10 },
  chipsRow: { flexDirection: 'row', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: '#CFC8B8', backgroundColor: '#FFFFFF' },
  pillOn: { backgroundColor: GREEN, borderColor: GREEN },
  pillTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: GREEN },
  pillTxtOn: { color: '#FFFFFF' },
  stepBtnW: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  stepTxtW: { fontSize: 20, fontFamily: 'DMSans-Bold', color: GREEN },
  stepValW: { fontSize: 17, fontFamily: 'DMSans-Medium', color: INK, minWidth: 110, textAlign: 'center' },
  tile: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16, marginBottom: 10 },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  tileLabel: { fontSize: 14, fontFamily: 'DMSans-Medium', color: MUTED },
  tileBig: { fontSize: 20, fontFamily: 'DMSans-Medium', color: INK },
  track: { height: 10, borderRadius: 5, backgroundColor: '#EEE9DE', marginTop: 10, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  tileNote: { fontSize: 13, color: MUTED, marginTop: 8, lineHeight: 19 },
  listText: { fontSize: 15, color: INK, lineHeight: 26 },
  hiRed: { backgroundColor: '#F8D9D4', color: '#A93C33', fontFamily: 'DMSans-Medium' },
  hiAmber: { backgroundColor: '#FBE8B8', color: '#7A5206', fontFamily: 'DMSans-Medium' },
  notes: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#EEE9DE', gap: 10 },
  noteRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 6 },
  noteText: { flex: 1, fontSize: 13, color: MUTED, lineHeight: 20 },
  noteTitle: { fontFamily: 'DMSans-Bold', color: INK },
  noteSrc: { color: '#8A8B80' },
  flag: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, borderLeftWidth: 5, padding: 14, marginBottom: 10 },
  flagTitle: { fontSize: 15, fontFamily: 'DMSans-Bold' },
  flagFound: { fontSize: 13, color: INK, marginTop: 4, lineHeight: 19 },
  flagText: { fontSize: 13, color: MUTED, marginTop: 6, lineHeight: 19 },
  flagSource: { fontSize: 12, color: '#8A8B80', marginTop: 6 },
  chipRowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  allergen: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#FBE9E6', borderWidth: 1, borderColor: '#F0C9C3' },
  allergenTxt: { fontSize: 13, fontFamily: 'DMSans-Medium', color: RED, textTransform: 'capitalize' },
  fold: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, paddingHorizontal: 16, height: 52, marginTop: 14, marginBottom: 8 },
  foldTxt: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  banner: { borderRadius: 20, overflow: 'hidden', backgroundColor: '#2F4A1E', aspectRatio: 1400 / 782 },
  bannerImg: { width: '100%', height: '100%' },
  bannerText: { position: 'absolute', left: 16, top: 0, bottom: 0, width: '46%', justifyContent: 'center' },
  bannerTitle: { fontSize: 17, fontFamily: 'DMSans-Bold', color: '#FFFFFF', lineHeight: 23},
  intro: { marginTop: 10, marginBottom: 16, paddingHorizontal: 4 },
  introTitle: { fontSize: 24, fontFamily: 'DMSans-Medium', color: INK, lineHeight: 30 },
  introBody: { fontSize: 14, color: MUTED, lineHeight: 21, marginTop: 8 },
  introSmall: { fontSize: 12, color: '#8A8B80', marginTop: 10 },
  limit: { backgroundColor: '#FBEBDD', borderRadius: 16, padding: 16, marginBottom: 12 },
  limitTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  limitBody: { fontSize: 13, color: MUTED, marginTop: 4, lineHeight: 19 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, padding: 12, marginBottom: 10 },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#EEF3E6' },
  thumbEmpty: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  slotTitle: { fontSize: 15, fontFamily: 'DMSans-Medium', color: INK },
  slotHint: { fontSize: 13, color: MUTED, marginTop: 2 },
  exLink: { fontSize: 13, fontFamily: 'DMSans-Medium', color: GREEN, marginTop: 4, textDecorationLine: 'underline' },
  exBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  exCard: { backgroundColor: '#F5F2EC', borderRadius: 22, padding: 20, alignItems: 'center', width: '100%', maxWidth: 340 },
  exStep: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED, marginBottom: 10 },
  exTitle: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK, marginTop: 14 },
  exTip: { fontSize: 14, color: MUTED, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  exNote: { fontSize: 12, color: '#8A8B80', marginTop: 8 },
  exBtn: { marginTop: 16, height: 46, borderRadius: 14, backgroundColor: GREEN, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  exBtnText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  problem: { fontSize: 13, color: '#C4611A', lineHeight: 19, marginTop: 10, marginHorizontal: 4 },
  small: { fontSize: 12, color: MUTED, lineHeight: 18, marginTop: 10, marginHorizontal: 4 },
  primary: { marginTop: 18, height: 50, borderRadius: 14, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryText: { fontSize: 15, fontFamily: 'DMSans-Medium', color: '#FFFFFF' },
  secondary: { marginTop: 10, height: 48, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 14, fontFamily: 'DMSans-Medium', color: GREEN },
  section: { fontSize: 13, fontFamily: 'DMSans-Bold', color: MUTED, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  block: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: LINE, padding: 16 },
  divider: { borderTopWidth: 1, borderTopColor: '#EEE9DE' },
  product: { fontSize: 20, fontFamily: 'DMSans-Medium', color: INK },
  sub: { fontSize: 13, color: MUTED, marginTop: 3 },
  body: { fontSize: 14, color: INK, lineHeight: 21 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12 },
  stepLabel: { fontSize: 13, color: MUTED, flex: 1, paddingRight: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#EEF3E6', alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 18, fontFamily: 'DMSans-Bold', color: GREEN },
  stepVal: { fontSize: 16, fontFamily: 'DMSans-Medium', color: INK, minWidth: 24, textAlign: 'center' },
  packLine: { paddingVertical: 12 },
  packLabel: { fontSize: 12, fontFamily: 'DMSans-Bold', color: MUTED },
  packAmount: { fontSize: 18, fontFamily: 'DMSans-Medium', color: INK, marginTop: 2 },
  packSub: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 2 },
  portion: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  portionLabel: { fontSize: 14, color: INK },
  portionVal: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  ing: { paddingVertical: 10 },
  ingName: { fontSize: 14, fontFamily: 'DMSans-Medium', color: INK },
  ingKind: { fontSize: 12, color: MUTED, fontFamily: 'DMSans-Regular' },
  ingWhat: { fontSize: 13, color: MUTED, lineHeight: 19, marginTop: 2 },
  ingClaim: { fontSize: 13, color: INK, lineHeight: 19, marginTop: 4 },
})
