import { describe, expect, it } from 'vitest'
import { dueTodayFillPercent, streakFillPercent } from './dashboardMetrics'
import { DIAL_BAND_COLORS, DIAL_COLOR_THRESHOLDS, clampPercent, dialBand, dialBandColor } from './motion'

describe('dial color bands', () => {
  it('uses the shared thresholds for red, yellow, and green', () => {
    expect(DIAL_COLOR_THRESHOLDS).toEqual({ lowBelow: 40, highFrom: 70 })
    expect(dialBand(0)).toBe('low')
    expect(dialBand(39)).toBe('low')
    expect(dialBand(40)).toBe('mid')
    expect(dialBand(69)).toBe('mid')
    expect(dialBand(70)).toBe('high')
    expect(dialBand(100)).toBe('high')
  })

  it('maps each band to a warm Lumen shade', () => {
    expect(dialBandColor(12)).toBe(DIAL_BAND_COLORS.low)
    expect(dialBandColor(55)).toBe(DIAL_BAND_COLORS.mid)
    expect(dialBandColor(88)).toBe(DIAL_BAND_COLORS.high)
  })

  it('clamps out-of-range percentages before banding', () => {
    expect(clampPercent(-8)).toBe(0)
    expect(clampPercent(140)).toBe(100)
    expect(dialBand(-8)).toBe('low')
    expect(dialBand(140)).toBe('high')
  })
})

describe('dashboard dial fills', () => {
  it('keeps streak fill tied to a 7-day week', () => {
    expect(streakFillPercent(0)).toBe(0)
    expect(streakFillPercent(3)).toBe(43)
    expect(streakFillPercent(7)).toBe(100)
    expect(streakFillPercent(12)).toBe(100)
  })

  it('keeps due-today fill at 100 when nothing is due and drops 10 points per card', () => {
    expect(dueTodayFillPercent(0)).toBe(100)
    expect(dueTodayFillPercent(5)).toBe(50)
    expect(dueTodayFillPercent(10)).toBe(0)
    expect(dueTodayFillPercent(14)).toBe(0)
  })
})
