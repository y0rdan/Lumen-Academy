import { describe, expect, it } from 'vitest'
import { easeOutCubic } from './useCountUp'

describe('count-up easing', () => {
  it('starts at 0 and finishes at 1', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
  })

  it('eases out so later frames move less', () => {
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
    expect(easeOutCubic(0.25)).toBeLessThan(easeOutCubic(0.75))
  })
})
