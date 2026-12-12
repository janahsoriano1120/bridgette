import { View, StyleSheet } from 'react-native'
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg'

// Soft fades at the top and bottom edge of a scrolling area, so content melts into
// the background instead of being cut off in a hard line. Put it inside the area's wrapper.
export default function EdgeFades({ color = '#F5F2EC', top = 28, bottom = 36, solidTop = 0, solidBottom = 0 }: { color?: string; top?: number; bottom?: number; solidTop?: number; solidBottom?: number }) {
  return (
    <>
      <View pointerEvents="none" style={[s.fade, { top: 0, height: top }]}>
        <Svg width="100%" height={top}>
          <Defs>
            <LinearGradient id="edgeTop" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity="1" />
              <Stop offset={String(solidTop)} stopColor={color} stopOpacity="1" />
              <Stop offset="1" stopColor={color} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={top} fill="url(#edgeTop)" />
        </Svg>
      </View>
      <View pointerEvents="none" style={[s.fade, { bottom: 0, height: bottom }]}>
        <Svg width="100%" height={bottom}>
          <Defs>
            <LinearGradient id="edgeBottom" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity="0" />
              <Stop offset={String(1 - solidBottom)} stopColor={color} stopOpacity="1" />
              <Stop offset="1" stopColor={color} stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height={bottom} fill="url(#edgeBottom)" />
        </Svg>
      </View>
    </>
  )
}

const s = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0 },
})
