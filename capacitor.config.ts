import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.lumenacademy.app',
  appName: 'Lumen Academy',
  webDir: 'dist',
  backgroundColor: '#efe6d6',
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    backgroundColor: '#efe6d6',
    scrollEnabled: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#efe6d6',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#efe6d6',
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
}

export default config
