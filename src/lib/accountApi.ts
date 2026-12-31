/**
 * Module overview: Client API helpers for account-related requests. These functions centralize endpoint calls and response handling for account operations.
 */

import { apiFetch } from './apiClient'
import { rememberNativeSession, writeNativeSessionToken } from './nativeSession'
import type { PriceId } from './pricing'
import type { Deck, Plan, Progress, QuizAttempt, Snapshot } from '../types'

export interface AccountUser {
  id: string
  email: string
  plan: Plan
  planStatus: string
  currentPeriodEnd: string | null
  trialEligible?: boolean
}

export interface AuthResult {
  ok: boolean
  error?: string
  user?: AccountUser
  sessionToken?: string
}

async function postJson(path: string, body: unknown): Promise<{ status: number; data: AuthResult & Record<string, unknown> }> {
  const response = await apiFetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({ ok: false }))) as AuthResult & Record<string, unknown>
  rememberNativeSession(data)
  return { status: response.status, data }
}

export async function fetchMe(): Promise<AccountUser | null> {
  try {
    const response = await apiFetch('/api/auth/me')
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
  await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
  writeNativeSessionToken(null)
}

export function requestReset(email: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/reset/request', { email })
}

export function confirmReset(token: string, password: string): Promise<{ status: number; data: AuthResult }> {
  return postJson('/api/auth/reset/confirm', { token, password })
}

export async function syncGuest(snapshot: Pick<Snapshot, 'decks' | 'progress'>): Promise<{ imported: number; skipped: number }> {
  const response = await apiFetch('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ decks: snapshot.decks, progress: snapshot.progress }),
  })
  if (!response.ok) return { imported: 0, skipped: snapshot.decks.length }
  const data = (await response.json()) as { imported?: number; skipped?: number }
  return { imported: data.imported ?? 0, skipped: data.skipped ?? 0 }
}

export async function startCheckout(priceId: PriceId): Promise<
  | { ok: true; url: string }
  | { ok: false; error: 'billing_disabled' | 'unauthorized' | 'price_unavailable' | 'retry' | 'failed' }
> {
  try {
    const response = await apiFetch('/api/billing/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ priceId }),
    })
    const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string; retryable?: boolean } | null
    if (response.status === 401) return { ok: false, error: 'unauthorized' }
    if (data?.error === 'price_unavailable') return { ok: false, error: 'price_unavailable' }
    if (data?.error === 'billing_disabled' || response.status === 503) return { ok: false, error: 'billing_disabled' }
    if (data?.retryable || data?.error === 'stripe_error' || response.status === 502) return { ok: false, error: 'retry' }
    if (data?.ok && data.url) return { ok: true, url: data.url }
    return { ok: false, error: 'failed' }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function openPortal(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const response = await apiFetch('/api/billing/portal', { method: 'POST' })
    const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null
    if (data?.ok && data.url) return { ok: true, url: data.url }
    return { ok: false, error: data?.error || 'billing_disabled' }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function exportAccount(): Promise<Record<string, unknown> | null> {
  try {
    const response = await apiFetch('/api/account/export')
    if (!response.ok) return null
    return (await response.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function deleteAccount(password: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await apiFetch('/api/account', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    const data = (await response.json().catch(() => ({ ok: false }))) as { ok?: boolean; error?: string }
    if (data.ok) writeNativeSessionToken(null)
    return { ok: Boolean(data.ok), error: data.error }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export async function updateAccount(input: { email: string; password?: string; currentPassword: string }): Promise<{ ok: boolean; error?: string; user?: AccountUser }> {
  try {
    const response = await apiFetch('/api/account', {
      method: 'PATCH',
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
  const response = await apiFetch('/api/decks')
  if (!response.ok) throw new Error('account')
  const data = (await response.json()) as { decks: Deck[]; progress: Progress }
  return data
}

export type { QuizAttempt }
