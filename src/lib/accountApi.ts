import { apiUrl } from './apiBase'
import type { PriceId } from './pricing'
import type { Deck, Plan, Progress, QuizAttempt, Snapshot } from '../types'

export interface AccountUser {
  id: string
  email: string
  plan: Plan
  planStatus: string
  currentPeriodEnd: string | null
}

export interface AuthResult {
  ok: boolean
  error?: string
  user?: AccountUser
}

async function postJson(path: string, body: unknown): Promise<{ status: number; data: AuthResult & Record<string, unknown> }> {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({ ok: false }))) as AuthResult & Record<string, unknown>
  return { status: response.status, data }
}

export async function fetchMe(): Promise<AccountUser | null> {
  try {
    const response = await fetch(apiUrl('/api/auth/me'), { credentials: 'same-origin' })
    if (!response.ok) return null
    const data = (await response.json()) as { user?: AccountUser | null }
    return data.user ?? null
  } catch {
    return null
  }
}

export function signUp(email: string, password: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/signup', { email, password })
}

export function signIn(email: string, password: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/login', { email, password })
}

export async function signOut(): Promise<void> {
  await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'same-origin' }).catch(() => undefined)
}

export function requestReset(email: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/reset/request', { email })
}

export function confirmReset(token: string, password: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/reset/confirm', { token, password })
}

export async function syncGuest(snapshot: Pick<Snapshot, 'decks' | 'progress'>): Promise<{ imported: number; skipped: number }> {
  const response = await fetch(apiUrl('/api/sync'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ decks: snapshot.decks, progress: snapshot.progress }),
  })
  if (!response.ok) return { imported: 0, skipped: snapshot.decks.length }
  const data = (await response.json()) as { imported?: number; skipped?: number }
  return { imported: data.imported ?? 0, skipped: data.skipped ?? 0 }
}

export async function startCheckout(priceId: PriceId): Promise<
  | { ok: true; url: string }
  | { ok: false; error: 'billing_disabled' | 'unauthorized' | 'price_unavailable' | 'failed' }
> {
  try {
    const response = await fetch(apiUrl('/api/billing/checkout'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ priceId }),
    })
    const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null
    if (response.status === 401) return { ok: false, error: 'unauthorized' }
    if (data?.error === 'price_unavailable') return { ok: false, error: 'price_unavailable' }
    if (data?.error === 'billing_disabled' || response.status === 503) return { ok: false, error: 'billing_disabled' }
    if (data?.ok && data.url) return { ok: true, url: data.url }
    return { ok: false, error: 'failed' }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function openPortal(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const response = await fetch(apiUrl('/api/billing/portal'), { method: 'POST', credentials: 'same-origin' })
    const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null
    if (data?.ok && data.url) return { ok: true, url: data.url }
    return { ok: false, error: data?.error || 'billing_disabled' }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function exportAccount(): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(apiUrl('/api/account/export'), { credentials: 'same-origin' })
    if (!response.ok) return null
    return (await response.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function deleteAccount(password: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(apiUrl('/api/account'), {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    const data = (await response.json().catch(() => ({ ok: false }))) as { ok?: boolean; error?: string }
    return { ok: Boolean(data.ok), error: data.error }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function updateAccount(input: { email: string; password?: string; currentPassword: string }): Promise<{ ok: boolean; error?: string; user?: AccountUser }> {
  try {
    const response = await fetch(apiUrl('/api/account'), {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    const data = (await response.json().catch(() => ({ ok: false }))) as { ok?: boolean; error?: string; user?: AccountUser }
    return { ok: Boolean(data.ok), error: data.error, user: data.user }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function loadAccountSnapshot(): Promise<{ decks: Deck[]; progress: Progress }> {
  const response = await fetch(apiUrl('/api/decks'), { credentials: 'same-origin' })
  if (!response.ok) throw new Error('account')
  const data = (await response.json()) as { decks: Deck[]; progress: Progress }
  return data
}

export type { QuizAttempt }
