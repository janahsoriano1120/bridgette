import { Image, StyleSheet } from 'react-native'
import { BlurView } from 'expo-blur'

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' } as const

// Same watercolor image as before, with a soft blur layer on top.
export default function ScreenBackground({ intensity = 20 }: { intensity?: number }) {
  return (
    <>
      <Image source={require('../assets/care-team-bg.jpg')} style={fill} resizeMode="cover" />
      <BlurView intensity={intensity} tint="light" style={StyleSheet.absoluteFill} pointerEvents="none" />
    </>
  )
}