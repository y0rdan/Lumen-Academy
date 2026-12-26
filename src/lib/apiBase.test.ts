import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./native', () => ({
  isNativeApp: vi.fn(() => false),
  nativeApiBase: vi.fn(() => 'https://lumen-academy.yordan-borges.workers.dev'),
}))

import { apiUrl } from './apiBase'
import { isNativeApp, nativeApiBase } from './native'

describe('apiUrl', () => {
  afterEach(() => {
    vi.mocked(isNativeApp).mockReturnValue(false)
  })

  it('keeps relative API paths on web', () => {
    expect(apiUrl('/api/health')).toBe('/api/health')
  })

  it('prefixes the native API base inside Capacitor', () => {
    vi.mocked(isNativeApp).mockReturnValue(true)
    vi.mocked(nativeApiBase).mockReturnValue('https://lumen-academy.yordan-borges.workers.dev')
    expect(apiUrl('/api/auth/me')).toBe('https://lumen-academy.yordan-borges.workers.dev/api/auth/me')
  })
})
