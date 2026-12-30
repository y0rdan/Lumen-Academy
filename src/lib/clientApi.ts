import type { Locale, Plan } from '../types'
import type { TranscriptResult } from './youtubeTranscript'
import { apiFetch } from './apiClient'
import { generateFromText, type GenerateFailure, type GenerateInput, type GenerateResult } from './generate'
import { inputCap, type PriceId } from './pricing'

function offlineFallback(input: GenerateInput, text: string): GenerateResult {
  const local = generateFromText(text, {
    language: input.language,
    title: input.title,
    cert: input.cert,
  })
  if (!local.ok) return local
  return {
    ok: true,
    demo: false,
    fallback: true,
    offlineFallback: true,
    truncated: false,
    title: local.title,
    description: 'Generated locally because the AI service was unavailable.',
    cards: local.cards,
    sourceLabel: input.sourceType === 'pdf' ? 'PDF' : input.sourceType === 'txt' ? 'TXT' : '',
    language: input.language,
    sourceType: input.sourceType,
    examQuestions: local.examQuestions,
    studyGuide: local.studyGuide,
  }
}

export async function generateDeck(input: GenerateInput, plan: Plan = 'free'): Promise<GenerateResult> {
  const text = typeof input.text === 'string' ? input.text : ''
  const cap = inputCap(plan)
  if (text.length > cap) return { ok: false, error: 'too_long' }
  try {
    const response = await apiFetch('/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
    if (response.status === 401) {
      const denied = (await response.json().catch(() => null)) as GenerateFailure | null
      if (denied?.error === 'sign_in_required') {
        return { ok: false, error: 'sign_in_required' }
      }
    }
    if (response.status === 429) {
      return { ok: false, error: 'rate_limited' }
    }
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
    return { ok: false, error: 'ai_failed' }
  }
}

export async function fetchYoutubeTranscript(url: string, language: Locale): Promise<TranscriptResult> {
  try {
    const response = await apiFetch('/api/youtube/transcript', {
      method: 'POST',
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
  models?: { standard: string; pro: string }
}> {
  const offline = { online: false, llmConfigured: false, billingEnabled: false }
  try {
    const response = await apiFetch('/api/health')
    if (!response.ok) return offline
    const data = (await response.json()) as {
      llmConfigured?: boolean
      billingEnabled?: boolean
      models?: { standard?: unknown; pro?: unknown }
    }
    const models =
      typeof data.models?.standard === 'string' && typeof data.models.pro === 'string'
        ? { standard: data.models.standard, pro: data.models.pro }
        : undefined
    return {
      online: true,
      llmConfigured: Boolean(data.llmConfigured),
      billingEnabled: Boolean(data.billingEnabled),
      ...(models ? { models } : {}),
    }
  } catch {
    return offline
  }
}

export async function requestCheckout(priceId: PriceId): Promise<{ charged: boolean }> {
  try {
    const response = await apiFetch('/api/checkout', {
      method: 'POST',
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
