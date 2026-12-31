/**
 * Module overview: Low-level API client helpers for sending requests to the application backend and interpreting responses.
 */

import { apiUrl } from './apiBase'
import { isNativeApp } from './native'
import { readNativeSessionToken } from './nativeSession'

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (isNativeApp()) {
    headers.set('x-lumen-client', 'capacitor')
    const token = readNativeSessionToken()
    if (token && !headers.has('authorization')) headers.set('authorization', `Bearer ${token}`)
  }
  return fetch(apiUrl(path), {
    ...init,
    credentials: isNativeApp() ? 'include' : (init.credentials ?? 'same-origin'),
    headers,
  })
}
