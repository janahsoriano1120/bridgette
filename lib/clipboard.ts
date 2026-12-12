import { requireOptionalNativeModule } from 'expo'

// Copies text straight to the clipboard using the clipboard module that ships inside Expo Go.
const Native: any = requireOptionalNativeModule('ExpoClipboard')

export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && (navigator as any).clipboard?.writeText) {
      await (navigator as any).clipboard.writeText(text)
      return true
    }
    if (Native?.setStringAsync) {
      await Native.setStringAsync(text, { inputFormat: 'plainText' })
      return true
    }
  } catch (e) {}
  return false
}
