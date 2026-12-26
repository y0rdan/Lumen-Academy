import { Capacitor } from '@capacitor/core'
import { Keyboard, KeyboardResize } from '@capacitor/keyboard'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'

export async function initNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  document.documentElement.classList.add('native-app')
  document.documentElement.classList.add(`native-${Capacitor.getPlatform()}`)
  try {
    await StatusBar.setStyle({ style: Style.Dark })
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#efe6d6' })
    }
  } catch {
    // Status bar APIs are unavailable in some simulator hosts.
  }
  try {
    await Keyboard.setResizeMode({ mode: KeyboardResize.Body })
    await Keyboard.setScroll({ isDisabled: false })
  } catch {
    // Keyboard plugin is optional if the native bridge is missing.
  }
  try {
    await SplashScreen.hide()
  } catch {
    // Splash hide is best-effort after the first paint.
  }
}
