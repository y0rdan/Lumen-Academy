import { useEffect, useRef, useState } from 'react'
import { clampPercent } from './motion'

export function easeOutCubic(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress))
  return 1 - (1 - clamped) ** 3
}

export function useCountUp(target: number, animate: boolean, duration = 980, clamp = true): number {
  const clamped = clamp ? clampPercent(target) : Math.max(0, Math.round(Number.isFinite(target) ? target : 0))
  const [shown, setShown] = useState(() => (animate ? 0 : clamped))
  const shownRef = useRef(shown)
  shownRef.current = shown

  useEffect(() => {
    if (!animate) {
      setShown(clamped)
      return
    }
    const from = shownRef.current
    if (from === clamped) return
    const started = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration)
      setShown(Math.round(from + (clamped - from) * easeOutCubic(progress)))
      if (progress < 1) frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [animate, clamped, duration])

  return shown
}
