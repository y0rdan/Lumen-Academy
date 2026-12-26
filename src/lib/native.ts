import { Capacitor } from '@capacitor/core'

export const DEFAULT_NATIVE_API_BASE = 'https://lumen-academy.yordan-borges.workers.dev'

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export function nativeApiBase(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '')
  return configured || DEFAULT_NATIVE_API_BASE
}
