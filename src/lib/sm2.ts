import { addDays } from './dates'
import type { Grade } from '../types'

export interface SrsState {
  ease: number
  interval: number
  repetitions: number
  lapses: number
}

export interface ScheduledCard extends SrsState {
  due: string
}

/** SuperMemo SM-2 quality: Again 1, Hard 3, Good 4, Easy 5. */
export const GRADE_QUALITY: Record<Grade, number> = {
  again: 1,
  hard: 3,
  good: 4,
  easy: 5,
}

export const INITIAL_SRS: SrsState = {
  ease: 2.5,
  interval: 0,
  repetitions: 0,
  lapses: 0,
}

export function updateEase(ease: number, quality: number): number {
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
  const next = Math.round((ease + delta) * 100) / 100
  return next < 1.3 ? 1.3 : next
}

/**
 * Classic SM-2. Ease is updated first, then the interval uses that ease
 * once the card has been recalled at least twice.
 * A miss (quality < 3) resets repetitions and schedules the card for tomorrow.
 */
export function gradeCard(state: SrsState, grade: Grade, today: string): ScheduledCard {
  const quality = GRADE_QUALITY[grade]
  const ease = updateEase(state.ease, quality)
  let interval: number
  let repetitions: number
  let lapses = state.lapses

  if (quality < 3) {
    repetitions = 0
    interval = 1
    lapses += 1
  } else if (state.repetitions <= 0) {
    interval = 1
    repetitions = 1
  } else if (state.repetitions === 1) {
    interval = 6
    repetitions = 2
  } else {
    interval = Math.max(1, Math.round(state.interval * ease))
    repetitions = state.repetitions + 1
  }

  return {
    ease,
    interval,
    repetitions,
    lapses,
    due: addDays(today, interval),
  }
}
