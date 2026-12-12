import { useRef, useState } from 'react'
import { Animated, Dimensions, PanResponder, View } from 'react-native'

// Swipe in from the left edge to go back. The page follows your finger and the
// page you are returning to is revealed underneath.
export default function SwipeBack({ onBack, behind, children }: { onBack: () => void; behind?: React.ReactNode; children: React.ReactNode }) {
  const cb = useRef(onBack)
  cb.current = onBack
  const x = useRef(new Animated.Value(0)).current
  const width = Dimensions.get('window').width
  const [active, setActive] = useState(false)
  const startX = useRef(9999)

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => { startX.current = e.nativeEvent.pageX; return false },
      onMoveShouldSetPanResponderCapture: (_e, g) => startX.current < 24 && g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderGrant: () => setActive(true),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => { x.setValue(Math.max(0, g.dx)) },
      onPanResponderRelease: (_e, g) => {
        if (g.dx > width * 0.3 || g.vx > 0.6) {
          Animated.timing(x, { toValue: width, duration: 180, useNativeDriver: true }).start(() => {
            cb.current()
            x.setValue(0)
            setActive(false)
          })
        } else {
          Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start(() => setActive(false))
        }
      },
      onPanResponderTerminate: () => { Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(() => setActive(false)) },
    })
  ).current

  const dim = x.interpolate({ inputRange: [0, width], outputRange: [0.14, 0], extrapolate: 'clamp' })
  const parallax = x.interpolate({ inputRange: [0, width], outputRange: [-width * 0.28, 0], extrapolate: 'clamp' })

  return (
    <View style={{ flex: 1, backgroundColor: behind ? '#F5F2EC' : 'transparent' }} {...pan.panHandlers}>
      {active && !!behind && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, transform: [{ translateX: parallax }] }}>
          {behind}
        </Animated.View>
      )}
      {active && !!behind && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#1F2A17', opacity: dim }} />
      )}
      <Animated.View
        style={{
          flex: 1,
          transform: [{ translateX: x }],
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 14,
          shadowOffset: { width: -4, height: 0 },
        }}
      >
        {children}
      </Animated.View>
    </View>
  )
}
