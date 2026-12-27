import { hashPassword, hmacHex, PBKDF2_LEGACY, PBKDF2_TARGET, randomId, randomToken, sha256Hex, verifyPassword } from './crypto'
import type { ApiEnv } from './guards'
import { clearSessionCookie, clientIp, cookieSecure, isProduction, json, readSessionToken, sessionCookieSameSite, sessionSecret, verifySessionToken, wantsNativeSession } from './http'
import { issueSession, readUser, slideSession } from './session'
import type { AppStore, UserRecord } from './store'

export interface AuthLimits {
  auth?: number
  windowMs?: number
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DUMMY_SALT = '00112233445566778899aabbccddeeff'

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  if (email.length < 5 || email.length > 254 || !EMAIL_RE.test(email)) return null
  return email
}

export function passwordError(value: unknown): 'weak_password' | null {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) return 'weak_password'
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'weak_password'
  return null
}

function emailConfigured(env: ApiEnv): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() || env.SMTP_WEBHOOK_URL?.trim())
}

async function sendResetEmail(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  to: string,
  link: string,
): Promise<boolean> {
  const subject = 'Reset your Lumen password'
  const text = `Reset your Lumen password: ${link}\n\nThis link expires in one hour. If you did not ask for it, you can ignore this email.`
  if (env.RESEND_API_KEY?.trim()) {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM?.trim() || 'Lumen <noreply@lumen-academy.study>',
        to: [to],
        subject,
        text,
      }),
    })
    return response.ok
  }
  if (env.SMTP_WEBHOOK_URL?.trim()) {
    const response = await fetchImpl(env.SMTP_WEBHOOK_URL.trim(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to, subject, text, resetUrl: link }),
    })
    return response.ok
  }
  return false
}

async function rateKey(env: ApiEnv, prefix: string, material: string): Promise<string> {
  const secret = sessionSecret(env) || 'rate-limit-salt'
  const mac = await hmacHex(secret, `${prefix}\n${material}`)
  return `${prefix}:${mac.slice(0, 32)}`
}

async function limitAuth(request: Request, env: ApiEnv, store: AppStore, limits: AuthLimits, now: number): Promise<Response | null> {
  const windowMs = limits.windowMs ?? 15 * 60 * 1000
  const max = limits.auth ?? 10
  const hit = await store.hitRate(await rateKey(env, 'auth', clientIp(request)), max, windowMs, now)
  if (hit.allowed) return null
  return json({ ok: false, error: 'rate_limited', retryAfterSec: hit.retryAfterSec }, 429)
}

export function publicUser(user: {
  id: string
  email: string
  plan: 'free' | 'pro'
  planStatus: string
  currentPeriodEnd: string | null
  stripeSubscriptionId?: string | null
}) {
  const trialEligible =
    !user.stripeSubscriptionId && user.plan !== 'pro' && (!user.planStatus || user.planStatus === 'none')
  return {
    id: user.id,
    email: user.email,
    plan: user.plan,
    planStatus: user.planStatus,
    currentPeriodEnd: user.currentPeriodEnd,
    trialEligible,
  }
}

