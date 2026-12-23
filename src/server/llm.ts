import { interleaveCards, MERGED_CARD_CAP, selectSourceChunks } from '../lib/chunks'
import type { GeneratedCard, LlmDraft } from '../lib/generate'
import { MAX_OUTPUT_TOKENS } from '../lib/pricing'
import { mergeExamQuestions, mergeStudyGuides, readModelExtras } from '../lib/studyPack'
import type { Locale } from '../types'
import type { ApiEnv } from './guards'

export function llmApiKey(env: ApiEnv): string | undefined {
  const key = env.LLM_API_KEY?.trim() || env.Open_router_API?.trim()
  return key || undefined
}

const SYSTEM_PROMPT =
  'You build an exam-readiness pack strictly from the source text. Do not add facts that are not in the source. Respond with JSON only: {"title":"","description":"","cards":[{"front":"","back":"","explanation":""}],"examQuestions":[{"prompt":"","choices":["","","",""],"correctIndex":0,"explanation":"","topic":""}],"studyGuide":{"summary":"","sections":[{"title":"","takeaways":[""],"terms":[{"term":"","definition":""}],"formulas":[""],"examTips":[""]}]}}. Write 4 to 8 cards and 4 to 8 exam questions. Each exam question needs exactly 4 plausible choices from the source, one correctIndex, a one-sentence explanation, and a short topic tag. The study guide needs a summary plus topic sections with key notes, terms, formulas or rules when the source has them, and exam tips. Front is a short question or term. Back is the answer. Explanations must not repeat the front and back verbatim.'

function readCards(value: unknown): GeneratedCard[] | null {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { cards?: unknown }).cards)) return null
  const cards: GeneratedCard[] = []
  for (const card of (value as { cards: unknown[] }).cards) {
    if (!card || typeof card !== 'object') continue
    const record = card as { front?: unknown; back?: unknown; explanation?: unknown }
    const front = typeof record.front === 'string' ? record.front.trim() : ''
    const back = typeof record.back === 'string' ? record.back.trim() : ''
    const explanation = typeof record.explanation === 'string' ? record.explanation.trim() : ''
    if (front.length < 2 || back.length < 2 || front.toLowerCase() === back.toLowerCase()) continue
    cards.push({
      front: front.slice(0, 280),
      back: back.slice(0, 500),
      explanation: (explanation || back).slice(0, 500),
    })
  }
  return cards.length >= 3 ? cards : null
}

function parseDraft(content: string, titleHint: string): LlmDraft | null {
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(content.slice(start, end + 1)) as { title?: unknown; description?: unknown }
    const cards = readCards(parsed)
    if (!cards) return null
    const extras = readModelExtras(parsed)
    return {
      title: typeof parsed.title === 'string' ? parsed.title.trim() : titleHint,
      description: typeof parsed.description === 'string' ? parsed.description.trim() : undefined,
      cards,
      examQuestions: extras.examQuestions,
      studyGuide: extras.studyGuide,
    }
  } catch {
    return null
  }
}

async function callOnce(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  key: string,
  input: { text: string; language: Locale; title?: string },
  dropFormat: boolean,
  timeoutMs: number,
): Promise<{ status: number; draft: LlmDraft | null }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const body: Record<string, unknown> = {
    model: env.LLM_MODEL || 'gpt-4o-mini',
    temperature: 0.2,
    max_tokens: MAX_OUTPUT_TOKENS,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Language: ${input.language === 'es' ? 'Spanish' : 'English'}\nTitle hint: ${input.title || ''}\n\nSource:\n${input.text}`,
      },
    ],
  }
  if (!dropFormat) body.response_format = { type: 'json_object' }
  try {
    const headers: Record<string, string> = {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
    }
    if (env.Open_router_API && !env.LLM_API_KEY) {
      headers['http-referer'] = 'https://lumen.study'
      headers['x-title'] = 'Lumen'
    }
    const response = await fetchImpl(env.LLM_API_URL || 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(body),
    })
    if (!response.ok) return { status: response.status, draft: null }
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const content = payload.choices?.[0]?.message?.content
    if (!content) return { status: response.status, draft: null }
    return { status: response.status, draft: parseDraft(content, input.title || '') }
  } catch {
    return { status: 0, draft: null }
  } finally {
    clearTimeout(timer)
  }
}

async function completeChunk(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  key: string,
  input: { text: string; language: Locale; title?: string },
): Promise<LlmDraft | null> {
  const budgetMs = 22_000
  const started = Date.now()
  let dropFormat = false
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const remaining = budgetMs - (Date.now() - started)
    if (remaining < 400) return null
    const result = await callOnce(env, fetchImpl, key, input, dropFormat, Math.min(12_000, remaining))
    if (result.draft) return result.draft
    if ((result.status === 400 || result.status === 404) && !dropFormat) {
      dropFormat = true
      continue
    }
    if (result.status === 429 || result.status >= 500 || result.status === 0) continue
    return null
  }
  return null
}

export async function completeWithLlm(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  input: { text: string; language: Locale; title?: string },
): Promise<LlmDraft | null> {
  const key = llmApiKey(env)
  if (!key) return null
  const chunks = selectSourceChunks(input.text)
  const drafts = await Promise.all(chunks.map((text) => completeChunk(env, fetchImpl, key, { ...input, text })))
  const cards = interleaveCards(
    drafts.map((draft) => draft?.cards ?? []),
    MERGED_CARD_CAP,
  )
  if (cards.length < 3) return null
  const titled = drafts.find((draft) => draft?.title)
  return {
    title: titled?.title || input.title || '',
    description: titled?.description,
    cards,
    examQuestions: mergeExamQuestions(drafts.map((draft) => draft?.examQuestions ?? [])),
    studyGuide: mergeStudyGuides(drafts.map((draft) => draft?.studyGuide)),
  }
}
