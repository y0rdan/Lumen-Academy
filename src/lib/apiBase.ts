import { isNativeApp, nativeApiBase } from './native'

export function apiUrl(path: string): string {
  if (isNativeApp()) return `${nativeApiBase()}${path}`
  const base = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
  return `${base}${path}`
}