export async function handleAuthRoutes(
  request: Request,
  env: ApiEnv,
  store: AppStore,
  pathname: string,
  deps: { fetchImpl: typeof fetch; now: number; limits?: AuthLimits; log?: (message: string) => void },
): Promise<Response | null> {
  const now = deps.now
  const log = deps.log ?? ((message: string) => console.info(message))

  if (pathname === '/api/auth/me' && request.method === 'GET') {
    const user = await readUser(request, env, store, now)
    const cookie = user ? await slideSession(request, env, store, now) : null
    return json({ ok: true, user: user ? publicUser(user) : null }, 200, cookie ? [cookie] : [])
  }

  if (pathname === '/api/auth/logout' && request.method === 'POST') {
    const secret = sessionSecret(env)
    const raw = readSessionToken(request)
    if (secret && raw) {
      const id = await verifySessionToken(raw, secret)
      if (id) await store.deleteSession(id)
    }
    return json({ ok: true }, 200, [clearSessionCookie(cookieSecure(request, env), sessionCookieSameSite(request))])
  }

  if (pathname === '/api/auth/signup' && request.method === 'POST') {
    const limited = await limitAuth(request, env, store, deps.limits ?? {}, now)
    if (limited) return limited
    const body = await readJson(request)
    const email = normalizeEmail(body?.email)
    if (!email) return json({ ok: false, error: 'invalid_email' }, 400)
    const weak = passwordError(body?.password)
    if (weak) return json({ ok: false, error: weak }, 400)
    const password = String(body?.password)
    const hashed = await hashPassword(password)
    const createdAt = new Date(now).toISOString()
    const user = {
      id: randomId('usr'),
      email,
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      plan: 'free' as const,
      planStatus: 'none',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt,
      updatedAt: createdAt,
    }
    const result = await store.createUser(user)
    if (result === 'exists') return json({ ok: false, error: 'signup_rejected' }, 400)
    const issued = await issueSession(user.id, request, env, store, now)
    if (!issued) return json({ ok: false, error: 'auth_not_configured' }, 503)
    return json(nativeAuthBody(request, { ok: true, user: publicUser(user) }, issued.token), 201, [issued.cookie])
  }

  if (pathname === '/api/auth/login' && request.method === 'POST') {
    const limited = await limitAuth(request, env, store, deps.limits ?? {}, now)
    if (limited) return limited
    const body = await readJson(request)
    const email = normalizeEmail(body?.email)
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!email || !password) return json({ ok: false, error: 'invalid_credentials' }, 401)
    const accountKey = await rateKey(env, 'login', email)
    const locked = await store.peekRate(accountKey, 5, 15 * 60 * 1000, now)
    if (!locked.allowed) return json({ ok: false, error: 'rate_limited', retryAfterSec: locked.retryAfterSec }, 429)
    const user = await store.findUserByEmail(email)
    const iterations = user?.passwordIterations || PBKDF2_LEGACY
    const valid = user
      ? await verifyPassword(password, user.passwordHash, user.passwordSalt, iterations)
      : await verifyPassword(password, '00'.repeat(32), DUMMY_SALT, PBKDF2_TARGET).then(() => false)
    if (!user || !valid) {
      await store.hitRate(accountKey, 5, 15 * 60 * 1000, now)
      return json({ ok: false, error: 'invalid_credentials' }, 401)
    }
    await store.clearRate(accountKey)
    if (iterations < PBKDF2_TARGET) {
      const upgraded = await hashPassword(password)
      if (upgraded.iterations > iterations) {
        await store.updateUser(user.id, {
          passwordHash: upgraded.hash,
          passwordSalt: upgraded.salt,
          passwordIterations: upgraded.iterations,
          updatedAt: new Date(now).toISOString(),
        })
      }
    }
    await store.deleteUserSessions(user.id)
    const issued = await issueSession(user.id, request, env, store, now)
    if (!issued) return json({ ok: false, error: 'auth_not_configured' }, 503)
    return json(nativeAuthBody(request, { ok: true, user: publicUser(user) }, issued.token), 200, [issued.cookie])
  }

  if (pathname === '/api/auth/reset/request' && request.method === 'POST') {
    const limited = await limitAuth(request, env, store, deps.limits ?? {}, now)
    if (limited) return limited
    const body = await readJson(request)
    const email = normalizeEmail(body?.email)
    if (email) {
      const user = await store.findUserByEmail(email)
      if (user) {
        const token = randomToken(32)
        const tokenHash = await sha256Hex(token)
        await store.createReset({
          id: randomId('rst'),
          userId: user.id,
          tokenHash,
          expiresAt: new Date(now + 60 * 60 * 1000).toISOString(),
          usedAt: null,
          createdAt: new Date(now).toISOString(),
        })
        const origin = env.APP_URL?.replace(/\/$/, '') || new URL(request.url).origin
        const link = `${origin}/reset?token=${token}`
        let sent = false
        if (emailConfigured(env)) {
          try {
            sent = await sendResetEmail(env, deps.fetchImpl, email, link)
          } catch {
            sent = false
          }
        }
        if (!sent && !isProduction(env)) {
          log(`[lumen-academy] password reset token for ${email} (dev/test, no email provider): ${token}`)
        } else if (!sent) {
          log('[lumen-academy] password reset requested but no email provider is configured')
        }
      }
    }
    return json({ ok: true })
  }

  if (pathname === '/api/auth/reset/confirm' && request.method === 'POST') {
    const body = await readJson(request)
    const token = typeof body?.token === 'string' ? body.token.trim() : ''
    const weak = passwordError(body?.password)
    if (!token || token.length < 20) return json({ ok: false, error: 'invalid_token' }, 400)
    if (weak) return json({ ok: false, error: weak }, 400)
    const reset = await store.findResetByHash(await sha256Hex(token))
    if (!reset || reset.usedAt || Date.parse(reset.expiresAt) <= now) return json({ ok: false, error: 'invalid_token' }, 400)
    const user = await store.findUserById(reset.userId)
    if (!user) return json({ ok: false, error: 'invalid_token' }, 400)
    const hashed = await hashPassword(String(body?.password))
    await store.updateUser(user.id, {
      passwordHash: hashed.hash,
      passwordSalt: hashed.salt,
      passwordIterations: hashed.iterations,
      updatedAt: new Date(now).toISOString(),
    })
    await store.markResetUsed(reset.id, new Date(now).toISOString())
    await store.deleteUserSessions(user.id)
    const issued = await issueSession(user.id, request, env, store, now)
    if (!issued) return json({ ok: false, error: 'auth_not_configured' }, 503)
    const next = await store.findUserById(user.id)
    return json(nativeAuthBody(request, { ok: true, user: publicUser(next ?? user) }, issued.token), 200, [issued.cookie])
  }

  if (pathname === '/api/account/export' && request.method === 'GET') {
    const user = await readUser(request, env, store, now)
    if (!user) return json({ ok: false, error: 'unauthorized' }, 401)
    const [decks, progress] = await Promise.all([store.listDecks(user.id), store.getProgress(user.id)])
    return json({
      ok: true,
      exportedAt: new Date(now).toISOString(),
      user: publicUser(user),
      decks,
      progress,
    })
  }

  if (pathname === '/api/account' && request.method === 'PATCH') {
    const user = await readUser(request, env, store, now)
    if (!user) return json({ ok: false, error: 'unauthorized' }, 401)
    const body = await readJson(request)
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : ''
    const valid = await verifyPassword(currentPassword, user.passwordHash, user.passwordSalt, user.passwordIterations || PBKDF2_LEGACY)
    if (!valid) return json({ ok: false, error: 'invalid_credentials' }, 401)

    const emailValue = typeof body?.email === 'string' ? normalizeEmail(body.email) : null
    if (typeof body?.email === 'string' && !emailValue) return json({ ok: false, error: 'invalid_email' }, 400)
    if (emailValue && emailValue !== user.email) {
      const existing = await store.findUserByEmail(emailValue)
      if (existing) return json({ ok: false, error: 'email_taken' }, 409)
    }

    const patch: Partial<UserRecord> = {
      email: emailValue || user.email,
      updatedAt: new Date(now).toISOString(),
    }
    if (typeof body?.password === 'string' && body.password.length > 0) {
      const weak = passwordError(body.password)
      if (weak) return json({ ok: false, error: weak }, 400)
      const hashed = await hashPassword(String(body.password))
      patch.passwordHash = hashed.hash
      patch.passwordSalt = hashed.salt
      patch.passwordIterations = hashed.iterations
    }
    await store.updateUser(user.id, patch)
    const updated = await store.findUserById(user.id)
    return json({ ok: true, user: publicUser(updated ?? { ...user, ...patch }) })
  }

  if (pathname === '/api/account' && request.method === 'DELETE') {
    const user = await readUser(request, env, store, now)
    if (!user) return json({ ok: false, error: 'unauthorized' }, 401)
    const body = await readJson(request)
    const password = typeof body?.password === 'string' ? body.password : ''
    const valid = await verifyPassword(password, user.passwordHash, user.passwordSalt, user.passwordIterations || PBKDF2_LEGACY)
    if (!valid) return json({ ok: false, error: 'invalid_credentials' }, 401)
    await store.deleteAccount(user.id)
    return json({ ok: true }, 200, [clearSessionCookie(cookieSecure(request, env), sessionCookieSameSite(request))])
  }

  return null
}

function nativeAuthBody(request: Request, body: Record<string, unknown>, token: string): Record<string, unknown> {
  if (!wantsNativeSession(request)) return body
  return { ...body, sessionToken: token }
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null
    return body as Record<string, unknown>
  } catch {
    return null
  }
}
