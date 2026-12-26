import { isNativeApp } from './native'

const STORAGE_KEY = 'lumen-academy.native-session'
const TOKEN_RE = /^ses_[0-9a-f]{32}\.[0-9a-f]{64}$/i

export function readNativeSessionToken(): string | null {
  if (!isNativeApp()) return null
  try {
    const token = localStorage.getItem(STORAGE_KEY)?.trim() ?? ''
    return TOKEN_RE.test(token) ? token : null
  } catch {
    return null
  }
}

export function writeNativeSessionToken(token: string | null | undefined): void {
  if (!isNativeApp()) return
  try {
    if (token && TOKEN_RE.test(token)) localStorage.setItem(STORAGE_KEY, token)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Private WebView storage can reject writes; the next sign-in can retry.
  }
}

export function rememberNativeSession(payload: unknown): void {
  if (!payload || typeof payload !== 'object') return
  const token = (payload as { sessionToken?: unknown }).sessionToken
  if (typeof token === 'string') writeNativeSessionToken(token)
}
