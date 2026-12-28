import { useEffect, useState } from 'react'
import {
  ANIMATIONS_ENABLED,
  applyMotionDocumentState,
  areAnimationsActive,
  areDialColorsEnabled,
  prefersReducedMotion,
  readUserAnimationsPreference,
  setUserAnimationsEnabled,
  subscribeMotion,
} from './motion'

export function useMotionState() {
  const [, setTick] = useState(0)

  useEffect(() => {
    applyMotionDocumentState()
    const refresh = () => setTick((value) => value + 1)
    const unsubscribe = subscribeMotion(refresh)
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMedia = () => {
      applyMotionDocumentState()
      refresh()
    }
    media.addEventListener('change', onMedia)
    window.addEventListener('storage', onMedia)
    return () => {
      unsubscribe()
      media.removeEventListener('change', onMedia)
      window.removeEventListener('storage', onMedia)
    }
  }, [])

  return {
    masterEnabled: ANIMATIONS_ENABLED,
    userEnabled: readUserAnimationsPreference(),
    colorsEnabled: areDialColorsEnabled(),
    motionEnabled: areAnimationsActive(),
    reducedMotion: prefersReducedMotion(),
    setUserEnabled: setUserAnimationsEnabled,
  }
}
