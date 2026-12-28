import { describe, expect, it } from 'vitest'
import { keyboardInsetFromViewport } from './keyboard'

describe('mobile keyboard viewport', () => {
  it('measures how much of the layout viewport the keyboard covers', () => {
    expect(keyboardInsetFromViewport(844, 508, 0)).toBe(336)
    expect(keyboardInsetFromViewport(844, 844, 0)).toBe(0)
    expect(keyboardInsetFromViewport(844, 500, 20)).toBe(324)
  })
})
