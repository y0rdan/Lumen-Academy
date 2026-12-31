import { FREE_INPUT_CAP, PRO_INPUT_CAP, inputCap } from '../lib/pricing'
import { isAllowedYoutubeUrl } from '../lib/youtube'
import { timingSafeEqual, toHex } from './crypto'
import type { D1Database } from './store'

export interface ApiEnv {
  LLM_API_KEY?: string
  Open_router_API?: string
  XAI_API_KEY?: string
  LLM_API_URL?: string
  LLM_MODEL?: string
  LLM_MODEL_PRO?: string
  STRIPE_SECRET_KEY?: string
  STRIPE_WEBHOOK_SECRET?: string
  STRIPE_PRICE_ID_PRO_MONTHLY?: string
  STRIPE_PRICE_ID_PRO_ANNUAL?: string
  STRIPE_PRICE_ID_PRO_SEMESTER?: string
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  DISABLE_GENERATION?: string
  APP_ENV?: string
  ENVIRONMENT?: string
  SESSION_SECRET?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  SMTP_WEBHOOK_URL?: string
  APP_URL?: string
  DB?: D1Database
}

export function generationDisabled(env: ApiEnv): boolean {
  const value = env.DISABLE_GENERATION?.trim().toLowerCase()
  return value === 'true' || value === '1' || value === 'yes'
}

export function sourceCap(plan: 'free' | 'pro'): number {
  return inputCap(plan)
}

export { FREE_INPUT_CAP, PRO_INPUT_CAP, isAllowedYoutubeUrl }

export function generationTooLong(text: string, plan: 'free' | 'pro'): boolean {
  return text.length > sourceCap(plan)
}

export async function stripeSignatureMatches(
  rawBody: string,
  header: string | null,
  secret: string,
  nowMs: number,
  toleranceSec = 300,
): Promise<boolean> {
  if (!header || !secret) return false
  let timestamp = ''
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const separator = part.indexOf('=')
    if (separator <= 0) continue
    const key = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (key === 't') timestamp = value
    if (key === 'v1' && value) signatures.push(value)
  }
  if (!timestamp || signatures.length === 0 || !/^\d+$/.test(timestamp)) return false
  const age = Math.abs(nowMs / 1000 - Number(timestamp))
  if (age > toleranceSec) return false
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${rawBody}`))
  const expected = toHex(mac)
  return signatures.some((signature) => timingSafeEqual(signature, expected))
}

export async function resolveGenerationPlan(
  request: Request,
  env: ApiEnv,
  fetchImpl: typeof fetch,
): Promise<'free' | 'pro'> {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)/i.exec(header)
  if (!match || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 'free'
  const root = env.SUPABASE_URL.replace(/\/$/, '')
  try {
    const userResponse = await fetchImpl(`${root}/auth/v1/user`, {
      headers: { authorization: `Bearer ${match[1]}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY },
    })
    if (!userResponse.ok) return 'free'
    const user = (await userResponse.json()) as { id?: unknown }
    if (typeof user.id !== 'string' || !user.id) return 'free'
    const profileResponse = await fetchImpl(
      `${root}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=plan`,
      {
        headers: {
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        },
      },
    )
    if (!profileResponse.ok) return 'free'
    const rows = (await profileResponse.json()) as Array<{ plan?: unknown }>
    return rows[0]?.plan === 'pro' ? 'pro' : 'free'
  } catch {
    return 'free'
  }
}
