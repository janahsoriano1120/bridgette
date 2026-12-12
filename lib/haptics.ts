import { requireOptionalNativeModule } from 'expo'

// Small taps for popups and selections, using the haptics module that ships inside Expo Go.
// Quietly does nothing if it is not available.
const Native: any = requireOptionalNativeModule('ExpoHaptics')

export function tick() {
  try { Native?.selectionAsync?.() } catch (e) {}
}
export function thump() {
  try { Native?.impactAsync?.('light') } catch (e) {}
}
