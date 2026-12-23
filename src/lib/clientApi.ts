import type { Locale, Plan } from '../types'
import type { TranscriptResult } from './youtubeTranscript'
import { apiUrl } from './apiBase'
import { buildGeneration, type GenerateFailure, type GenerateInput, type GenerateResult } from './generate'
import { inputCap, type PriceId } from './pricing'

export async function generateDeck(input: GenerateInput, plan: Plan = 'free'): Promise<GenerateResult> {
  const text = typeof input.text === 'string' ? input.text : ''
  const cap = inputCap(plan)
  if (text.length > cap) return { ok: false, error: 'too_long' }
  try {
    const response = await fetch(apiUrl('/api/generate'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (response.status === 401) {
      const denied = (await response.json().catch(() => null)) as GenerateFailure | null
      if (denied?.error === 'sign_in_required') {
        const local = await buildGeneration(input)
        if (local.ok) return { ...local, signInRequired: true }
        return { ok: false, error: 'sign_in_required' }
      }
    }
    if (response.status === 429) return { ok: false, error: 'rate_limited' }
    if (response.status === 413 || response.status === 503) {
      const data = (await response.json().catch(() => null)) as GenerateFailure | null
      if (data?.ok === false && (data.error === 'too_long' || data.error === 'disabled')) return data
      return { ok: false, error: response.status === 503 ? 'disabled' : 'too_long' }
    }
    if (!response.ok) throw new Error(String(response.status))
    const data = (await response.json()) as GenerateResult
    if (!data || typeof data !== 'object' || !('ok' in data)) throw new Error('bad payload')
    return data
  } catch {
    return buildGeneration(input)
  }
}

export async function fetchYoutubeTranscript(url: string, language: Locale): Promise<TranscriptResult> {
  try {
    const response = await fetch(apiUrl('/api/youtube/transcript'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, language }),
    })
    if (response.status === 429) return { ok: false, error: 'rate_limited' }
    if (response.status === 401) return { ok: false, error: 'sign_in_required' }
    const data = (await response.json().catch(() => null)) as TranscriptResult | null
    if (!data || data.ok !== true || typeof data.text !== 'string' || !data.text.trim()) {
      return { ok: false, error: data && data.ok === false ? data.error : 'blocked' }
    }
    return data
  } catch {
    return { ok: false, error: 'blocked' }
  }
}

export async function fetchHealth(): Promise<{
  online: boolean
  llmConfigured: boolean
  billingEnabled: boolean
  previewProToggle: boolean
}> {
  const offline = { online: false, llmConfigured: false, billingEnabled: false, previewProToggle: false }
  try {
    const response = await fetch(apiUrl('/api/health'), { credentials: 'same-origin' })
    if (!response.ok) return offline
    const data = (await response.json()) as { llmConfigured?: boolean; billingEnabled?: boolean; previewProToggle?: boolean }
    return {
      online: true,
      llmConfigured: Boolean(data.llmConfigured),
      billingEnabled: Boolean(data.billingEnabled),
      previewProToggle: Boolean(data.previewProToggle),
    }
  } catch {
    return offline
  }
}

export async function requestCheckout(priceId: PriceId): Promise<{ charged: boolean }> {
  try {
    const response = await fetch(apiUrl('/api/checkout'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ priceId }),
    })
    if (!response.ok) return { charged: false }
    const data = (await response.json()) as { charged?: boolean }
    return { charged: Boolean(data.charged) }
  } catch {
    return { charged: false }
  }
}

