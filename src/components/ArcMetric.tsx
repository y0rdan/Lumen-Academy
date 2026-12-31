/**
 * Module overview: Reusable dashboard metric visualization. It renders a compact visual indicator from the metric values supplied by the dashboard.
 */

import { useEffect, useRef, useState } from 'react'
import { clampPercent, dialBand } from '../lib/motion'
import { useMotionState } from '../lib/useMotion'

const TICKS = Array.from({ length: 11 }, (_, index) => {
  const angle = (180 + (180 * index) / 10) * (Math.PI / 180)
  return {
    x1: 80 + 57 * Math.cos(angle),
    y1: 78 + 57 * Math.sin(angle),
    x2: 80 + 65 * Math.cos(angle),
    y2: 78 + 65 * Math.sin(angle),
  }
})

function useDialFill(target: number, animate: boolean): number {
  const clamped = clampPercent(target)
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
    const duration = 980
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - (1 - progress) ** 3
      setShown(Math.round(from + (clamped - from) * eased))
      if (progress < 1) frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [animate, clamped])

  return shown
}

export function ArcMetric({
  label,
  value,
  detail,
  tone = 'primary',
}: {
  label: string
  value: number
  detail: string
  tone?: 'primary' | 'pine' | 'ember'
}) {
  const motion = useMotionState()
  const target = clampPercent(value)
  const shown = useDialFill(target, motion.motionEnabled)
  const band = dialBand(shown)
  const className = motion.colorsEnabled
    ? `arc-metric arc-metric-band-${band}`
    : `arc-metric arc-metric-${tone}`

  return (
    <article className={className} data-band={motion.colorsEnabled ? band : tone} data-value={target}>
      <p className="arc-metric-label">{label}</p>
      <div className="arc-metric-gauge" aria-label={`${label}: ${target}%`}>
        <svg viewBox="0 0 160 96" role="img" aria-hidden="true">
          <path className="arc-metric-track" d="M15 78 A65 65 0 0 1 145 78" pathLength="100" />
          <path className="arc-metric-progress" d="M15 78 A65 65 0 0 1 145 78" pathLength="100" strokeDasharray={`${shown} 100`} />
          {TICKS.map((tick, index) => (
            <line key={index} className="arc-metric-tick" x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} />
          ))}
        </svg>
        <div className="arc-metric-value">
          <strong>{shown}%</strong>
        </div>
      </div>
      <p className="arc-metric-detail">{detail}</p>
    </article>
  )
}
