import { hmacHex, timingSafeEqual } from './crypto'
import type { ApiEnv } from './guards'

export const SESSION_COOKIE = 'lumen-academy_session'
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30
export const HSTS = 'max-age=31536000; includeSubDomains'

export const SECURITY_HEADERS: Record<string, string> = {
  'strict-transport-security': HSTS,
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
}

export function applySecurityHeaders(headers: Headers): void {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, value)
  }
}

export function isProduction(env: ApiEnv): boolean {
  const value = `${env.APP_ENV ?? env.ENVIRONMENT ?? ''}`.trim().toLowerCase()
  return value === 'production' || value === 'prod'
}


export function sessionSecret(env: ApiEnv): string | null {
  const secret = env.SESSION_SECRET?.trim()
  if (secret) return secret
  if (isProduction(env)) return null
  return 'lumen-academy-dev-session-secret'
}

export function cookieSecure(request: Request, env: ApiEnv): boolean {
  if (isProduction(env)) return true
  return new URL(request.url).protocol === 'https:'
}

export async function signSessionId(id: string, secret: string): Promise<string> {
  const sig = await hmacHex(secret, id)
  return `${id}.${sig}`
}

export async function verifySessionToken(token: string, secret: string): Promise<string | null> {
  const dot = token.lastIndexOf('.')
  if (dot <= 0) return null
  const id = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  if (!id || !sig) return null
  const expected = await hmacHex(secret, id)
  return timingSafeEqual(sig, expected) ? id : null
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    if (trimmed.slice(0, eq) !== name) continue
    try {
      return decodeURIComponent(trimmed.slice(eq + 1))
    } catch {
      return trimmed.slice(eq + 1)
    }
  }
  return null
}

export const NATIVE_APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost', 'https://localhost'])

const SESSION_TOKEN_RE = /^ses_[0-9a-f]{32}\.[0-9a-f]{64}$/i

export function isNativeAppOrigin(origin: string | null): boolean {
  return Boolean(origin && NATIVE_APP_ORIGINS.has(origin))
}

export function wantsNativeSession(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (isNativeAppOrigin(origin)) return true
  return !origin && request.headers.get('x-lumen-client') === 'capacitor'
}

export function readSessionToken(request: Request): string | null {
  const cookie = readCookie(request.headers.get('cookie'), SESSION_COOKIE)
  if (cookie) return cookie
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)/i.exec(header)
  if (!match) return null
  return SESSION_TOKEN_RE.test(match[1]) ? match[1] : null
}

export function sessionCookie(token: string, secure: boolean, maxAge = SESSION_TTL_SEC, sameSite: 'Lax' | 'None' = 'Lax'): string {
  const parts = [`${SESSION_COOKIE}=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/', `SameSite=${sameSite}`, `Max-Age=${maxAge}`]
  if (secure || sameSite === 'None') parts.push('Secure')
  return parts.join('; ')
}

export function clearSessionCookie(secure: boolean, sameSite: 'Lax' | 'None' = 'Lax'): string {
  const parts = [`${SESSION_COOKIE}=`, 'HttpOnly', 'Path=/', `SameSite=${sameSite}`, 'Max-Age=0']
  if (secure || sameSite === 'None') parts.push('Secure')
  return parts.join('; ')
}

export function sessionCookieSameSite(request: Request): 'Lax' | 'None' {
  return wantsNativeSession(request) ? 'None' : 'Lax'
}

export function clientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip')?.trim()
  if (cf) return cf.slice(0, 80)
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded.slice(0, 80)
  return 'local'
}

export function appOrigin(request: Request, env: ApiEnv): string | null {
  const configured = env.APP_URL?.trim().replace(/\/$/, '')
  if (configured) return configured
  try {
    return new URL(request.url).origin
  } catch {
    return null
  }
}

export function allowedOrigin(request: Request, env: ApiEnv): string | null {
  const origin = request.headers.get('origin')
  if (!origin) return null
  const selfOrigin = new URL(request.url).origin
  const configured = env.APP_URL?.trim().replace(/\/$/, '')
  if (origin === selfOrigin) return origin
  if (configured && origin === configured) return origin
  if (isNativeAppOrigin(origin)) return origin
  return null
}

const CSRF_EXEMPT = new Set(['/api/stripe/webhook', '/api/billing/webhook'])

export function csrfBlocked(request: Request, env: ApiEnv): boolean {
  const method = request.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false
  const path = new URL(request.url).pathname.replace(/\/$/, '') || '/'
  if (CSRF_EXEMPT.has(path)) return false
  const origin = request.headers.get('origin')
  if (!origin) return false
  return allowedOrigin(request, env) !== origin
}

export function httpsRedirect(request: Request, env: ApiEnv): Response | null {
  if (!isProduction(env)) return null
  const url = new URL(request.url)
  if (url.protocol !== 'http:') return null
  url.protocol = 'https:'
  const headers = new Headers({ location: url.toString() })
  applySecurityHeaders(headers)
  return new Response(null, { status: 301, headers })
}

export function withCors(response: Response, request: Request, env: ApiEnv): Response {
  const headers = new Headers(response.headers)
  headers.delete('access-control-allow-origin')
  const origin = allowedOrigin(request, env)
  if (origin) {
    headers.set('access-control-allow-origin', origin)
    headers.set('access-control-allow-credentials', 'true')
    headers.set('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    headers.set('access-control-allow-headers', 'content-type, authorization, x-lumen-client')
    headers.set('access-control-max-age', '86400')
    headers.set('vary', 'Origin')
  }
  applySecurityHeaders(headers)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

export function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  for (const cookie of cookies) headers.append('set-cookie', cookie)
  applySecurityHeaders(headers)
  return new Response(JSON.stringify(body), { status, headers })
}
