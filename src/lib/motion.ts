/** Master switch. Set to `false` to restore the previous static UI with no motion or dial recoloring. */
export const ANIMATIONS_ENABLED = true

export const MOTION_STORAGE_KEY = 'lumen-academy.animations'
export const MOTION_CLASS = 'lumen-motion'
export const DIAL_COLORS_CLASS = 'lumen-dial-colors'
export const MOTION_EVENT = 'lumen-academy:motion'

/** Shared dial color bands. Below `lowBelow` is red, below `highFrom` is yellow, otherwise green. */
export const DIAL_COLOR_THRESHOLDS = {
  lowBelow: 40,
  highFrom: 70,
} as const

export type DialBand = 'low' | 'mid' | 'high'

export const DIAL_BAND_COLORS = {
  low: '#C4452D',
  mid: '#C9922A',
  high: '#176048',
} as const

const listeners = new Set<() => void>()

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

export function dialBand(percent: number): DialBand {
  const value = clampPercent(percent)
  if (value < DIAL_COLOR_THRESHOLDS.lowBelow) return 'low'
  if (value < DIAL_COLOR_THRESHOLDS.highFrom) return 'mid'
  return 'high'
}

export function dialBandColor(percent: number): string {
  return DIAL_BAND_COLORS[dialBand(percent)]
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function readUserAnimationsPreference(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    const raw = localStorage.getItem(MOTION_STORAGE_KEY)
    if (raw === '0' || raw === 'false' || raw === 'off') return false
    return true
  } catch {
    return true
  }
}

export function writeUserAnimationsPreference(enabled: boolean): void {
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // Preference stays in memory for this session if storage is blocked.
  }
}

/** Dial colors and other feature visuals. Independent of reduced-motion. */
export function areDialColorsEnabled(): boolean {
  return ANIMATIONS_ENABLED && readUserAnimationsPreference()
}

/** Count-up, CSS motion, and hover lift. Off when reduced motion is requested. */
export function areAnimationsActive(): boolean {
  return areDialColorsEnabled() && !prefersReducedMotion()
}

export function applyMotionDocumentState(): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const colors = areDialColorsEnabled()
  root.classList.toggle(DIAL_COLORS_CLASS, colors)
  root.classList.toggle(MOTION_CLASS, colors && !prefersReducedMotion())
}

export function subscribeMotion(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function notifyMotionChange(): void {
  applyMotionDocumentState()
  listeners.forEach((listener) => listener())
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(MOTION_EVENT))
  }
}

export function setUserAnimationsEnabled(enabled: boolean): void {
  writeUserAnimationsPreference(enabled)
  notifyMotionChange()
}
