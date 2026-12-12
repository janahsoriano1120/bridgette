import { View, Text } from 'react-native'

// Small drawn examples of the three label photos. Generic on purpose, no real brands.
// Designed on a 120 x 120 canvas and scaled to any size.
const GREEN = '#2F4A1E'
const INK = '#383A33'
const BAR = '#C9C2B2'

function Bar({ w, h = 4, c = BAR, mt = 4 }: { w: number | string; h?: number; c?: string; mt?: number }) {
  return <View style={{ width: w as any, height: h, borderRadius: 2, backgroundColor: c, marginTop: mt }} />
}

function Front() {
  return (
    <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 74, height: 100, borderRadius: 10, backgroundColor: '#EEF3E6', borderWidth: 2, borderColor: GREEN, overflow: 'hidden', alignItems: 'center' }}>
        <View style={{ width: '100%', height: 26, backgroundColor: GREEN }} />
        <Text style={{ fontSize: 9, fontWeight: '700', color: '#FFFFFF', position: 'absolute', top: 8 }}>BRAND</Text>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: GREEN, marginTop: 10 }} />
        <Text style={{ fontSize: 9, fontWeight: '700', color: INK, marginTop: 6 }}>Product</Text>
        <Bar w={44} mt={5} />
        <Bar w={30} mt={4} />
      </View>
    </View>
  )
}

function Nutrition() {
  const rows = ['Calories', 'Total Fat', 'Sodium', 'Sugars', 'Protein']
  return (
    <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 84, height: 106, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: INK, padding: 5 }}>
        <Text style={{ fontSize: 10, fontWeight: '800', color: INK }}>Nutrition Facts</Text>
        <View style={{ height: 3, backgroundColor: INK, marginTop: 3 }} />
        {rows.map((r) => (
          <View key={r} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: BAR, paddingVertical: 4 }}>
            <Text style={{ fontSize: 8, color: INK }}>{r}</Text>
            <View style={{ width: 16, height: 4, borderRadius: 2, backgroundColor: BAR }} />
          </View>
        ))}
      </View>
    </View>
  )
}

function Ingredients() {
  return (
    <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 94, height: 92, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: GREEN, borderRadius: 6, padding: 7 }}>
        <Text style={{ fontSize: 8, fontWeight: '800', color: GREEN }}>INGREDIENTS:</Text>
        <Bar w="100%" mt={5} />
        <Bar w="94%" mt={4} />
        <Bar w="100%" mt={4} />
        <Bar w="88%" mt={4} />
        <Bar w="60%" mt={4} />
        <Text style={{ fontSize: 8, fontWeight: '800', color: INK, marginTop: 7 }}>CONTAINS:</Text>
        <Bar w="50%" mt={4} c={GREEN} />
      </View>
    </View>
  )
}

export default function Example({ role, size = 64 }: { role: 'front' | 'nutrition' | 'ingredients'; size?: number }) {
  const scale = size / 120
  return (
    <View style={{ width: size, height: size, borderRadius: size > 100 ? 18 : 12, backgroundColor: '#EEF3E6', overflow: 'hidden' }}>
      <View style={{ width: 120, height: 120, transform: [{ scale }], transformOrigin: 'top left' } as any}>
        {role === 'front' ? <Front /> : role === 'nutrition' ? <Nutrition /> : <Ingredients />}
      </View>
    </View>
  )
}
