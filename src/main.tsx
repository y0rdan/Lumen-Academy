import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/fraunces/400.css'
import '@fontsource/fraunces/600.css'
import '@fontsource/fraunces/700.css'
import '@fontsource/outfit/400.css'
import '@fontsource/outfit/500.css'
import '@fontsource/outfit/600.css'
import { App } from './App'
import { applyMotionDocumentState } from './lib/motion'
import { isNativeApp } from './lib/native'
import { initNativeShell } from './native'
import { AppProvider } from './state/AppState'
import { initKeyboardAvoidance } from './lib/keyboard'
import { initTheme } from './lib/theme'
import './index.css'

applyMotionDocumentState()
initTheme()

if (import.meta.env.PROD && 'serviceWorker' in navigator && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

void initNativeShell()
initKeyboardAvoidance()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <App />
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
)
